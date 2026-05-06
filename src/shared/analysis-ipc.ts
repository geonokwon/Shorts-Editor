import type { AnalysisResult } from './analysis';
import type { IpcResponse } from './types';

/**
 * 분석 파이프라인 단계.
 * percent 가중치(고정):
 *   compressing  0  → 20
 *   uploading   20  → 30
 *   processing  30  → 50
 *   analyzing   50  → 80
 *   validating  80  → 90
 *   saving      90  → 100
 *   done       100
 */
export type AnalysisStage =
  | 'compressing'
  | 'uploading'
  | 'processing'
  | 'analyzing'
  | 'validating'
  | 'saving'
  | 'done';

/** invoke 채널 (요청-응답형) */
export interface AnalysisIPCMap {
  'analysis:start': {
    args: [input: { projectId: string }];
    result: { started: true };
  };
  'analysis:cancel': {
    args: [input: { projectId: string }];
    result: { cancelled: boolean };
  };
}

export type AnalysisChannel = keyof AnalysisIPCMap;
export type AnalysisArgs<K extends AnalysisChannel> = AnalysisIPCMap[K]['args'];
export type AnalysisResultOf<K extends AnalysisChannel> =
  AnalysisIPCMap[K]['result'];

/**
 * 렌더러 수신 이벤트 채널 이름 (webContents.send).
 * 상수로 export 해두어 메인/프리로드/렌더러가 같은 문자열 참조.
 */
export const ANALYSIS_EVENT = {
  progress: 'analysis:progress',
  complete: 'analysis:complete',
  error: 'analysis:error',
} as const;

export type AnalysisEventChannel =
  (typeof ANALYSIS_EVENT)[keyof typeof ANALYSIS_EVENT];

/** progress 이벤트 페이로드 */
export interface AnalysisProgressEvent {
  projectId: string;
  stage: AnalysisStage;
  /** 0~100 누적 진행률 */
  percent: number;
  message: string;
}

/** complete 이벤트 페이로드 */
export interface AnalysisCompleteEvent {
  projectId: string;
  analysis: AnalysisResult;
}

/** error 이벤트 페이로드 */
export interface AnalysisErrorEvent {
  projectId: string;
  stage: AnalysisStage;
  message: string;
}

/**
 * 이벤트 채널 → 페이로드 타입 매핑.
 * preload의 onProgress/onComplete/onError 헬퍼가 동일 매핑으로 구독.
 */
export interface AnalysisEventMap {
  'analysis:progress': AnalysisProgressEvent;
  'analysis:complete': AnalysisCompleteEvent;
  'analysis:error': AnalysisErrorEvent;
}

/** 단계별 누적 percent 경계. 단계 시작 시 lower, 단계 끝 시 upper로 emit. */
export const STAGE_RANGE: Record<AnalysisStage, { lower: number; upper: number }> = {
  compressing: { lower: 0, upper: 20 },
  uploading: { lower: 20, upper: 30 },
  processing: { lower: 30, upper: 50 },
  analyzing: { lower: 50, upper: 80 },
  validating: { lower: 80, upper: 90 },
  saving: { lower: 90, upper: 100 },
  done: { lower: 100, upper: 100 },
};

/** 렌더러에서 사용할 analysis API. preload contextBridge로 노출. */
export interface AnalysisApi {
  start: (
    input: { projectId: string },
  ) => Promise<IpcResponse<{ started: true }>>;
  cancel: (
    input: { projectId: string },
  ) => Promise<IpcResponse<{ cancelled: boolean }>>;
  /** 구독 함수. 반환값을 호출하면 해제. */
  onProgress: (cb: (e: AnalysisProgressEvent) => void) => () => void;
  onComplete: (cb: (e: AnalysisCompleteEvent) => void) => () => void;
  onError: (cb: (e: AnalysisErrorEvent) => void) => () => void;
}
