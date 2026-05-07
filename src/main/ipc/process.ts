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

/**
 * process-pipeline 서비스 시그니처 — video-engineer가
 * `src/main/services/process-pipeline.ts`에 작성. 분석 파이프라인과 동일한
 * Emitter/RunOptions 패턴을 따른다고 가정.
 *
 * 모듈이 아직 없을 수도 있어 lazy require로 로드. 모듈 누락 시 한국어 에러로 응답.
 */
export interface ProcessPipelineEmitter {
  progress: (e: ProcessProgressEvent) => void;
  complete: (e: ProcessCompleteEvent) => void;
  error: (e: ProcessErrorEvent) => void;
}

export interface RunProcessOptions {
  emitter: ProcessPipelineEmitter;
}

interface ProcessPipelineModule {
  runProcess: (
    projectId: string,
    options: RunProcessOptions,
  ) => Promise<void>;
  cancelProcess: (projectId: string) => { cancelled: boolean };
}

/**
 * lazy require — video-engineer가 process-pipeline.ts를 아직 안 만들었어도
 * IPC 등록 자체는 성공하고, 실제 호출 시점에만 모듈을 찾는다.
 */
function loadPipeline(): ProcessPipelineModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('../services/process-pipeline') as Partial<ProcessPipelineModule>;
  if (typeof mod.runProcess !== 'function' || typeof mod.cancelProcess !== 'function') {
    throw new Error('처리 파이프라인이 아직 구현되지 않았습니다.');
  }
  return mod as ProcessPipelineModule;
}

const StartInputSchema = z.object({ projectId: z.string().min(1) });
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
    const { runProcess } = loadPipeline();
    const emitter = buildEmitterFor(sender);
    // 의도적으로 await 하지 않음 — 즉시 invoke 응답을 돌려주고
    // 파이프라인은 백그라운드에서 진행되며 이벤트로 결과를 전달.
    void runProcess(parsed.data.projectId, { emitter });
    return { started: true };
  });

  registerHandler('process:cancel', (_sender, input) => {
    const parsed = CancelInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error('projectId가 필요합니다.');
    }
    const { cancelProcess } = loadPipeline();
    return cancelProcess(parsed.data.projectId);
  });
}
