import { ipcMain, type WebContents } from 'electron';
import type { IpcResponse } from '@shared/types';
import {
  ANALYSIS_EVENT,
  type AnalysisArgs,
  type AnalysisChannel,
  type AnalysisCompleteEvent,
  type AnalysisErrorEvent,
  type AnalysisProgressEvent,
  type AnalysisResultOf,
} from '@shared/analysis-ipc';
import {
  cancelAnalysis,
  runAnalysis,
  type PipelineEmitter,
} from '../services/analysis-pipeline';

/**
 * G-401: 채널별 args/result 추론 헬퍼.
 * (settings/projects ipc 등록과 동일 패턴.)
 */
function registerHandler<K extends AnalysisChannel>(
  channel: K,
  handler: (
    sender: WebContents,
    ...args: AnalysisArgs<K>
  ) => Promise<AnalysisResultOf<K>> | AnalysisResultOf<K>,
): void {
  ipcMain.handle(
    channel,
    async (
      event,
      ...rawArgs: unknown[]
    ): Promise<IpcResponse<AnalysisResultOf<K>>> => {
      try {
        const args = rawArgs as AnalysisArgs<K>;
        const data = await handler(event.sender, ...args);
        return { success: true, data };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : '알 수 없는 오류',
        };
      }
    },
  );
}

/**
 * sender가 destroyed면 send를 swallow. 진행 중에 윈도우가 닫혀도 메인이 죽지 않게.
 */
function safeSend<T>(sender: WebContents, channel: string, payload: T): void {
  if (sender.isDestroyed()) return;
  try {
    sender.send(channel, payload);
  } catch {
    // 통신 실패 무시 — 다음 emit 시 isDestroyed로 차단됨
  }
}

function buildEmitterFor(sender: WebContents): PipelineEmitter {
  return {
    progress: (e: AnalysisProgressEvent) =>
      safeSend(sender, ANALYSIS_EVENT.progress, e),
    complete: (e: AnalysisCompleteEvent) =>
      safeSend(sender, ANALYSIS_EVENT.complete, e),
    error: (e: AnalysisErrorEvent) =>
      safeSend(sender, ANALYSIS_EVENT.error, e),
  };
}

export function registerAnalysisHandlers(): void {
  registerHandler('analysis:start', (sender, input) => {
    if (!input?.projectId) {
      throw new Error('projectId가 필요합니다.');
    }
    const emitter = buildEmitterFor(sender);
    // 의도적으로 await 하지 않음 — 즉시 invoke 응답을 돌려주고
    // 파이프라인은 백그라운드에서 진행되며 이벤트로 결과를 전달.
    void runAnalysis(input.projectId, { emitter });
    return { started: true };
  });

  registerHandler('analysis:cancel', (_sender, input) => {
    if (!input?.projectId) {
      throw new Error('projectId가 필요합니다.');
    }
    return cancelAnalysis(input.projectId);
  });
}
