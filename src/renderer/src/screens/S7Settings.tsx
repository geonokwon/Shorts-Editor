import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SettingsSnapshot } from '@shared/settings';

export default function S7Settings() {
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [editingKey, setEditingKey] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function refresh() {
    const res = await window.api.settings.getSnapshot();
    if (res.success && res.data) setSnapshot(res.data);
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleSaveKey() {
    if (!newKey.trim()) {
      setMessage('API 키가 비어 있습니다.');
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const validation = await window.api.settings.validateKey(newKey);
      if (!validation.success || !validation.data?.ok) {
        const reason = validation.success && validation.data ? validation.data.error : validation.error;
        setMessage(`검증 실패: ${reason ?? '알 수 없는 오류'}`);
        return;
      }
      const save = await window.api.settings.saveApiKey(newKey);
      if (!save.success) {
        setMessage(`저장 실패: ${save.error ?? '알 수 없는 오류'}`);
        return;
      }
      setEditingKey(false);
      setNewKey('');
      setMessage('키가 갱신되었습니다.');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleClearKey() {
    if (!confirm('API 키를 삭제하시겠습니까? 다음 실행 시 다시 입력해야 합니다.')) return;
    setBusy(true);
    try {
      const res = await window.api.settings.clearApiKey();
      if (!res.success) {
        setMessage(`삭제 실패: ${res.error ?? '알 수 없는 오류'}`);
        return;
      }
      setMessage('키를 삭제했습니다.');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handlePickDir() {
    const res = await window.api.settings.pickOutputDir();
    if (!res.success || !res.data || res.data.canceled) return;
    const save = await window.api.settings.setOutputDir(res.data.dir);
    if (!save.success) {
      setMessage(`출력 폴더 저장 실패: ${save.error ?? '알 수 없는 오류'}`);
      return;
    }
    await refresh();
  }

  if (!snapshot) {
    return (
      <main className="min-h-screen bg-zinc-900 text-zinc-100 flex items-center justify-center">
        <p className="text-sm text-zinc-400">설정 불러오는 중…</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-zinc-100 p-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">설정</h1>
          <Link to="/" className="text-sm text-emerald-400 hover:underline">
            ← 홈으로
          </Link>
        </header>

        <section className="rounded-lg border border-zinc-700 bg-zinc-800/50 p-6 space-y-4">
          <h2 className="text-lg font-semibold">API 키</h2>
          {!editingKey ? (
            <div className="space-y-3">
              <p className="font-mono text-sm">
                {snapshot.apiKey.hasKey ? snapshot.apiKey.maskedPreview : '(키가 설정되지 않음)'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingKey(true)}
                  className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-sm"
                >
                  {snapshot.apiKey.hasKey ? '키 변경' : '키 입력'}
                </button>
                {snapshot.apiKey.hasKey && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    disabled={busy}
                    className="px-3 py-1.5 rounded-md bg-red-700 hover:bg-red-600 disabled:bg-zinc-700 text-sm"
                  >
                    삭제
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="AIza..."
                disabled={busy}
                className="w-full rounded-md bg-zinc-900 border border-zinc-700 px-3 py-2 font-mono text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSaveKey}
                  disabled={busy}
                  className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-700 text-sm"
                >
                  {busy ? '검증 중…' : '검증 후 저장'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingKey(false);
                    setNewKey('');
                  }}
                  disabled={busy}
                  className="px-3 py-1.5 rounded-md bg-zinc-700 hover:bg-zinc-600 text-sm"
                >
                  취소
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-zinc-700 bg-zinc-800/50 p-6 space-y-4">
          <h2 className="text-lg font-semibold">출력 폴더</h2>
          <p className="font-mono text-sm break-all">
            {snapshot.outputDir ?? '(선택되지 않음)'}
          </p>
          <button
            type="button"
            onClick={handlePickDir}
            className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-sm"
          >
            폴더 변경
          </button>
        </section>

        {message && (
          <div className="rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm text-zinc-300">
            {message}
          </div>
        )}
      </div>
    </main>
  );
}
