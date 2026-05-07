import {
  contextBridge,
  ipcRenderer,
  webUtils,
  type IpcRendererEvent,
} from 'electron';
import type { IpcResponse } from '@shared/types';
import type { IpcChannel, IpcArgs, IpcResult, SettingsApi } from '@shared/settings';
import type {
  ProjectsApi,
  ProjectsArgs,
  ProjectsChannel,
  ProjectsResult,
} from '@shared/projects';
import {
  ANALYSIS_EVENT,
  type AnalysisApi,
  type AnalysisArgs,
  type AnalysisChannel,
  type AnalysisCompleteEvent,
  type AnalysisErrorEvent,
  type AnalysisProgressEvent,
  type AnalysisResultOf,
} from '@shared/analysis-ipc';
import {
  PROCESS_EVENT,
  type ProcessApi,
  type ProcessArgs,
  type ProcessChannel,
  type ProcessCompleteEvent,
  type ProcessErrorEvent,
  type ProcessProgressEvent,
  type ProcessResultOf,
} from '@shared/process-ipc';
import type {
  KnowledgeApi,
  KnowledgeArgs,
  KnowledgeChannel,
  KnowledgeResult,
} from '@shared/knowledge';
import type {
  SystemApi,
  SystemArgs,
  SystemChannel,
  SystemResult,
} from '@shared/system';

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

function invokeAnalysis<K extends AnalysisChannel>(
  channel: K,
  ...args: AnalysisArgs<K>
): Promise<IpcResponse<AnalysisResultOf<K>>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<
    IpcResponse<AnalysisResultOf<K>>
  >;
}

function invokeProcess<K extends ProcessChannel>(
  channel: K,
  ...args: ProcessArgs<K>
): Promise<IpcResponse<ProcessResultOf<K>>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<
    IpcResponse<ProcessResultOf<K>>
  >;
}

function invokeKnowledge<K extends KnowledgeChannel>(
  channel: K,
  ...args: KnowledgeArgs<K>
): Promise<IpcResponse<KnowledgeResult<K>>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<
    IpcResponse<KnowledgeResult<K>>
  >;
}

function invokeSystem<K extends SystemChannel>(
  channel: K,
  ...args: SystemArgs<K>
): Promise<IpcResponse<SystemResult<K>>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<
    IpcResponse<SystemResult<K>>
  >;
}

/** event 채널 구독 헬퍼. unsubscribe 함수 반환. */
function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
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
  rename: (id, name) => invokeProjects('projects:rename', id, name),
  saveAnalysis: (id, analysis) => invokeProjects('projects:saveAnalysis', id, analysis),
  saveEdit: (id, edit, note) => invokeProjects('projects:saveEdit', id, edit, note),
  delete: (id, confirm) => invokeProjects('projects:delete', id, confirm),
  getHistory: (id) => invokeProjects('projects:getHistory', id),
  restoreHistory: (id, filename) =>
    invokeProjects('projects:restoreHistory', id, filename),
  openFolder: (id) => invokeProjects('projects:openFolder', id),
  revealOutput: (id) => invokeProjects('projects:revealOutput', id),
};

const analysis: AnalysisApi = {
  start: (input) => invokeAnalysis('analysis:start', input),
  cancel: (input) => invokeAnalysis('analysis:cancel', input),
  onProgress: (cb) =>
    subscribe<AnalysisProgressEvent>(ANALYSIS_EVENT.progress, cb),
  onComplete: (cb) =>
    subscribe<AnalysisCompleteEvent>(ANALYSIS_EVENT.complete, cb),
  onError: (cb) => subscribe<AnalysisErrorEvent>(ANALYSIS_EVENT.error, cb),
};

const process: ProcessApi = {
  start: (input) => invokeProcess('process:start', input),
  cancel: (input) => invokeProcess('process:cancel', input),
  onProgress: (cb) =>
    subscribe<ProcessProgressEvent>(PROCESS_EVENT.progress, cb),
  onComplete: (cb) =>
    subscribe<ProcessCompleteEvent>(PROCESS_EVENT.complete, cb),
  onError: (cb) => subscribe<ProcessErrorEvent>(PROCESS_EVENT.error, cb),
};

const system: SystemApi = {
  listFonts: () => invokeSystem('system:listFonts'),
};

const knowledge: KnowledgeApi = {
  list: () => invokeKnowledge('knowledge:list'),
  read: (name) => invokeKnowledge('knowledge:read', name),
  upload: (name, content) => invokeKnowledge('knowledge:upload', name, content),
  rename: (oldName, newName) =>
    invokeKnowledge('knowledge:rename', oldName, newName),
  update: (name, content) => invokeKnowledge('knowledge:update', name, content),
  delete: (name) => invokeKnowledge('knowledge:delete', name),
  openFolder: () => invokeKnowledge('knowledge:openFolder'),
};

const api = {
  app: {
    ping: () => invoke('app:ping'),
  },
  settings,
  projects,
  analysis,
  process,
  knowledge,
  system,
  // Electron 32+에서 File.path 비표준 속성이 제거됨 (보안). 드롭/선택된
  // File 객체로부터 절대 경로를 얻는 공식 API.
  fs: {
    getPathForFile: (file: File): string => webUtils.getPathForFile(file),
  },
};


export type ContextBridgeApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
