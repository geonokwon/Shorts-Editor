import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import type { IpcResponse, PingResult } from '@shared/types';
import { registerSettingsHandlers } from './ipc/settings';
import { registerProjectsHandlers } from './ipc/projects';
import { registerAnalysisHandlers } from './ipc/analysis';
import { registerKnowledgeHandlers } from './ipc/knowledge';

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
      // 개인용 데스크탑 앱: 디스크의 임의 mp4 파일을 file://로 직접 로드해야 함.
      // 렌더러는 외부 URL을 fetch하지 않으므로 위험 거의 없음.
      webSecurity: false,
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
  .then(async () => {
    registerIpcHandlers();
    // settings 핸들러는 safeStorage 사용 → whenReady 이후 등록 (G-007)
    registerSettingsHandlers();
    // knowledge: 사용자가 UI로 직접 .md/.json 업로드. 시드/기본값 없이 빈 상태로 시작.
    registerKnowledgeHandlers();
    // analysis 파이프라인은 settings/projects/knowledge 모두 의존 → 마지막에 등록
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
