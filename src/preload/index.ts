import { contextBridge, ipcRenderer } from 'electron';
import type { IpcResponse } from '@shared/types';
import type { IpcChannel, IpcArgs, IpcResult, SettingsApi } from '@shared/settings';
import type {
  ProjectsApi,
  ProjectsArgs,
  ProjectsChannel,
  ProjectsResult,
} from '@shared/projects';

function invoke<K extends IpcChannel>(
  channel: K,
  ...args: IpcArgs<K>
): Promise<IpcResponse<IpcResult<K>>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<IpcResponse<IpcResult<K>>>;
}

function invokeProjects<K extends ProjectsChannel>(
  channel: K,
  ...args: ProjectsArgs<K>
): Promise<IpcResponse<ProjectsResult<K>>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<
    IpcResponse<ProjectsResult<K>>
  >;
}

const settings: SettingsApi = {
  getSnapshot: () => invoke('settings:get-snapshot'),
  saveApiKey: (key) => invoke('settings:save-api-key', key),
  clearApiKey: () => invoke('settings:clear-api-key'),
  validateKey: (key) => invoke('settings:validate-key', key),
  setOutputDir: (dir) => invoke('settings:set-output-dir', dir),
  pickOutputDir: () => invoke('settings:pick-output-dir'),
};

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

const api = {
  app: {
    ping: () => invoke('app:ping'),
  },
  settings,
  projects,
};


export type ContextBridgeApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
