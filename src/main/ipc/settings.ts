import { BrowserWindow, dialog, ipcMain } from 'electron';
import { GoogleGenAI } from '@google/genai';
import type { IpcResponse } from '@shared/types';
import type { IpcChannel, IpcArgs, IpcResult } from '@shared/settings';
import {
  clearApiKey,
  getSnapshot,
  saveApiKey,
  setOutputDir,
} from '../services/settings';

/**
 * G-401: 채널별로 IpcArgs/IpcResult를 추론하는 등록 헬퍼.
 * 핸들러 시그니처에서 args 타입과 반환 타입이 IPCMap에 잠겨 있어 컴파일 타임에 일관성 검증됨.
 */
function registerHandler<K extends IpcChannel>(
  channel: K,
  handler: (...args: IpcArgs<K>) => Promise<IpcResult<K>> | IpcResult<K>,
): void {
  ipcMain.handle(channel, async (_event, ...rawArgs: unknown[]): Promise<IpcResponse<IpcResult<K>>> => {
    try {
      const args = rawArgs as IpcArgs<K>;
      const data = await handler(...args);
      return { success: true, data };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '알 수 없는 오류',
      };
    }
  });
}

async function validateGeminiKey(key: string): Promise<{ ok: boolean; error?: string }> {
  const trimmed = key.trim();
  if (!trimmed) return { ok: false, error: 'API 키가 비어 있습니다.' };
  try {
    const ai = new GoogleGenAI({ apiKey: trimmed });
    // 토큰 비용 없는 가벼운 호출: 파일 목록 첫 페이지 fetch.
    // 키가 잘못되면 여기서 401/403 throw 됨 (Pager 생성 시점에 첫 페이지 동기 fetch).
    await ai.files.list({ config: { pageSize: 1 } });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '검증 실패';
    return { ok: false, error: msg };
  }
}

export function registerSettingsHandlers(): void {
  registerHandler('settings:get-snapshot', () => getSnapshot());

  registerHandler('settings:save-api-key', (key) => saveApiKey(key));

  registerHandler('settings:clear-api-key', () => clearApiKey());

  registerHandler('settings:validate-key', (key) => validateGeminiKey(key));

  registerHandler('settings:set-output-dir', (dir) => setOutputDir(dir));

  ipcMain.handle('settings:pick-output-dir', async (event): Promise<IpcResponse<IpcResult<'settings:pick-output-dir'>>> => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: '출력 폴더 선택',
            properties: ['openDirectory', 'createDirectory'],
          })
        : await dialog.showOpenDialog({
            title: '출력 폴더 선택',
            properties: ['openDirectory', 'createDirectory'],
          });
      if (result.canceled || result.filePaths.length === 0) {
        return { success: true, data: { canceled: true } };
      }
      return { success: true, data: { canceled: false, dir: result.filePaths[0] } };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '폴더 선택 실패',
      };
    }
  });
}
