/**
 * Analysis IPC contract — locally declared for renderer until architect agent
 * exposes the matching channel/types via shared. We only consume the API at
 * runtime; if `window.api.analysis` is missing we surface a clear UI message.
 */

import type { AnalysisResult, IpcResponse } from '@shared/types';

export type AnalysisStage =
  | 'compressing'
  | 'uploading'
  | 'processing'
  | 'analyzing'
  | 'validating'
  | 'saving'
  | 'done';

export interface ProgressPayload {
  projectId: string;
  stage: AnalysisStage;
  percent: number;
  message: string;
}

export interface CompletePayload {
  projectId: string;
  analysis: AnalysisResult;
}

export interface ErrorPayload {
  projectId: string;
  stage: AnalysisStage;
  message: string;
}

export interface AnalysisApi {
  start: (input: { projectId: string }) => Promise<IpcResponse<{ started: true }>>;
  cancel: (input: { projectId: string }) => Promise<IpcResponse<void>>;
  onProgress: (cb: (p: ProgressPayload) => void) => () => void;
  onComplete: (cb: (p: CompletePayload) => void) => () => void;
  onError: (cb: (p: ErrorPayload) => void) => () => void;
}

export const STAGE_ORDER: readonly AnalysisStage[] = [
  'compressing',
  'uploading',
  'processing',
  'analyzing',
  'validating',
  'saving',
  'done',
];

export const STAGE_LABEL: Record<AnalysisStage, string> = {
  compressing: '영상 압축 중',
  uploading: 'Gemini 업로드 중',
  processing: '처리 대기 중',
  analyzing: 'AI 분석 중',
  validating: '결과 검증 중',
  saving: '저장 중',
  done: '완료',
};

export function stageIndex(stage: AnalysisStage): number {
  return STAGE_ORDER.indexOf(stage);
}

/** 안전한 접근 헬퍼. preload에 analysis 채널이 아직 없을 수 있음. */
export function getAnalysisApi(): AnalysisApi | undefined {
  const w = window as typeof window & { api?: { analysis?: AnalysisApi } };
  return w.api?.analysis;
}
