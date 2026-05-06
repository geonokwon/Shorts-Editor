import { contextBridge, ipcRenderer } from 'electron';
import type { IpcResponse } from '@shared/types';
import type { IpcChannel, IpcArgs, IpcResult, SettingsApi } from '@shared/settings';

function invoke<K extends IpcChannel>(
  channel: K,
  ...args: IpcArgs<K>
): Promise<IpcResponse<IpcResult<K>>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<IpcResponse<IpcResult<K>>>;
}

const settings: SettingsApi = {
  getSnapshot: () => invoke('settings:get-snapshot'),
  saveApiKey: (key) => invoke('settings:save-api-key', key),
  clearApiKey: () => invoke('settings:clear-api-key'),
  validateKey: (key) => invoke('settings:validate-key', key),
  setOutputDir: (dir) => invoke('settings:set-output-dir', dir),
  pickOutputDir: () => invoke('settings:pick-output-dir'),
};

const api = {
  app: {
    ping: () => invoke('app:ping'),
  },
  settings,
};

export type ContextBridgeApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
