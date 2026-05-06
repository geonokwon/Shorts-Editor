import { useState } from 'react';
import type { ElectronApi } from '@shared/types';

declare global {
  interface Window {
    api: ElectronApi;
  }
}

export default function App() {
  const [pingResult, setPingResult] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  async function handlePing(): Promise<void> {
    setIsLoading(true);
    try {
      const res = await window.api.app.ping();
      if (res.success && res.data) {
        const time = new Date(res.data.timestamp).toLocaleTimeString('ko-KR');
        setPingResult(`${res.data.message} ← from main (${time})`);
      } else {
        setPingResult(`에러: ${res.error ?? '알 수 없는 오류'}`);
      }
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-zinc-100 flex items-center justify-center p-8">
      <div className="max-w-xl w-full space-y-6">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold">Shorts Editor</h1>
          <p className="text-zinc-400">
            Electron + Vite + React 셋업 완료. M1 보일러플레이트.
          </p>
        </header>

        <section className="rounded-lg border border-zinc-700 bg-zinc-800/50 p-6 space-y-4">
          <h2 className="text-lg font-semibold">IPC 핑퐁 테스트</h2>
          <p className="text-sm text-zinc-400">
            렌더러에서 메인 프로세스의 <code className="text-emerald-400">app:ping</code> 채널 호출
          </p>
          <button
            type="button"
            onClick={handlePing}
            disabled={isLoading}
            className="px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-700 disabled:cursor-not-allowed transition-colors text-white font-medium"
          >
            {isLoading ? '...' : 'Ping'}
          </button>
          {pingResult && (
            <div className="rounded-md bg-zinc-900 px-4 py-3 font-mono text-sm break-all">
              {pingResult}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
