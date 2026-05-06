import { useEffect, useState } from 'react';
import {
  HashRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import type { ElectronApi, IpcResponse, PingResult } from '@shared/types';
import type { SettingsApi, SettingsSnapshot } from '@shared/settings';
import S0Onboarding from './screens/S0Onboarding';
import S7Settings from './screens/S7Settings';

declare global {
  interface Window {
    api: ElectronApi & { settings: SettingsApi };
  }
}

type BootstrapState =
  | { phase: 'loading' }
  | { phase: 'needs-onboarding' }
  | { phase: 'ready'; snapshot: SettingsSnapshot }
  | { phase: 'error'; message: string };

function useBootstrap(): BootstrapState {
  const [state, setState] = useState<BootstrapState>({ phase: 'loading' });
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await window.api.settings.getSnapshot();
      if (cancelled) return;
      if (!res.success || !res.data) {
        setState({ phase: 'error', message: res.error ?? '설정 로드 실패' });
        return;
      }
      if (!res.data.apiKey.hasKey) {
        setState({ phase: 'needs-onboarding' });
      } else {
        setState({ phase: 'ready', snapshot: res.data });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  return state;
}

function HomeShell() {
  const bootstrap = useBootstrap();
  const [pingResult, setPingResult] = useState<string>('');

  if (bootstrap.phase === 'loading') {
    return (
      <main className="min-h-screen bg-zinc-900 text-zinc-100 flex items-center justify-center">
        <p className="text-sm text-zinc-400">초기화 중…</p>
      </main>
    );
  }
  if (bootstrap.phase === 'error') {
    return (
      <main className="min-h-screen bg-zinc-900 text-zinc-100 flex items-center justify-center p-8">
        <div className="rounded-md bg-red-950/50 border border-red-800 px-4 py-3 text-sm text-red-200">
          {bootstrap.message}
        </div>
      </main>
    );
  }
  if (bootstrap.phase === 'needs-onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  async function handlePing(): Promise<void> {
    const res: IpcResponse<PingResult> = await window.api.app.ping();
    if (res.success && res.data) {
      const time = new Date(res.data.timestamp).toLocaleTimeString('ko-KR');
      setPingResult(`${res.data.message} ← from main (${time})`);
    } else {
      setPingResult(`에러: ${res.error ?? '알 수 없는 오류'}`);
    }
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-zinc-100 p-8">
      <div className="mx-auto max-w-xl space-y-6">
        <header className="flex items-center justify-between">
          <h1 className="text-3xl font-bold">Shorts Editor</h1>
          <Link to="/settings" className="text-sm text-emerald-400 hover:underline">
            설정
          </Link>
        </header>

        <section className="rounded-lg border border-zinc-700 bg-zinc-800/50 p-6 space-y-3">
          <h2 className="text-lg font-semibold">현재 설정</h2>
          <p className="text-sm text-zinc-300">
            API 키:{' '}
            <span className="font-mono">{bootstrap.snapshot.apiKey.maskedPreview}</span>
          </p>
          <p className="text-sm text-zinc-300 break-all">
            출력 폴더:{' '}
            <span className="font-mono">
              {bootstrap.snapshot.outputDir ?? '(설정 안 됨)'}
            </span>
          </p>
        </section>

        <section className="rounded-lg border border-zinc-700 bg-zinc-800/50 p-6 space-y-3">
          <h2 className="text-lg font-semibold">IPC 핑퐁 (M1 잔존)</h2>
          <button
            type="button"
            onClick={handlePing}
            className="px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 transition-colors text-white text-sm"
          >
            Ping
          </button>
          {pingResult && (
            <div className="rounded-md bg-zinc-900 px-3 py-2 font-mono text-xs break-all">
              {pingResult}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/onboarding" element={<S0Onboarding />} />
        <Route path="/settings" element={<S7Settings />} />
        <Route path="/" element={<HomeShell />} />
      </Routes>
    </HashRouter>
  );
}
