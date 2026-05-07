import { ipcMain, type WebContents } from 'electron';
import { z } from 'zod';
import type { IpcResponse } from '@shared/types';
import {
  PROCESS_EVENT,
  type ProcessArgs,
  type ProcessChannel,
  type ProcessCompleteEvent,
  type ProcessErrorEvent,
  type ProcessProgressEvent,
  type ProcessResultOf,
} from '@shared/process-ipc';
import {
  runProcess,
  cancelProcess,
  type ProcessEmitter,
} from '../services/process-pipeline';

/**
 * process-pipeline 모듈은 정적 import — electron-vite/Rollup이 번들에 포함시킴.
 * (옛 lazy require 방식은 빌드 타임 정적 분석을 통과 못 해서
 * `out/main/index.js` 런타임에 "Cannot find module" 발생)
 */
export type ProcessPipelineEmitter = ProcessEmitter;

const StartInputSchema = z.object({
  projectId: z.string().min(1),
  fontFamily: z.string().optional(),
  fontFile: z.string().optional(),
});
const CancelInputSchema = z.object({ projectId: z.string().min(1) });

/**
 * G-401: 채널별 args/result 추론 헬퍼. analysis.ts와 동일 패턴.
 */
function registerHandler<K extends ProcessChannel>(
  channel: K,
  handler: (
    sender: WebContents,
    ...args: ProcessArgs<K>
  ) => Promise<ProcessResultOf<K>> | ProcessResultOf<K>,
): void {
  ipcMain.handle(
    channel,
    async (
      event,
      ...rawArgs: unknown[]
    ): Promise<IpcResponse<ProcessResultOf<K>>> => {
      try {
        const args = rawArgs as ProcessArgs<K>;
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
 * sender가 destroyed면 send를 swallow. 처리 도중 윈도우가 닫혀도 메인이 죽지 않게.
 */
function safeSend<T>(sender: WebContents, channel: string, payload: T): void {
  if (sender.isDestroyed()) return;
  try {
    sender.send(channel, payload);
  } catch {
    // 통신 실패 무시 — 다음 emit 시 isDestroyed로 차단됨
  }
}

function buildEmitterFor(sender: WebContents): ProcessPipelineEmitter {
  return {
    progress: (e: ProcessProgressEvent) =>
      safeSend(sender, PROCESS_EVENT.progress, e),
    complete: (e: ProcessCompleteEvent) =>
      safeSend(sender, PROCESS_EVENT.complete, e),
    error: (e: ProcessErrorEvent) =>
      safeSend(sender, PROCESS_EVENT.error, e),
  };
}

export function registerProcessHandlers(): void {
  registerHandler('process:start', (sender, input) => {
    const parsed = StartInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error('projectId가 필요합니다.');
    }
    const emitter = buildEmitterFor(sender);
    // 의도적으로 await 하지 않음 — 즉시 invoke 응답을 돌려주고
    // 파이프라인은 백그라운드에서 진행되며 이벤트로 결과를 전달.
    void runProcess(parsed.data.projectId, {
      emitter,
      fontFamily: parsed.data.fontFamily,
      fontFile: parsed.data.fontFile,
    });
    return { started: true };
  });

  registerHandler('process:cancel', (_sender, input) => {
    const parsed = CancelInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error('projectId가 필요합니다.');
    }
    return cancelProcess(parsed.data.projectId);
  });
}
