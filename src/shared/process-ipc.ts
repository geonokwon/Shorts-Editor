import type { IpcResponse } from './types';

/**
 * 처리(ffmpeg) 파이프라인 단계.
 * percent 가중치(고정):
 *   preparing       0 →   2  (메타/존재성 검증)
 *   cutting         2 →  30  (각 segment를 -c copy로 컷)
 *   concatenating  30 →  40  (concat demuxer로 합치기)
 *   converting     40 →  65  (9:16 중앙 크롭 + 1080×1920 리스케일)
 *   burning        65 →  95  (ASS 자막 burn-in — 가장 무거움)
 *   saving         95 → 100  (출력 폴더로 이동/검증)
 *   done          100
 *
 * 가중치 출처: M9 분석. burning이 가장 비용이 크고(필터 + 리인코딩),
 * cutting은 -c copy라서 빠르지만 segment 수에 따라 가변.
 */
export type ProcessStage =
  | 'preparing'
  | 'cutting'
  | 'concatenating'
  | 'converting'
  | 'burning'
  | 'saving'
  | 'done';

/**
 * process:start 입력.
 * - fontFamily/fontFile: 사용자 자막 폰트 선택. 미지정이면 기본(Pretendard).
 *   ASS burn-in 단계에서 ffmpeg fontfile= 또는 Style.Fontname 으로 적용.
 */
export interface ProcessStartInput {
  projectId: string;
  fontFamily?: string;
  fontFile?: string;
}

/** invoke 채널 (요청-응답형) */
export interface ProcessIPCMap {
  'process:start': {
    args: [input: ProcessStartInput];
    result: { started: true };
  };
  'process:cancel': {
    args: [input: { projectId: string }];
    result: { cancelled: boolean };
  };
}

export type ProcessChannel = keyof ProcessIPCMap;
export type ProcessArgs<K extends ProcessChannel> = ProcessIPCMap[K]['args'];
export type ProcessResultOf<K extends ProcessChannel> =
  ProcessIPCMap[K]['result'];

/**
 * 렌더러 수신 이벤트 채널 이름 (webContents.send).
 * 메인/프리로드/렌더러가 동일 문자열 참조하도록 상수로 export.
 */
export const PROCESS_EVENT = {
  progress: 'process:progress',
  complete: 'process:complete',
  error: 'process:error',
} as const;

export type ProcessEventChannel =
  (typeof PROCESS_EVENT)[keyof typeof PROCESS_EVENT];

/** progress 이벤트 페이로드 */
export interface ProcessProgressEvent {
  projectId: string;
  stage: ProcessStage;
  /** 0~100 누적 진행률 */
  percent: number;
  message?: string;
}

/** complete 이벤트 페이로드 */
export interface ProcessCompleteEvent {
  projectId: string;
  /** 최종 산출물(output.mp4) 절대 경로 */
  outputPath: string;
  /** 처리 소요 시간(ms) */
  durationMs: number;
}

/** error 이벤트 페이로드 */
export interface ProcessErrorEvent {
  projectId: string;
  stage: ProcessStage;
  message: string;
}

/**
 * 이벤트 채널 → 페이로드 타입 매핑.
 * preload의 onProgress/onComplete/onError 헬퍼가 동일 매핑으로 구독.
 */
export interface ProcessEventMap {
  'process:progress': ProcessProgressEvent;
  'process:complete': ProcessCompleteEvent;
  'process:error': ProcessErrorEvent;
}

/** 단계별 누적 percent 경계. 단계 시작 시 lower, 단계 끝 시 upper로 emit. */
export const STAGE_RANGE: Record<ProcessStage, { lower: number; upper: number }> = {
  preparing: { lower: 0, upper: 2 },
  cutting: { lower: 2, upper: 30 },
  concatenating: { lower: 30, upper: 40 },
  converting: { lower: 40, upper: 65 },
  burning: { lower: 65, upper: 95 },
  saving: { lower: 95, upper: 100 },
  done: { lower: 100, upper: 100 },
};

/** 렌더러에서 사용할 process API. preload contextBridge로 노출. */
export interface ProcessApi {
  start: (
    input: ProcessStartInput,
  ) => Promise<IpcResponse<{ started: true }>>;
  cancel: (
    input: { projectId: string },
  ) => Promise<IpcResponse<{ cancelled: boolean }>>;
  /** 구독 함수. 반환값을 호출하면 해제. */
  onProgress: (cb: (e: ProcessProgressEvent) => void) => () => void;
  onComplete: (cb: (e: ProcessCompleteEvent) => void) => () => void;
  onError: (cb: (e: ProcessErrorEvent) => void) => () => void;
}
