/**
 * scripts/verify-analysis.ts
 * 분석 파이프라인의 IPC 외 동작을 단위로 검증.
 * - getApiKeyPlain / compressForAnalysis / analyzeVideo 를 deps 오버라이드로 stub
 * - SHORTS_PROJECTS_ROOT로 사용자 데이터 격리
 * - 진행 이벤트 순서, 성공/실패 시 상태 갱신, complete/error 이벤트 송출 검증
 *
 * 실행: scripts/run-verify-analysis.mjs (M5와 동일한 alias 치환 러너)
 */
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createProject, getProject, updateProjectStatus } from '../src/main/services/projects';
import {
  runAnalysis,
  __testing as pipelineInternal,
} from '../src/main/services/analysis-pipeline';
import type {
  AnalysisCompleteEvent,
  AnalysisErrorEvent,
  AnalysisProgressEvent,
  AnalysisStage,
} from '../src/shared/analysis-ipc';
import { STAGE_RANGE } from '../src/shared/analysis-ipc';
import type { AnalysisResult, ShortsOptions } from '../src/shared/analysis';
import type { AnalyzeOptions, AnalysisProgress } from '../src/main/services/gemini';
import type { FfmpegOptions } from '../src/shared/ffmpeg';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function assert(cond: unknown, msg: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${msg}`);
  } else {
    failed++;
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

const ROOT = mkdtempSync(join(tmpdir(), 'shorts-verify-analysis-'));
process.env.SHORTS_PROJECTS_ROOT = ROOT;
console.log(`[verify-analysis] SHORTS_PROJECTS_ROOT=${ROOT}`);

const DUMMY_OPTIONS: ShortsOptions = {
  targetDuration: 30,
  tone: 'funny',
  targetAudience: 'twenties',
  hookStrength: 'medium',
  subtitleStyle: 'simple',
  maxSegments: 3,
};

const DUMMY_ANALYSIS: AnalysisResult = {
  title: '테스트 숏츠',
  hook: '진짜 충격적인 결말',
  segments: [
    { start: 5, end: 15, reason: '핵심 장면' },
    { start: 30, end: 40, reason: '반전' },
  ],
  subtitles: [
    { start: 0, end: 3, text: '시작합니다', position: 'bottom' },
    { start: 12, end: 16, text: '실제로는 이 자막이 잘림', position: 'bottom' },
    { start: 25, end: 30, text: '한참 뒤 자막', position: 'top' }, // 출력 길이 20초 초과 → 클램프 후 제거
  ],
  music_mood: 'upbeat',
  videoAnalysis: '테스트 영상 분석',
  transcript: '테스트 원본 음성 전체 받아쓰기',
  translation: '테스트 원본 음성 전체 받아쓰기',
  customSections: [],
};

interface Recorder {
  progress: AnalysisProgressEvent[];
  complete: AnalysisCompleteEvent[];
  error: AnalysisErrorEvent[];
  stagesEntered: AnalysisStage[];
}

function makeRecorder(): Recorder & {
  emitter: {
    progress: (e: AnalysisProgressEvent) => void;
    complete: (e: AnalysisCompleteEvent) => void;
    error: (e: AnalysisErrorEvent) => void;
  };
  hooks: { onStageEnter: (s: AnalysisStage) => void };
} {
  const rec: Recorder = {
    progress: [],
    complete: [],
    error: [],
    stagesEntered: [],
  };
  return {
    ...rec,
    emitter: {
      progress: (e) => rec.progress.push(e),
      complete: (e) => rec.complete.push(e),
      error: (e) => rec.error.push(e),
    },
    hooks: {
      onStageEnter: (s) => rec.stagesEntered.push(s),
    },
  };
}

function makeFakeSourceVideo(): string {
  // 압축 stub은 input을 안 읽고 output만 만들지만, 파이프라인은 sourceVideo가 디스크에 존재해야 함
  const dir = mkdtempSync(join(tmpdir(), 'shorts-verify-src-'));
  const p = join(dir, 'fake-source.mp4');
  writeFileSync(p, 'not-a-real-video-but-exists');
  return p;
}

async function test_clamp(): Promise<void> {
  console.log('\n[test] clampSubtitlesToOutputDuration');
  const out = pipelineInternal.clampSubtitlesToOutputDuration(DUMMY_ANALYSIS);
  // segments 합산 = 10 + 10 = 20
  assert(out.segments.length === 2, 'segments 그대로');
  // 25→30 자막은 start=20, end=20 → 제거
  assert(
    out.subtitles.every((s) => s.end <= 20 && s.start <= 20),
    '모든 자막이 20초 이하로 클램프',
  );
  assert(
    out.subtitles.length === 2,
    '제로 길이가 된 자막은 제거 (3 → 2)',
  );
  // 12-16 자막은 start=12 그대로, end=16 (20 이하니 변동 없음)
  const second = out.subtitles[1];
  assert(second.start === 12 && second.end === 16, '범위 안 자막은 변동 없음');
}

async function test_happyPath(): Promise<void> {
  console.log('\n[test] runAnalysis happy path');
  const sourceVideo = makeFakeSourceVideo();
  const project = await createProject({
    name: '해피패스',
    sourceVideo,
    sourceDuration: 120,
    options: DUMMY_OPTIONS,
  });

  let compressCalled = false;
  let analyzeCalled = false;

  const fakeCompress = async (
    _input: string,
    output: string,
    opts: FfmpegOptions = {},
  ): Promise<void> => {
    compressCalled = true;
    // ffmpeg progress 스트리밍 흉내
    opts.onProgress?.({ percent: 50, timemark: '00:00:05.0' });
    opts.onProgress?.({ percent: 100, timemark: '00:00:10.0' });
    // 압축 결과물 파일 생성 (cleanup이 rm 시도하므로 존재해야 자연스러움 — 없어도 force:true라 OK)
    mkdirSync(join(output, '..'), { recursive: true });
    writeFileSync(output, 'fake-compressed-output');
  };

  const fakeAnalyze = async (
    _apiKey: string,
    _videoPath: string,
    _prompt: string,
    opts: AnalyzeOptions = {},
  ): Promise<AnalysisResult> => {
    analyzeCalled = true;
    const emit = (p: AnalysisProgress): void => opts.onProgress?.(p);
    emit({ stage: 'uploading', message: '업로드' });
    emit({ stage: 'processing', message: '대기' });
    emit({ stage: 'analyzing', message: '분석' });
    return DUMMY_ANALYSIS;
  };

  const fakeGetKey = async (): Promise<string> => 'AIzaFAKEKEY';

  const rec = makeRecorder();
  await runAnalysis(project.id, {
    emitter: rec.emitter,
    hooks: rec.hooks,
    deps: {
      getApiKeyPlain: fakeGetKey,
      compressForAnalysis: fakeCompress,
      analyzeVideo: fakeAnalyze,
    },
  });

  assert(compressCalled, 'compressForAnalysis 호출됨');
  assert(analyzeCalled, 'analyzeVideo 호출됨');
  assert(rec.complete.length === 1, 'complete 이벤트 1회 발생');
  assert(rec.error.length === 0, 'error 이벤트 발생 안 함');
  assert(rec.progress.length > 0, 'progress 이벤트 다수 발생');

  // 단계 진입 순서 (uploading은 두 번 나올 수 있음 — 파이프라인 시작 시 emit + Gemini 콜백)
  const expectedOrder: AnalysisStage[] = [
    'compressing',
    'uploading',
    'processing',
    'analyzing',
    'validating',
    'saving',
    'done',
  ];
  // hooks는 단계가 처음 진입할 때만 호출되므로 unique 시퀀스로 비교
  const dedupedHooks = rec.stagesEntered.filter(
    (s, i, arr) => i === 0 || arr[i - 1] !== s,
  );
  assert(
    JSON.stringify(dedupedHooks) === JSON.stringify(expectedOrder),
    `stagesEntered 순서 정확 (got: ${dedupedHooks.join('→')})`,
  );

  // 첫 progress는 compressing, percent는 STAGE_RANGE.compressing.lower
  const first = rec.progress[0];
  assert(
    first.stage === 'compressing' && first.percent === STAGE_RANGE.compressing.lower,
    'compressing 진입 시 percent=0',
  );
  // 마지막 progress는 done 100
  const last = rec.progress[rec.progress.length - 1];
  assert(last.stage === 'done' && last.percent === 100, 'done 진입 시 percent=100');

  // 누적 percent 단조 증가 (스테이지 경계 + 내부 progress 콜백 모두 stages range 안)
  let prevPercent = -1;
  let monotonic = true;
  for (const p of rec.progress) {
    if (p.percent < prevPercent - 0.0001) {
      monotonic = false;
      break;
    }
    prevPercent = p.percent;
  }
  assert(monotonic, 'percent 단조 비감소');

  // 프로젝트 상태 → analyzed
  const after = await getProject(project.id);
  assert(after.project.status === 'analyzed', '상태가 analyzed로 갱신');
  assert(after.analysis !== undefined, 'analysis.json 저장됨');
  assert(after.analysis?.title === DUMMY_ANALYSIS.title, '저장된 analysis 내용 일치');

  // 압축 임시 파일은 cleanup 됨
  const compPath = join(ROOT, project.id, 'temp', 'compressed.mp4');
  assert(!existsSync(compPath), '임시 압축 파일 cleanup');

  // complete 이벤트 페이로드
  assert(rec.complete[0].projectId === project.id, 'complete projectId 일치');
  assert(
    rec.complete[0].analysis.subtitles.length === 2,
    'complete의 analysis는 클램프된 결과',
  );
}

async function test_errorPath(): Promise<void> {
  console.log('\n[test] runAnalysis error path (analyzeVideo throws)');
  const sourceVideo = makeFakeSourceVideo();
  const project = await createProject({
    name: '에러패스',
    sourceVideo,
    sourceDuration: 60,
    options: DUMMY_OPTIONS,
  });

  const fakeCompress = async (_i: string, o: string): Promise<void> => {
    mkdirSync(join(o, '..'), { recursive: true });
    writeFileSync(o, 'fake');
  };
  const fakeAnalyze = async (): Promise<AnalysisResult> => {
    throw new Error('Gemini 모의 실패');
  };
  const fakeGetKey = async (): Promise<string> => 'AIzaKEY';

  const rec = makeRecorder();
  await runAnalysis(project.id, {
    emitter: rec.emitter,
    hooks: rec.hooks,
    deps: {
      getApiKeyPlain: fakeGetKey,
      compressForAnalysis: fakeCompress,
      analyzeVideo: fakeAnalyze,
    },
  });

  assert(rec.complete.length === 0, 'complete 이벤트 미발생');
  assert(rec.error.length === 1, 'error 이벤트 1회 발생');
  assert(
    rec.error[0].message.includes('Gemini 모의 실패'),
    'error.message에 원인 포함',
  );
  assert(rec.error[0].projectId === project.id, 'error projectId 일치');

  const after = await getProject(project.id);
  assert(after.project.status === 'failed', '상태가 failed로 갱신');
  assert(
    after.project.errorMessage?.includes('Gemini 모의 실패'),
    'project.errorMessage 저장',
  );
}

async function test_missingApiKey(): Promise<void> {
  console.log('\n[test] runAnalysis without API key');
  const sourceVideo = makeFakeSourceVideo();
  const project = await createProject({
    name: '키없음',
    sourceVideo,
    sourceDuration: 60,
    options: DUMMY_OPTIONS,
  });

  const fakeCompress = async (_i: string, o: string): Promise<void> => {
    mkdirSync(join(o, '..'), { recursive: true });
    writeFileSync(o, 'fake');
  };
  const fakeGetKey = async (): Promise<string | undefined> => undefined;

  const rec = makeRecorder();
  await runAnalysis(project.id, {
    emitter: rec.emitter,
    hooks: rec.hooks,
    deps: {
      getApiKeyPlain: fakeGetKey,
      compressForAnalysis: fakeCompress,
      analyzeVideo: async () => DUMMY_ANALYSIS,
    },
  });

  assert(rec.error.length === 1, '키 없음 → error 발생');
  assert(
    rec.error[0].message.includes('API 키'),
    'error 메시지에 API 키 언급',
  );
}

async function test_invalidStatus(): Promise<void> {
  console.log('\n[test] runAnalysis on already-analyzed project (rejected)');
  const sourceVideo = makeFakeSourceVideo();
  const project = await createProject({
    name: '이미분석됨',
    sourceVideo,
    sourceDuration: 60,
    options: DUMMY_OPTIONS,
  });
  // 강제로 상태를 'analyzed'로
  await updateProjectStatus(project.id, { status: 'analyzed' });

  const rec = makeRecorder();
  await runAnalysis(project.id, {
    emitter: rec.emitter,
    deps: {
      getApiKeyPlain: async () => 'AIzaKEY',
      compressForAnalysis: async () => undefined,
      analyzeVideo: async () => DUMMY_ANALYSIS,
    },
  });

  assert(rec.error.length === 1, '잘못된 상태 → error');
  assert(
    rec.error[0].message.includes('analyzed'),
    'error 메시지에 현재 상태 표시',
  );
}

async function test_failedRetry(): Promise<void> {
  console.log('\n[test] failed 상태에서 재시도 가능');
  const sourceVideo = makeFakeSourceVideo();
  const project = await createProject({
    name: '재시도',
    sourceVideo,
    sourceDuration: 60,
    options: DUMMY_OPTIONS,
  });
  await updateProjectStatus(project.id, {
    status: 'failed',
    errorMessage: '이전 실패',
  });

  const fakeCompress = async (_i: string, o: string): Promise<void> => {
    mkdirSync(join(o, '..'), { recursive: true });
    writeFileSync(o, 'fake');
  };

  const rec = makeRecorder();
  await runAnalysis(project.id, {
    emitter: rec.emitter,
    deps: {
      getApiKeyPlain: async () => 'AIzaKEY',
      compressForAnalysis: fakeCompress,
      analyzeVideo: async () => DUMMY_ANALYSIS,
    },
  });

  assert(rec.complete.length === 1, '재시도 성공');
  assert(rec.error.length === 0, '에러 없음');

  const after = await getProject(project.id);
  assert(after.project.status === 'analyzed', '상태가 analyzed로 갱신');
}

async function main(): Promise<void> {
  try {
    await test_clamp();
    await test_happyPath();
    await test_errorPath();
    await test_missingApiKey();
    await test_invalidStatus();
    await test_failedRetry();
  } catch (err) {
    console.error('\n[verify-analysis] 예외 발생:', err);
    failed++;
  } finally {
    rmSync(ROOT, { recursive: true, force: true });
  }

  console.log(`\n[verify-analysis] ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.log('실패 항목:');
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
}

void main();
