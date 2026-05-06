import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

type Phase = 'idle' | 'validating' | 'saving' | 'error';

export default function S0Onboarding() {
  const navigate = useNavigate();
  const [apiKey, setApiKey] = useState('');
  const [outputDir, setOutputDir] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const submitting = phase === 'validating' || phase === 'saving';

  async function handlePickDir() {
    const res = await window.api.settings.pickOutputDir();
    if (!res.success || !res.data || res.data.canceled) return;
    setOutputDir(res.data.dir);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!apiKey.trim()) {
      setPhase('error');
      setErrorMessage('API 키를 입력하세요.');
      return;
    }
    if (!outputDir) {
      setPhase('error');
      setErrorMessage('출력 폴더를 선택하세요.');
      return;
    }

    setPhase('validating');
    const validation = await window.api.settings.validateKey(apiKey);
    if (!validation.success || !validation.data || !validation.data.ok) {
      setPhase('error');
      setErrorMessage(
        validation.success && validation.data
          ? `API 키 검증 실패: ${validation.data.error ?? '알 수 없는 오류'}`
          : `API 키 검증 호출 실패: ${validation.error ?? '알 수 없는 오류'}`,
      );
      return;
    }

    setPhase('saving');
    const saveKey = await window.api.settings.saveApiKey(apiKey);
    if (!saveKey.success) {
      setPhase('error');
      setErrorMessage(`API 키 저장 실패: ${saveKey.error ?? '알 수 없는 오류'}`);
      return;
    }
    const saveDir = await window.api.settings.setOutputDir(outputDir);
    if (!saveDir.success) {
      setPhase('error');
      setErrorMessage(`출력 폴더 저장 실패: ${saveDir.error ?? '알 수 없는 오류'}`);
      return;
    }

    navigate('/', { replace: true });
  }

  // 개발 모드 진입: 검증 스킵 + 더미 키. 실제 분석은 동작 안 함.
  async function handleDevBypass() {
    setErrorMessage(null);
    if (!outputDir) {
      setPhase('error');
      setErrorMessage('개발 모드도 출력 폴더는 필요합니다.');
      return;
    }
    setPhase('saving');
    const saveKey = await window.api.settings.saveApiKey('DEV-MODE-NO-VALIDATION');
    if (!saveKey.success) {
      setPhase('error');
      setErrorMessage(`키 저장 실패: ${saveKey.error ?? '알 수 없음'}`);
      return;
    }
    const saveDir = await window.api.settings.setOutputDir(outputDir);
    if (!saveDir.success) {
      setPhase('error');
      setErrorMessage(`폴더 저장 실패: ${saveDir.error ?? '알 수 없음'}`);
      return;
    }
    navigate('/', { replace: true });
  }

  return (
    <main className="relative min-h-screen flex items-center justify-center p-8 overflow-hidden">
      {/* 배경: 좌상→우하로 흐르는 미세한 빛 + 점 패턴 */}
      <div className="absolute inset-0 canvas-grid opacity-60" aria-hidden />
      <div
        className="absolute -top-40 -left-40 w-[500px] h-[500px] rounded-full blur-3xl opacity-30"
        style={{ background: 'radial-gradient(circle, var(--color-accent-deep), transparent 60%)' }}
        aria-hidden
      />
      <div
        className="absolute -bottom-40 -right-40 w-[600px] h-[600px] rounded-full blur-3xl opacity-20"
        style={{ background: 'radial-gradient(circle, var(--color-cool-soft), transparent 60%)' }}
        aria-hidden
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-xl card-rise"
      >
        {/* Brand mark — 작게, 글자 위주 */}
        <div className="mb-8 flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-md flex items-center justify-center text-canvas font-black text-lg"
            style={{
              background:
                'linear-gradient(135deg, var(--color-accent-hot), var(--color-accent-deep))',
            }}
          >
            S
          </div>
          <div>
            <p className="text-xs text-ink-faint mono uppercase tracking-widest">
              Shorts Editor
            </p>
            <p className="text-xs text-ink-faint kr-tight">
              for solo creators
            </p>
          </div>
        </div>

        <div className="brass-edge warm-glow rounded-[var(--radius-card)] bg-canvas-soft p-8 space-y-7">
          <header className="space-y-3">
            <h1 className="display text-3xl text-ink">
              먼저, 두 가지만<br />
              <span className="text-accent">설정하면</span> 됩니다.
            </h1>
            <p className="text-sm text-ink-soft kr-body">
              Gemini API 키와 영상 저장 폴더가 필요해요.<br />
              키는 OS 키체인에 암호화되어 저장됩니다.
            </p>
          </header>

          {/* API 키 */}
          <section className="space-y-2">
            <div className="flex items-baseline justify-between">
              <label htmlFor="api-key" className="text-xs uppercase tracking-widest text-ink-faint mono">
                Gemini API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-accent hover:text-accent-hot mono"
              >
                키 발급 ↗
              </a>
            </div>
            <input
              id="api-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIza..."
              disabled={submitting}
              className="w-full rounded-md bg-canvas-sunk border border-line px-3 py-2.5 mono text-sm text-ink focus:border-accent focus:outline-none placeholder:text-ink-faint disabled:opacity-50"
            />
          </section>

          {/* 출력 폴더 */}
          <section className="space-y-2">
            <label htmlFor="output-dir" className="text-xs uppercase tracking-widest text-ink-faint mono block">
              Output Folder
            </label>
            <div className="flex gap-2">
              <input
                id="output-dir"
                type="text"
                readOnly
                value={outputDir}
                placeholder="(선택되지 않음)"
                className="flex-1 rounded-md bg-canvas-sunk border border-line px-3 py-2.5 mono text-sm text-ink-soft placeholder:text-ink-faint"
              />
              <button
                type="button"
                onClick={handlePickDir}
                disabled={submitting}
                className="px-4 py-2.5 rounded-md bg-canvas-raised border border-line hover:border-accent text-sm text-ink kr-tight disabled:opacity-50"
              >
                폴더 선택
              </button>
            </div>
          </section>

          {/* 에러 */}
          {errorMessage && (
            <div className="rounded-md bg-danger-soft/30 border border-danger/40 px-3 py-2.5 text-sm text-danger kr-body">
              {errorMessage}
            </div>
          )}

          {/* CTA */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full px-4 py-3 rounded-md text-canvas font-semibold text-sm tracking-wide kr-tight disabled:opacity-50 disabled:cursor-not-allowed hover:brightness-110 active:brightness-95"
            style={{
              background:
                phase === 'validating' || phase === 'saving'
                  ? 'var(--color-line)'
                  : 'linear-gradient(180deg, var(--color-accent-hot), var(--color-accent))',
            }}
          >
            {phase === 'validating' && '키 검증 중…'}
            {phase === 'saving' && '저장 중…'}
            {(phase === 'idle' || phase === 'error') && '검증 후 시작 →'}
          </button>

          {/* 개발 모드 진입 — dev 빌드에만 표시 */}
          {import.meta.env.DEV && (
            <div className="pt-4 border-t border-dashed border-line-soft">
              <button
                type="button"
                onClick={handleDevBypass}
                disabled={submitting}
                className="w-full px-3 py-2 rounded-md text-xs text-warn/80 hover:text-warn border border-warn/20 hover:border-warn/50 bg-warn/5 hover:bg-warn/10 mono uppercase tracking-widest disabled:opacity-50"
              >
                ⚙ Dev mode · skip key validation
              </button>
              <p className="mt-2 text-xs text-ink-faint kr-body text-center">
                UI 흐름 확인용. 실제 분석은 키 입력 후 정상 검증해야 동작합니다.
              </p>
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-ink-faint mono">
          v0.1.0 · electron · vite · gemini 2.5
        </p>
      </form>
    </main>
  );
}
