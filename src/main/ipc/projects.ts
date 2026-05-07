import { ipcMain, shell } from 'electron';
import { z } from 'zod';
import type { IpcResponse } from '@shared/types';
import type {
  ProjectsArgs,
  ProjectsChannel,
  ProjectsResult,
} from '@shared/projects';
import {
  createProject,
  deleteProject,
  getHistory,
  getProject,
  getProjectFolder,
  listProjects,
  renameProject,
  restoreFromHistory,
  saveAnalysis,
  saveEdit,
  updateProjectStatus,
} from '../services/projects';

const RenameInputSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(100),
});

/**
 * G-401: 채널별로 ProjectsArgs/ProjectsResult를 추론하는 등록 헬퍼.
 * (settings.ts의 패턴을 그대로 따름.)
 */
function registerHandler<K extends ProjectsChannel>(
  channel: K,
  handler: (
    ...args: ProjectsArgs<K>
  ) => Promise<ProjectsResult<K>> | ProjectsResult<K>,
): void {
  ipcMain.handle(
    channel,
    async (
      _event,
      ...rawArgs: unknown[]
    ): Promise<IpcResponse<ProjectsResult<K>>> => {
      try {
        const args = rawArgs as ProjectsArgs<K>;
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

export function registerProjectsHandlers(): void {
  registerHandler('projects:create', (input) => createProject(input));
  registerHandler('projects:list', () => listProjects());
  registerHandler('projects:get', (id) => getProject(id));
  registerHandler('projects:updateStatus', (id, patch) =>
    updateProjectStatus(id, patch),
  );
  registerHandler('projects:rename', (id, name) => {
    const parsed = RenameInputSchema.parse({ id, name });
    return renameProject(parsed.id, parsed.name);
  });
  registerHandler('projects:saveAnalysis', (id, analysis) =>
    saveAnalysis(id, analysis),
  );
  registerHandler('projects:saveEdit', (id, edit, note) =>
    saveEdit(id, edit, note),
  );
  registerHandler('projects:delete', (id, confirm) =>
    deleteProject(id, confirm),
  );
  registerHandler('projects:getHistory', (id) => getHistory(id));
  registerHandler('projects:restoreHistory', (id, filename) =>
    restoreFromHistory(id, filename),
  );
  registerHandler('projects:openFolder', async (id) => {
    const { path } = await getProjectFolder(id);
    const err = await shell.openPath(path);
    if (err) throw new Error(`폴더를 열 수 없습니다: ${err}`);
    return { path };
  });
  registerHandler('projects:revealOutput', async (id) => {
    const bundle = await getProject(id);
    const outputPath = bundle.project.outputPath;
    if (!outputPath) {
      throw new Error('아직 처리된 영상이 없습니다.');
    }
    // showItemInFolder는 sync (void). 결과 영상 파일을 Finder/Explorer에서 highlight.
    shell.showItemInFolder(outputPath);
    return { path: outputPath };
  });
}
