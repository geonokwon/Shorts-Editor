import { ipcMain } from 'electron';
import type { IpcResponse } from '@shared/types';
import type {
  SystemArgs,
  SystemChannel,
  SystemResult,
} from '@shared/system';
import { getSystemFonts } from '../services/fonts';

/**
 * G-401: 채널별 args/result 추론 헬퍼. 다른 도메인(analysis/process)과 동일 패턴.
 */
function registerHandler<K extends SystemChannel>(
  channel: K,
  handler: (...args: SystemArgs<K>) => Promise<SystemResult<K>> | SystemResult<K>,
): void {
  ipcMain.handle(
    channel,
    async (_event, ...rawArgs: unknown[]): Promise<IpcResponse<SystemResult<K>>> => {
      try {
        const args = rawArgs as SystemArgs<K>;
        const data = await handler(...args);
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

export function registerSystemHandlers(): void {
  registerHandler('system:listFonts', async () => {
    return getSystemFonts();
  });
}
