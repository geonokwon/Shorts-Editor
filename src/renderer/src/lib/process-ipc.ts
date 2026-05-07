/**
 * Process(ffmpeg 파이프라인) IPC 헬퍼.
 * preload에서 `window.api.process`로 노출되며, 타입은 `@shared/process-ipc`.
 */

import type {
  ProcessApi,
  ProcessStage,
  ProcessProgressEvent,
  ProcessCompleteEvent,
  ProcessErrorEvent,
} from '@shared/process-ipc';

export type {
  ProcessApi,
  ProcessStage,
  ProcessProgressEvent,
  ProcessCompleteEvent,
  ProcessErrorEvent,
};

export const PROCESS_STAGE_ORDER: readonly ProcessStage[] = [
  'preparing',
  'cutting',
  'concatenating',
  'converting',
  'burning',
  'saving',
  'done',
];

export const PROCESS_STAGE_LABEL: Record<ProcessStage, string> = {
  preparing: '준비 중',
  cutting: '구간 자르는 중',
  concatenating: '구간 합치는 중',
  converting: '9:16 변환 중',
  burning: '자막 입히는 중',
  saving: '저장 중',
  done: '완료',
};

export function processStageIndex(stage: ProcessStage): number {
  return PROCESS_STAGE_ORDER.indexOf(stage);
}

/** 안전한 접근 헬퍼. preload에 process 채널이 없을 가능성에 대비. */
export function getProcessApi(): ProcessApi | undefined {
  const w = window as typeof window & { api?: { process?: ProcessApi } };
  return w.api?.process;
}
