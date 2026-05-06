import { ipcMain, shell } from 'electron';
import type { IpcResponse } from '@shared/types';
import type {
  KnowledgeArgs,
  KnowledgeChannel,
  KnowledgeResult,
} from '@shared/knowledge';
import {
  deleteKnowledge,
  knowledgeRoot,
  listKnowledge,
  readKnowledge,
  renameKnowledge,
  restoreDefaults,
  updateKnowledge,
  uploadKnowledge,
} from '../services/knowledge';

/**
 * G-401: 채널별로 KnowledgeArgs/KnowledgeResult를 추론하는 등록 헬퍼.
 * (settings/projects 패턴을 그대로 따름.)
 */
function registerHandler<K extends KnowledgeChannel>(
  channel: K,
  handler: (
    ...args: KnowledgeArgs<K>
  ) => Promise<KnowledgeResult<K>> | KnowledgeResult<K>,
): void {
  ipcMain.handle(
    channel,
    async (
      _event,
      ...rawArgs: unknown[]
    ): Promise<IpcResponse<KnowledgeResult<K>>> => {
      try {
        const args = rawArgs as KnowledgeArgs<K>;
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

export function registerKnowledgeHandlers(): void {
  registerHandler('knowledge:list', () => listKnowledge());
  registerHandler('knowledge:read', (name) => readKnowledge(name));
  registerHandler('knowledge:upload', (name, content) =>
    uploadKnowledge(name, content),
  );
  registerHandler('knowledge:rename', (oldName, newName) =>
    renameKnowledge(oldName, newName),
  );
  registerHandler('knowledge:update', (name, content) =>
    updateKnowledge(name, content),
  );
  registerHandler('knowledge:delete', (name) => deleteKnowledge(name));
  registerHandler('knowledge:restoreDefaults', (mode) => restoreDefaults(mode));
  registerHandler('knowledge:openFolder', async () => {
    const path = knowledgeRoot();
    // openPath는 실패 시 비어있지 않은 string(에러 메시지) 반환.
    const err = await shell.openPath(path);
    if (err) {
      throw new Error(`폴더를 열 수 없습니다: ${err}`);
    }
    return { path };
  });
}
