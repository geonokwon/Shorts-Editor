import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SettingsSnapshot } from '@shared/settings';
import SubtitleFontPicker from '../components/SubtitleFontPicker';

export default function S7Settings() {
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [editingKey, setEditingKey] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  async function refresh() {
    const res = await window.api.settings.getSnapshot();
    if (res.success && res.data) setSnapshot(res.data);
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleSaveKey() {
    if (!newKey.trim()) {
      setMessage({ kind: 'error', text: 'API 키가 비어 있습니다.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const validation = await window.api.settings.validateKey(newKey);
      if (!validation.success || !validation.data?.ok) {
        const reason = validation.success && validation.data ? validation.data.error : validation.error;
        setMessage({ kind: 'error', text: `검증 실패: ${reason ?? '알 수 없는 오류'}` });
        return;
      }
      const save = await window.api.settings.saveApiKey(newKey);
      if (!save.success) {
        setMessage({ kind: 'error', text: `저장 실패: ${save.error ?? '알 수 없는 오류'}` });
        return;
      }
      setEditingKey(false);
      setNewKey('');
      setMessage({ kind: 'info', text: '키가 갱신되었습니다.' });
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
        setMessage({ kind: 'error', text: `삭제 실패: ${res.error ?? '알 수 없는 오류'}` });
        return;
      }
      setMessage({ kind: 'info', text: '키를 삭제했습니다.' });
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
      setMessage({ kind: 'error', text: `출력 폴더 저장 실패: ${save.error ?? '알 수 없는 오류'}` });
      return;
    }
    await refresh();
  }

  if (!snapshot) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-sm text-ink-faint kr-tight">설정 불러오는 중…</p>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen p-10 overflow-hidden">
      <div className="absolute inset-0 canvas-grid opacity-40" aria-hidden />
      <div
        className="absolute -top-40 right-0 w-[500px] h-[500px] rounded-full blur-3xl opacity-15 pointer-events-none"
        style={{ background: 'radial-gradient(circle, var(--color-accent-deep), transparent 60%)' }}
        aria-hidden
      />

      <div className="relative z-10 mx-auto max-w-2xl space-y-8">
        <header className="flex items-end justify-between border-b border-line-soft pb-5">
          <div>
            <p className="text-xs uppercase tracking-widest text-ink-faint mono mb-0.5">
              S7 / SETTINGS
            </p>
            <h1 className="display text-2xl text-ink leading-none">설정</h1>
          </div>
          <Link
            to="/"
            className="flex items-center gap-2 px-4 py-2 rounded-md bg-canvas-raised border border-line hover:border-accent hover:text-accent text-sm text-ink kr-tight"
          >
            <span className="text-base leading-none">←</span>
            <span>뒤로</span>
          </Link>
        </header>

        {/* API 키 */}
        <section className="brass-edge warm-glow rounded-[var(--radius-card)] bg-canvas-soft p-6 space-y-4 card-rise">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs uppercase tracking-widest text-ink-faint mono">
              Gemini API Key
            </h2>
            <span
              className={`text-xs mono ${snapshot.apiKey.hasKey ? 'text-success' : 'text-warn'}`}
            >
              {snapshot.apiKey.hasKey ? '● 활성' : '○ 미설정'}
            </span>
          </div>

          {!editingKey ? (
            <>
              <div className="rounded-md bg-canvas-sunk border border-line-soft px-3 py-2.5 mono text-sm">
                {snapshot.apiKey.hasKey ? (
                  <span className="text-ink">{snapshot.apiKey.maskedPreview}</span>
                ) : (
                  <span className="text-ink-faint">키가 설정되지 않음</span>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingKey(true)}
                  className="px-4 py-2 rounded-md bg-canvas-raised border border-line hover:border-accent text-sm text-ink kr-tight"
                >
                  {snapshot.apiKey.hasKey ? '키 변경' : '키 입력'}
                </button>
                {snapshot.apiKey.hasKey && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    disabled={busy}
                    className="px-4 py-2 rounded-md border border-danger/30 hover:border-danger text-sm text-danger kr-tight disabled:opacity-50"
                  >
                    삭제
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="AIza..."
                disabled={busy}
                autoFocus
                className="w-full rounded-md bg-canvas-sunk border border-line px-3 py-2.5 mono text-sm focus:border-accent focus:outline-none disabled:opacity-50"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSaveKey}
                  disabled={busy}
                  className="px-4 py-2 rounded-md text-canvas font-semibold text-sm kr-tight disabled:opacity-50"
                  style={{
                    background: busy
                      ? 'var(--color-line)'
                      : 'linear-gradient(180deg, var(--color-accent-hot), var(--color-accent))',
                  }}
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
                  className="px-4 py-2 rounded-md border border-line hover:border-line-hot text-sm text-ink-soft kr-tight disabled:opacity-50"
                >
                  취소
                </button>
              </div>
            </>
          )}
        </section>

        {/* 출력 폴더 */}
        <section className="brass-edge rounded-[var(--radius-card)] bg-canvas-soft p-6 space-y-4 card-rise delay-1">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs uppercase tracking-widest text-ink-faint mono">
              Output Folder
            </h2>
          </div>
          <div className="rounded-md bg-canvas-sunk border border-line-soft px-3 py-2.5 mono text-sm break-all">
            {snapshot.outputDir ? (
              <span className="text-ink-soft">{snapshot.outputDir}</span>
            ) : (
              <span className="text-ink-faint">선택되지 않음</span>
            )}
          </div>
          <button
            type="button"
            onClick={handlePickDir}
            className="px-4 py-2 rounded-md bg-canvas-raised border border-line hover:border-accent text-sm text-ink kr-tight"
          >
            폴더 변경
          </button>
        </section>

        {/* 기본 자막 폰트 */}
        <SubtitleFontPicker />

        {message && (
          <div
            className={`rounded-md px-3 py-2.5 text-sm kr-body card-rise border ${
              message.kind === 'error'
                ? 'bg-danger-soft/30 border-danger/40 text-danger'
                : 'bg-canvas-soft border-accent/30 text-accent'
            }`}
          >
            {message.text}
          </div>
        )}
      </div>
    </main>
  );
}
