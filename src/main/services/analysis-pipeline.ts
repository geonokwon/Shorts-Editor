import { mkdir, rm, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import type { AnalysisResult } from '@shared/analysis';
import {
  STAGE_RANGE,
  type AnalysisCompleteEvent,
  type AnalysisErrorEvent,
  type AnalysisProgressEvent,
  type AnalysisStage,
} from '@shared/analysis-ipc';
import { compressForAnalysis } from './ffmpeg';
import { analyzeVideo } from './gemini';
import {
  getProject,
  saveAnalysis,
  saveAnalysisRaw,
  saveAnalysisUsage,
  updateProjectStatus,
  __testing as projectsInternal,
} from './projects';
import type { AnalysisUsage } from '@shared/types';
import { getApiKeyPlain } from './settings';
import { buildAnalysisPrompt } from '../prompts/builder';
import { totalOutputDuration } from '../utils/time';

/**
 * 분석 파이프라인 실행 가능한 프로젝트 상태.
 * - 'created': 처음 분석 시도
 * - 'failed': 이전 분석 실패 후 재시도
 *
 * 'analyzing' 진행 중인 프로젝트에는 다시 진입 불가 (중복 실행 차단).
 */
const STARTABLE_STATUSES = new Set(['created', 'failed']);

/**
 * 진행 중인 프로젝트 ID 추적. cancel 시 이 set에서 빼고 emitter는 후속 단계 진입 시 abort.
 * v1에서는 graceful cancel만 지원 — 진행 중인 외부 호출(ffmpeg/Gemini)은 끝까지 가며,
 * 이후 단계 진입 시점에 cancellation 검사로 정지.
 */
const inflight = new Set<string>();

export interface PipelineEmitter {
  progress: (e: AnalysisProgressEvent) => void;
  complete: (e: AnalysisCompleteEvent) => void;
  error: (e: AnalysisErrorEvent) => void;
}

/** stage 전환 시 호출되는 보조 훅 — 검증 스크립트에서 진행 순서 검사용. */
export interface PipelineHooks {
  onStageEnter?: (stage: AnalysisStage) => void;
}

/**
 * 압축 파일을 둘 임시 경로. 프로젝트 폴더 안 temp/ 하위.
 * projects 서비스의 __testing.tempDir 헬퍼는 ID 검증 + Electron lazy require를 거치므로
 * 검증 스크립트(SHORTS_PROJECTS_ROOT 환경변수)에서도 동일하게 동작.
 */
function compressedPathFor(projectId: string): string {
  return join(projectsInternal.tempDir(projectId), 'compressed.mp4');
}

async function ensureParentDir(filePath: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

class CancelledError extends Error {
  constructor() {
    super('분석이 취소되었습니다.');
    this.name = 'CancelledError';
  }
}

function checkCancelled(projectId: string): void {
  if (!inflight.has(projectId)) {
    throw new CancelledError();
  }
}

/**
 * 출력 timeline 자막이 segments 합산 길이를 초과하지 않는지 가벼운 검증.
 * 초과한 자막은 마지막 출력 시점으로 클램프.
 *
 * Gemini는 G-601에 따라 OUTPUT 타임라인으로 subtitle을 반환하기로 약속됨.
 * 그래도 모델이 가끔 어겨서 실제 컷 결과보다 긴 자막을 만들 수 있으니 안전장치.
 */
function clampSubtitlesToOutputDuration(analysis: AnalysisResult): AnalysisResult {
  const totalOutput = totalOutputDuration(analysis.segments);
  if (!Number.isFinite(totalOutput) || totalOutput <= 0) return analysis;

  const fixedSubtitles = analysis.subtitles
    .map((sub) => {
      const start = Math.max(0, Math.min(sub.start, totalOutput));
      const end = Math.max(start, Math.min(sub.end, totalOutput));
      return { ...sub, start, end };
    })
    // start === end 가 된 자막은 의미 없으므로 제거
    .filter((sub) => sub.end > sub.start);

  return { ...analysis, subtitles: fixedSubtitles };
}

export interface RunAnalysisOptions {
  emitter: PipelineEmitter;
  hooks?: PipelineHooks;
  /**
   * 의존성 오버라이드 (검증/테스트용).
   * 실제 코드에서는 사용하지 않음 — IPC 핸들러는 기본 구현을 사용.
   */
  deps?: Partial<{
    getApiKeyPlain: typeof getApiKeyPlain;
    compressForAnalysis: typeof compressForAnalysis;
    analyzeVideo: typeof analyzeVideo;
    buildAnalysisPrompt: typeof buildAnalysisPrompt;
  }>;
}

function emitProgress(
  emitter: PipelineEmitter,
  projectId: string,
  stage: AnalysisStage,
  percent: number,
  message: string,
): void {
  emitter.progress({ projectId, stage, percent, message });
}

/**
 * 분석 파이프라인 실행.
 * 모든 단계가 try/finally로 묶여 있고, 에러는 throw 대신 error 이벤트 + 상태 갱신으로 처리.
 * 즉, 이 함수는 throw 하지 않는다 (취소도 정상 종료로 간주).
 */
export async function runAnalysis(
  projectId: string,
  options: RunAnalysisOptions,
): Promise<void> {
  const { emitter, hooks } = options;
  const deps = {
    getApiKeyPlain: options.deps?.getApiKeyPlain ?? getApiKeyPlain,
    compressForAnalysis:
      options.deps?.compressForAnalysis ?? compressForAnalysis,
    analyzeVideo: options.deps?.analyzeVideo ?? analyzeVideo,
    buildAnalysisPrompt:
      options.deps?.buildAnalysisPrompt ?? buildAnalysisPrompt,
  };

  // 동일 프로젝트 중복 실행 차단
  if (inflight.has(projectId)) {
    emitter.error({
      projectId,
      stage: 'compressing',
      message: '이미 분석이 진행 중입니다.',
    });
    return;
  }
  inflight.add(projectId);

  let compressedPath: string | null = null;
  let currentStage: AnalysisStage = 'compressing';

  try {
    // 0. 프로젝트 검증
    const bundle = await getProject(projectId);

    // 이미 분석이 완료된(analysis.json 존재) 프로젝트면 재분석 안 함.
    // status가 'failed'(처리 실패)여도 분석본은 살아있으므로 즉시 complete 송출하고
    // 호출자가 편집기로 navigate하도록 함. 명시적 "재분석" 트리거는 별도(향후 추가).
    if (bundle.analysis) {
      // status가 'failed'였다면 'analyzed'로 정리 (errorMessage 초기화)
      if (bundle.project.status !== 'analyzed') {
        await updateProjectStatus(projectId, {
          status: 'analyzed',
          errorMessage: '',
        });
      }
      hooks?.onStageEnter?.('done');
      emitProgress(
        emitter,
        projectId,
        'done',
        STAGE_RANGE.done.lower,
        '이미 분석된 결과를 사용합니다.',
      );
      emitter.complete({ projectId, analysis: bundle.analysis });
      return;
    }

    if (!STARTABLE_STATUSES.has(bundle.project.status)) {
      throw new Error(
        `현재 상태(${bundle.project.status})에서는 분석을 시작할 수 없습니다.`,
      );
    }
    if (!bundle.project.sourceVideo) {
      throw new Error('원본 영상 경로가 없습니다.');
    }
    if (!(await pathExists(bundle.project.sourceVideo))) {
      throw new Error('원본 영상 파일을 찾을 수 없습니다.');
    }

    // 실패 후 재시도 시: errorMessage 초기화 위해 상태 갱신
    await updateProjectStatus(projectId, {
      status: 'analyzing',
      errorMessage: '',
    });

    // 1. compress (0 → 20)
    currentStage = 'compressing';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'compressing', STAGE_RANGE.compressing.lower, '영상 압축 중');

    compressedPath = compressedPathFor(projectId);
    await ensureParentDir(compressedPath);

    const compressRange = STAGE_RANGE.compressing;
    await deps.compressForAnalysis(bundle.project.sourceVideo, compressedPath, {
      onProgress: (p) => {
        // ffmpeg percent(0~100)를 0~20 구간으로 매핑
        const mapped =
          compressRange.lower +
          (Math.max(0, Math.min(100, p.percent)) / 100) *
            (compressRange.upper - compressRange.lower);
        emitProgress(
          emitter,
          projectId,
          'compressing',
          mapped,
          p.timemark ? `압축 중 (${p.timemark})` : '영상 압축 중',
        );
      },
    });
    checkCancelled(projectId);

    // 2. API 키 확보
    const apiKey = await deps.getApiKeyPlain();
    if (!apiKey) {
      throw new Error('API 키가 설정되지 않았습니다. 설정에서 키를 입력하세요.');
    }

    // 3. 프롬프트 조립 (async — userData/knowledge/*.md 읽기 포함)
    // 분석 단계에서는 옵션을 받지 않음. AI가 영상+지침 보고 결정.
    const prompt = await deps.buildAnalysisPrompt();

    // 4. Gemini 호출 (uploading → processing → analyzing 단계 emit은 SDK 콜백 활용)
    currentStage = 'uploading';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'uploading', STAGE_RANGE.uploading.lower, '영상 업로드 중');

    let geminiRawResponse: string | null = null;
    let geminiUsage: AnalysisUsage | null = null;
    const analysisRaw = await deps.analyzeVideo(apiKey, compressedPath, prompt, {
      onRawResponse: (raw) => {
        geminiRawResponse = raw;
      },
      onUsage: (usage) => {
        geminiUsage = usage;
      },
      onProgress: (p) => {
        // gemini.ts의 stage: uploading | processing | analyzing | validating
        // 단계 첫 진입 시 hooks.onStageEnter, percent는 단계 lower에 고정.
        if (p.stage === 'uploading') {
          if (currentStage !== 'uploading') {
            currentStage = 'uploading';
            hooks?.onStageEnter?.(currentStage);
          }
          emitProgress(
            emitter,
            projectId,
            'uploading',
            STAGE_RANGE.uploading.lower,
            p.message ?? '영상 업로드 중',
          );
        } else if (p.stage === 'processing') {
          if (currentStage !== 'processing') {
            currentStage = 'processing';
            hooks?.onStageEnter?.(currentStage);
          }
          emitProgress(
            emitter,
            projectId,
            'processing',
            STAGE_RANGE.processing.lower,
            p.message ?? 'Gemini 처리 중',
          );
        } else if (p.stage === 'analyzing') {
          if (currentStage !== 'analyzing') {
            currentStage = 'analyzing';
            hooks?.onStageEnter?.(currentStage);
          }
          emitProgress(
            emitter,
            projectId,
            'analyzing',
            STAGE_RANGE.analyzing.lower,
            p.message ?? 'AI 분석 중',
          );
        } else if (p.stage === 'validating') {
          // gemini 내부 재시도 알림 — 외부 validating 단계와 별개지만 같은 percent 구간 사용 OK
          emitProgress(
            emitter,
            projectId,
            'analyzing',
            STAGE_RANGE.analyzing.lower,
            p.message ?? '응답 재검증',
          );
        }
      },
    });
    checkCancelled(projectId);

    // 5. 시간축 보정 (G-601 안전장치)
    currentStage = 'validating';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'validating', STAGE_RANGE.validating.lower, '결과 검증 중');
    const analysis = clampSubtitlesToOutputDuration(analysisRaw);

    // 6. 저장 (90 → 100)
    currentStage = 'saving';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'saving', STAGE_RANGE.saving.lower, '결과 저장 중');
    await saveAnalysis(projectId, analysis);
    // 원본 Gemini 응답 텍스트 별도 저장 (사용자 감사용 analysis.raw.txt)
    if (geminiRawResponse) {
      try {
        await saveAnalysisRaw(projectId, geminiRawResponse);
      } catch (err) {
        // raw 저장 실패는 분석 자체 성공에 영향 없음. 로그만.
        console.warn('analysis.raw.txt 저장 실패 (계속 진행):', err);
      }
    }
    // 토큰 사용량 별도 저장 (analysis.usage.json) — 분석 자체와 독립
    if (geminiUsage) {
      try {
        await saveAnalysisUsage(projectId, geminiUsage);
      } catch (err) {
        console.warn('analysis.usage.json 저장 실패 (계속 진행):', err);
      }
    }
    // saveAnalysis 내부에서 status='analyzed'로 갱신됨

    // 7. done
    currentStage = 'done';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'done', 100, '분석 완료');
    emitter.complete({ projectId, analysis });
  } catch (error) {
    const message = error instanceof Error ? error.message : '알 수 없는 오류';
    // 상태를 failed로 (best effort — 이 시점에 프로젝트가 이미 삭제됐을 수도 있음)
    try {
      await updateProjectStatus(projectId, {
        status: 'failed',
        errorMessage: message,
      });
    } catch {
      // 무시 — 프로젝트가 사라졌거나 디스크 이슈
    }
    emitter.error({ projectId, stage: currentStage, message });
  } finally {
    // 임시 압축 파일 정리. 실패해도 무시.
    if (compressedPath) {
      try {
        await rm(compressedPath, { force: true });
      } catch {
        // 무시
      }
    }
    inflight.delete(projectId);
  }
}

/**
 * graceful cancel.
 * v1: 단계 경계 검사로만 정지. 진행 중인 ffmpeg/Gemini 호출은 끝까지 진행되며,
 *     다음 단계 진입 시점에 CancelledError로 빠져나옴.
 * 진행 중이 아니면 false 반환 (no-op).
 */
export function cancelAnalysis(projectId: string): { cancelled: boolean } {
  if (!inflight.has(projectId)) {
    return { cancelled: false };
  }
  inflight.delete(projectId);
  return { cancelled: true };
}

/** 테스트 전용 헬퍼. 실제 코드에서는 사용 X. */
export const __testing = {
  inflight,
  clampSubtitlesToOutputDuration,
  CancelledError,
};
