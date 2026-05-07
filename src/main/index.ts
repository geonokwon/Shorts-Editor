import { app, BrowserWindow, ipcMain, shell, protocol } from 'electron';
import { join, extname } from 'node:path';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { IpcResponse, PingResult } from '@shared/types';
import { registerSettingsHandlers } from './ipc/settings';
import { registerProjectsHandlers } from './ipc/projects';
import { registerAnalysisHandlers } from './ipc/analysis';
import { registerKnowledgeHandlers } from './ipc/knowledge';
import { registerProcessHandlers } from './ipc/process';
import { registerSystemHandlers } from './ipc/system';

const isDev = !app.isPackaged;

// dev 서버(http://localhost) origin에서 <video src="file://..."> 로딩이
// Chromium 정책으로 차단되어, webSecurity:false로도 풀리지 않음.
// 커스텀 스킴 app-media://로 디스크 파일을 직접 서빙.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

const VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.avi': 'video/x-msvideo',
};

function guessMime(filePath: string): string {
  return VIDEO_MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function parseRange(
  header: string | null,
  size: number,
): { start: number; end: number } | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  const startStr = m[1];
  const endStr = m[2];
  let start: number;
  let end: number;
  if (startStr === '' && endStr !== '') {
    // suffix: "bytes=-500" → 마지막 500바이트
    const suffix = Number.parseInt(endStr, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else if (startStr !== '' && endStr === '') {
    start = Number.parseInt(startStr, 10);
    end = size - 1;
  } else if (startStr !== '' && endStr !== '') {
    start = Number.parseInt(startStr, 10);
    end = Math.min(size - 1, Number.parseInt(endStr, 10));
  } else {
    return null;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || start >= size) {
    return null;
  }
  return { start, end };
}

function registerMediaProtocol(): void {
  protocol.handle('app-media', async (req) => {
    try {
      const url = new URL(req.url);
      let filePath = decodeURI(url.pathname);
      // Windows: "/C:/foo" → "C:/foo"
      if (process.platform === 'win32' && /^\/[A-Za-z]:/.test(filePath)) {
        filePath = filePath.slice(1);
      }

      const fileStat = await stat(filePath);
      const size = fileStat.size;
      const mime = guessMime(filePath);

      const range = parseRange(req.headers.get('range'), size);

      if (range) {
        const { start, end } = range;
        const chunkSize = end - start + 1;
        const stream = createReadStream(filePath, { start, end });
        // Node Readable → Web ReadableStream (Node 17+, Electron 33은 Node 20)
        const body = Readable.toWeb(stream) as ReadableStream;
        return new Response(body, {
          status: 206,
          headers: {
            'Content-Type': mime,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store',
          },
        });
      }

      const stream = createReadStream(filePath);
      const body = Readable.toWeb(stream) as ReadableStream;
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(size),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        },
      });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        return new Response('Not found', { status: 404 });
      }
      console.error('app-media protocol error:', err);
      return new Response('Internal error', { status: 500 });
    }
  });
}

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
    registerMediaProtocol();
    registerIpcHandlers();
    // settings 핸들러는 safeStorage 사용 → whenReady 이후 등록 (G-007)
    registerSettingsHandlers();
    // knowledge: 사용자가 UI로 직접 .md/.json 업로드. 시드/기본값 없이 빈 상태로 시작.
    registerKnowledgeHandlers();
    // analysis 파이프라인은 settings/projects/knowledge 모두 의존 → 마지막에 등록
    registerAnalysisHandlers();
    // process(ffmpeg) 파이프라인은 projects/edit.json에 의존
    registerProcessHandlers();
    // system: OS 폰트 목록 등 정적 정보 (의존성 없음)
    registerSystemHandlers();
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
