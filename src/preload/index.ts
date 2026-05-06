import { contextBridge, ipcRenderer } from 'electron';
import type { ElectronApi, IpcResponse, PingResult } from '@shared/types';

const api: ElectronApi = {
  app: {
    ping: (): Promise<IpcResponse<PingResult>> =>
      ipcRenderer.invoke('app:ping'),
  },
};

contextBridge.exposeInMainWorld('api', api);
