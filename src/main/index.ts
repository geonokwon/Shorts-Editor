import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import type { IpcResponse, PingResult } from '@shared/types';
import { registerSettingsHandlers } from './ipc/settings';
import { registerProjectsHandlers } from './ipc/projects';
import { registerAnalysisHandlers } from './ipc/analysis';

const isDev = !app.isPackaged;

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#18181b',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // electron-vite 권장: preload가 ESM/CJS 혼합 모듈 import 시 sandbox false 필요.
      // 보안은 contextIsolation/nodeIntegration으로 유지.
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.on('ready-to-show', () => {
    win.show();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (isDev && rendererUrl) {
    void win.loadURL(rendererUrl);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:ping', (): IpcResponse<PingResult> => {
    try {
      return {
        success: true,
        data: { message: 'pong', timestamp: Date.now() },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '알 수 없는 오류',
      };
    }
  });

  registerProjectsHandlers();
}

app
  .whenReady()
  .then(() => {
    registerIpcHandlers();
    // settings 핸들러는 safeStorage 사용 → whenReady 이후 등록 (G-007)
    registerSettingsHandlers();
    // analysis 파이프라인은 settings/projects 둘 다 의존 → 마지막에 등록
    registerAnalysisHandlers();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  })
  .catch((err: unknown) => {
    console.error('앱 초기화 실패:', err);
    app.quit();
  });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
