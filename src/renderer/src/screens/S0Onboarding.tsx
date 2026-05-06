import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function S0Onboarding() {
  const navigate = useNavigate();
  const [apiKey, setApiKey] = useState('');
  const [outputDir, setOutputDir] = useState('');
  const [phase, setPhase] = useState<'idle' | 'validating' | 'saving' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  const submitting = phase === 'validating' || phase === 'saving';

  return (
    <main className="min-h-screen bg-zinc-900 text-zinc-100 flex items-center justify-center p-8">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl space-y-6 rounded-lg border border-zinc-700 bg-zinc-800/50 p-8"
      >
        <header className="space-y-2">
          <h1 className="text-2xl font-bold">Shorts Editor 시작하기</h1>
          <p className="text-sm text-zinc-400">
            처음 사용하려면 Gemini API 키와 출력 폴더가 필요합니다. 키는 OS 키체인에 암호화 저장됩니다.
          </p>
        </header>

        <section className="space-y-2">
          <label htmlFor="api-key" className="block text-sm font-medium">
            Gemini API 키
          </label>
          <input
            id="api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="AIza..."
            disabled={submitting}
            className="w-full rounded-md bg-zinc-900 border border-zinc-700 px-3 py-2 font-mono text-sm focus:outline-none focus:border-emerald-500"
          />
          <p className="text-xs text-zinc-500">
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-400 hover:underline"
            >
              aistudio.google.com/apikey
            </a>
            에서 발급
          </p>
        </section>

        <section className="space-y-2">
          <label htmlFor="output-dir" className="block text-sm font-medium">
            출력 폴더
          </label>
          <div className="flex gap-2">
            <input
              id="output-dir"
              type="text"
              readOnly
              value={outputDir}
              placeholder="(선택되지 않음)"
              className="flex-1 rounded-md bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={handlePickDir}
              disabled={submitting}
              className="px-4 py-2 rounded-md bg-zinc-700 hover:bg-zinc-600 transition-colors text-sm"
            >
              찾아보기
            </button>
          </div>
        </section>

        {errorMessage && (
          <div className="rounded-md bg-red-950/50 border border-red-800 px-3 py-2 text-sm text-red-200">
            {errorMessage}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-700 disabled:cursor-not-allowed transition-colors font-medium"
        >
          {phase === 'validating' && '키 검증 중…'}
          {phase === 'saving' && '저장 중…'}
          {(phase === 'idle' || phase === 'error') && '검증 후 시작'}
        </button>
      </form>
    </main>
  );
}
