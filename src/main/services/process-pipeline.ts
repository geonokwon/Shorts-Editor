/**
 * 처리 파이프라인 (M9)
 *
 * 분석 완료된 프로젝트(status='analyzed')를 받아 ffmpeg로 최종 숏츠 영상을 생성한다.
 * 입력: EditDecision (segments + subtitles 포함)
 * 출력: 완성된 .mp4 (사용자 출력 폴더에 저장)
 *
 * 단계별 percent 범위:
 *   preparing      0 →  2
 *   cutting        2 → 30
 *   concatenating 30 → 40
 *   converting    40 → 65
 *   burning       65 → 95
 *   saving        95 → 100
 *   done         100
 */

import { mkdir, rm, copyFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type ProcessStage,
  type ProcessProgressEvent,
  type ProcessCompleteEvent,
  type ProcessErrorEvent,
  STAGE_RANGE,
} from '@shared/process-ipc';
import {
  cutSegment,
  concatClips,
  convertToVertical,
  burnSubtitles,
} from './ffmpeg';
import { writeAssFile } from './ass';
import { getProject, updateProjectStatus, __testing as projectsInternal } from './projects';
import { getSnapshot } from './settings';
import type { SubtitleStyle } from '@shared/analysis';

// ============================================================================
// 취소 상태 추적 (analysis-pipeline.ts 패턴과 동일)
// ============================================================================

/**
 * 처리 중인 프로젝트 ID 집합.
 * cancel 시 이 set에서 제거하면 다음 단계 진입 시 CancelledError로 중단.
 * v1: graceful cancel — 진행 중인 ffmpeg 호출은 완료까지 대기 후 다음 단계에서 정지.
 */
const inflight = new Set<string>();

class ProcessCancelledError extends Error {
  constructor() {
    super('처리가 취소되었습니다.');
    this.name = 'ProcessCancelledError';
  }
}

function checkCancelled(projectId: string): void {
  if (!inflight.has(projectId)) {
    throw new ProcessCancelledError();
  }
}

// ============================================================================
// 공개 인터페이스
// ============================================================================

export interface ProcessEmitter {
  progress: (e: ProcessProgressEvent) => void;
  complete: (e: ProcessCompleteEvent) => void;
  error: (e: ProcessErrorEvent) => void;
}

/** stage 전환 시 호출되는 보조 훅 — 검증 스크립트에서 진행 순서 검사용. */
export interface ProcessHooks {
  onStageEnter?: (stage: ProcessStage) => void;
}

/**
 * 의존성 오버라이드 (검증/테스트용).
 * 실제 코드에서는 기본 구현을 사용. IPC 핸들러는 deps 없이 호출.
 */
export interface ProcessDeps {
  cutSegment?: typeof cutSegment;
  concatClips?: typeof concatClips;
  convertToVertical?: typeof convertToVertical;
  burnSubtitles?: typeof burnSubtitles;
  getOutputFolder?: () => Promise<string>;
}

// ============================================================================
// 내부 헬퍼
// ============================================================================

async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * 파일명에서 OS 금지문자(슬래시·콜론·물음표 등)만 하이픈으로 치환.
 * 한글·영문·숫자·공백·점·하이픈·언더스코어는 그대로 보존.
 */
function sanitizeFilename(name: string): string {
  // macOS/Linux 금지: / (null은 애초에 문자열에 없음)
  // Windows 추가 금지: \ : * ? " < > |
  return name.replace(/[/\\:*?"<>|]/g, '-');
}

async function getOutputFolder(): Promise<string> {
  const snapshot = await getSnapshot();
  if (!snapshot.outputDir) {
    throw new Error('출력 폴더가 설정되지 않았습니다. 설정에서 출력 폴더를 지정하세요.');
  }
  return snapshot.outputDir;
}

function emitProgress(
  emitter: ProcessEmitter,
  projectId: string,
  stage: ProcessStage,
  percent: number,
  message: string,
): void {
  emitter.progress({ projectId, stage, percent, message });
}

/**
 * raw ffmpeg percent(0~100)를 특정 단계 구간(lower~upper)으로 선형 매핑.
 * G-903: 진행률이 단계 경계에서 역방향 점프하지 않도록 항상 매핑된 누적값으로 emit.
 */
function mapPercent(raw: number, lower: number, upper: number): number {
  const clamped = Math.max(0, Math.min(100, raw));
  return lower + (clamped / 100) * (upper - lower);
}

// ============================================================================
// 메인 파이프라인
// ============================================================================

/**
 * 처리 파이프라인 실행.
 * 에러는 throw 대신 error 이벤트 + 상태 갱신으로 처리 (analysis-pipeline 패턴 동일).
 * 임시 파일은 finally에서 무조건 정리.
 */
export async function runProcess(
  projectId: string,
  ctx: {
    emitter: ProcessEmitter;
    hooks?: ProcessHooks;
    deps?: ProcessDeps;
    /** 사용자가 선택한 자막 폰트 패밀리 (미선택 시 undefined → Pretendard 폴백) */
    fontFamily?: string;
    /** 사용자 폰트의 실제 파일 경로 (fontsdir 결정에 사용) */
    fontFile?: string;
  },
): Promise<void> {
  const { emitter, hooks } = ctx;

  const deps = {
    cutSegment: ctx.deps?.cutSegment ?? cutSegment,
    concatClips: ctx.deps?.concatClips ?? concatClips,
    convertToVertical: ctx.deps?.convertToVertical ?? convertToVertical,
    burnSubtitles: ctx.deps?.burnSubtitles ?? burnSubtitles,
    getOutputFolder: ctx.deps?.getOutputFolder ?? getOutputFolder,
  };

  // 동일 프로젝트 중복 실행 차단
  if (inflight.has(projectId)) {
    emitter.error({
      projectId,
      stage: 'preparing',
      message: '이미 처리가 진행 중입니다.',
    });
    return;
  }
  inflight.add(projectId);

  const startTime = Date.now();
  const tempDir = projectsInternal.tempDir(projectId);
  let currentStage: ProcessStage = 'preparing';

  // 생성된 임시 파일 추적 (finally에서 정리)
  const tempFiles: string[] = [];

  try {
    // ──────────────────────────────────────────
    // 1. PREPARING (0 → 2%)
    // ──────────────────────────────────────────
    currentStage = 'preparing';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'preparing', STAGE_RANGE.preparing.lower, '프로젝트 준비 중');

    const bundle = await getProject(projectId);

    if (!bundle.edit) {
      throw new Error('편집 데이터가 없습니다. 먼저 분석을 완료하세요.');
    }
    if (bundle.edit.segments.length === 0) {
      throw new Error('편집할 구간이 없습니다. 최소 1개의 구간이 필요합니다.');
    }
    if (!bundle.project.sourceVideo) {
      throw new Error('원본 영상 경로가 없습니다.');
    }
    if (!(await pathExists(bundle.project.sourceVideo))) {
      throw new Error('원본 영상 파일을 찾을 수 없습니다. 파일이 이동되었거나 삭제되었을 수 있습니다.');
    }

    // 출력 폴더 확인 및 생성
    const outputFolder = await deps.getOutputFolder();
    await ensureDir(outputFolder);

    // 임시 폴더 확인
    await ensureDir(tempDir);

    await updateProjectStatus(projectId, { status: 'processing', errorMessage: '' });
    emitProgress(emitter, projectId, 'preparing', STAGE_RANGE.preparing.upper, '준비 완료');

    checkCancelled(projectId);

    const { segments, subtitles } = bundle.edit;
    const sourceVideo = bundle.project.sourceVideo;

    // ──────────────────────────────────────────
    // 2. CUTTING (2 → 30%)
    // ──────────────────────────────────────────
    currentStage = 'cutting';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'cutting', STAGE_RANGE.cutting.lower, '구간 자르는 중');

    const clipPaths: string[] = [];
    const { lower: cutLower, upper: cutUpper } = STAGE_RANGE.cutting;

    for (let i = 0; i < segments.length; i++) {
      checkCancelled(projectId);

      const seg = segments[i];
      const clipPath = join(tempDir, `clip-${i}.mp4`);
      tempFiles.push(clipPath);

      // 단계 시작 시 이 clip의 기준 percent 계산
      const clipBasePct = cutLower + (i / segments.length) * (cutUpper - cutLower);
      emitProgress(
        emitter,
        projectId,
        'cutting',
        clipBasePct,
        `구간 자르는 중 (${i + 1}/${segments.length})`,
      );

      await deps.cutSegment(sourceVideo, seg.start, seg.end, clipPath, {
        precise: true, // G-301: 자막 타이밍 정확도 위해 precise 모드
        onProgress: (p) => {
          // 이 clip 내 ffmpeg percent를 clip 배정 구간으로 매핑
          const clipSpan = (cutUpper - cutLower) / segments.length;
          const mapped = clipBasePct + (p.percent / 100) * clipSpan;
          emitProgress(
            emitter,
            projectId,
            'cutting',
            mapped,
            `구간 자르는 중 (${i + 1}/${segments.length})${p.timemark ? ` — ${p.timemark}` : ''}`,
          );
        },
      });

      clipPaths.push(clipPath);
    }

    checkCancelled(projectId);
    emitProgress(emitter, projectId, 'cutting', cutUpper, `구간 자르기 완료 (${segments.length}개)`);

    // ──────────────────────────────────────────
    // 3. CONCATENATING (30 → 40%)
    // ──────────────────────────────────────────
    currentStage = 'concatenating';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'concatenating', STAGE_RANGE.concatenating.lower, '구간 합치는 중');

    const { lower: concatLower, upper: concatUpper } = STAGE_RANGE.concatenating;
    let joinedPath: string;

    if (clipPaths.length === 1) {
      // 단일 clip: concat 불필요. 그대로 다음 단계로.
      joinedPath = clipPaths[0];
      emitProgress(emitter, projectId, 'concatenating', concatUpper, '단일 구간 — 합치기 생략');
    } else {
      joinedPath = join(tempDir, 'joined.mp4');
      tempFiles.push(joinedPath);

      await deps.concatClips(clipPaths, joinedPath, {
        onProgress: (p) => {
          emitProgress(
            emitter,
            projectId,
            'concatenating',
            mapPercent(p.percent, concatLower, concatUpper),
            `합치는 중${p.timemark ? ` — ${p.timemark}` : ''}`,
          );
        },
      });

      checkCancelled(projectId);
      emitProgress(emitter, projectId, 'concatenating', concatUpper, '합치기 완료');
    }

    // ──────────────────────────────────────────
    // 4. CONVERTING (40 → 65%)
    // ──────────────────────────────────────────
    currentStage = 'converting';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'converting', STAGE_RANGE.converting.lower, '세로 영상으로 변환 중');

    const { lower: convLower, upper: convUpper } = STAGE_RANGE.converting;
    const verticalPath = join(tempDir, 'vertical.mp4');
    tempFiles.push(verticalPath);

    await deps.convertToVertical(joinedPath, verticalPath, {
      onProgress: (p) => {
        emitProgress(
          emitter,
          projectId,
          'converting',
          mapPercent(p.percent, convLower, convUpper),
          `변환 중${p.timemark ? ` — ${p.timemark}` : ''}`,
        );
      },
    });

    checkCancelled(projectId);
    emitProgress(emitter, projectId, 'converting', convUpper, '세로 변환 완료');

    // ──────────────────────────────────────────
    // 5. BURNING (65 → 95%)
    // ──────────────────────────────────────────
    currentStage = 'burning';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'burning', STAGE_RANGE.burning.lower, '자막 입히는 중');

    const { lower: burnLower, upper: burnUpper } = STAGE_RANGE.burning;
    const assPath = join(tempDir, 'subtitles.ass');
    const burnedPath = join(tempDir, 'burned.mp4');
    tempFiles.push(assPath);
    tempFiles.push(burnedPath);

    // subtitleStyle은 project.options에서 가져옴. 없으면 'simple' 폴백.
    const subtitleStyle: SubtitleStyle =
      (bundle.project.options.subtitleStyle as SubtitleStyle) ?? 'simple';

    // ASS 파일 생성 후 디스크 저장 (사용자 선택 폰트 패밀리 전달)
    await writeAssFile(subtitles, { style: subtitleStyle, fontFamily: ctx.fontFamily }, assPath);

    await deps.burnSubtitles(verticalPath, assPath, burnedPath, {
      fontFile: ctx.fontFile,
      onProgress: (p) => {
        emitProgress(
          emitter,
          projectId,
          'burning',
          mapPercent(p.percent, burnLower, burnUpper),
          `자막 입히는 중${p.timemark ? ` — ${p.timemark}` : ''}`,
        );
      },
    });

    checkCancelled(projectId);
    emitProgress(emitter, projectId, 'burning', burnUpper, '자막 입히기 완료');

    // ──────────────────────────────────────────
    // 6. SAVING (95 → 100%)
    // ──────────────────────────────────────────
    currentStage = 'saving';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'saving', STAGE_RANGE.saving.lower, '파일 저장 중');

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeName = sanitizeFilename(bundle.project.name);
    const outputFilename = `${safeName}_${timestamp}.mp4`;
    const outputPath = join(outputFolder, outputFilename);

    await copyFile(burnedPath, outputPath);

    // 저장 성공 후 프로젝트 상태 완료로 갱신
    await updateProjectStatus(projectId, { status: 'completed', outputPath });
    emitProgress(emitter, projectId, 'saving', STAGE_RANGE.saving.upper, '저장 완료');

    // ──────────────────────────────────────────
    // 7. DONE (100%)
    // ──────────────────────────────────────────
    currentStage = 'done';
    hooks?.onStageEnter?.(currentStage);
    emitProgress(emitter, projectId, 'done', 100, '처리 완료');

    const durationMs = Date.now() - startTime;
    emitter.complete({ projectId, outputPath, durationMs });
  } catch (error) {
    if (error instanceof ProcessCancelledError) {
      // 취소는 에러가 아닌 정상 종료로 간주. error 이벤트 대신 로그만.
      console.log(`처리 취소됨 (projectId=${projectId}, stage=${currentStage})`);
      try {
        await updateProjectStatus(projectId, {
          status: 'analyzed', // 취소 시 분석 완료 상태로 복귀
          errorMessage: '',
        });
      } catch {
        // 무시
      }
      return;
    }

    const message = error instanceof Error ? error.message : '알 수 없는 오류';
    console.error(`처리 파이프라인 오류 (projectId=${projectId}, stage=${currentStage}):`, error);

    try {
      await updateProjectStatus(projectId, { status: 'failed', errorMessage: message });
    } catch {
      // 무시 — 프로젝트가 사라졌거나 디스크 이슈
    }

    emitter.error({ projectId, stage: currentStage, message });
  } finally {
    // 임시 파일 정리 (성공·실패·취소 모두)
    for (const f of tempFiles) {
      try {
        await rm(f, { force: true });
      } catch {
        // 무시
      }
    }
    inflight.delete(projectId);
  }
}

/**
 * graceful cancel.
 * v1: 단계 경계 검사로만 정지. 진행 중인 ffmpeg 호출은 완료까지 진행되며,
 *     다음 단계 진입 시점에 ProcessCancelledError로 빠져나옴.
 * 진행 중이 아니면 false 반환 (no-op).
 */
export function cancelProcess(projectId: string): { cancelled: boolean } {
  if (!inflight.has(projectId)) {
    return { cancelled: false };
  }
  inflight.delete(projectId);
  return { cancelled: true };
}

/** 테스트/검증용 헬퍼. 실제 코드에서는 사용 X. */
export const __testing = {
  inflight,
  ProcessCancelledError,
  sanitizeFilename,
  mapPercent,
};
