import { contextBridge, ipcRenderer } from 'electron';
import type { ElectronApi, IpcResponse, PingResult } from '@shared/types';
import type {
  ProjectsApi,
  ProjectsArgs,
  ProjectsChannel,
  ProjectsResult,
} from '@shared/projects';

function invokeProjects<K extends ProjectsChannel>(
  channel: K,
  ...args: ProjectsArgs<K>
): Promise<IpcResponse<ProjectsResult<K>>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<
    IpcResponse<ProjectsResult<K>>
  >;
}

const projects: ProjectsApi = {
  create: (input) => invokeProjects('projects:create', input),
  list: () => invokeProjects('projects:list'),
  get: (id) => invokeProjects('projects:get', id),
  updateStatus: (id, patch) => invokeProjects('projects:updateStatus', id, patch),
  saveAnalysis: (id, analysis) => invokeProjects('projects:saveAnalysis', id, analysis),
  saveEdit: (id, edit, note) => invokeProjects('projects:saveEdit', id, edit, note),
  delete: (id, confirm) => invokeProjects('projects:delete', id, confirm),
  getHistory: (id) => invokeProjects('projects:getHistory', id),
  restoreHistory: (id, filename) =>
    invokeProjects('projects:restoreHistory', id, filename),
};

const api: ElectronApi & { projects: ProjectsApi } = {
  app: {
    ping: (): Promise<IpcResponse<PingResult>> =>
      ipcRenderer.invoke('app:ping'),
  },
  projects,
};

export type ContextBridgeApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
