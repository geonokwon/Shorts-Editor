import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Project } from '@shared/types';
import AppShell from '../components/AppShell';
import ToastStack, { useToast } from '../components/Toast';

type ResultState =
  | { phase: 'loading' }
  | { phase: 'ready'; project: Project; outputPath: string }
  | { phase: 'no-output'; project: Project }
  | { phase: 'error'; message: string };

export default function S5Result() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [state, setState] = useState<ResultState>({ phase: 'loading' });
  const { toasts, push, dismiss } = useToast();

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      const res = await window.api.projects.get(id);
      if (cancelled) return;
      if (!res.success || !res.data) {
        setState({
          phase: 'error',
          message: res.error ?? '프로젝트를 불러올 수 없습니다.',
        });
        return;
      }
      const project = res.data.project;
      if (!project.outputPath) {
        setState({ phase: 'no-output', project });
        return;
      }
      setState({ phase: 'ready', project, outputPath: project.outputPath });
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleOpenFolder = useCallback(async (): Promise<void> => {
    if (!id) return;
    // 출력 영상이 저장된 폴더를 Finder/Explorer에서 열고 그 파일을 highlight.
    // (옛 openFolder는 프로젝트 메타 폴더 = analysis.raw.txt 등 있는 곳을 열어서 혼동 유발)
    const res = await window.api.projects.revealOutput(id);
    if (!res.success) {
      push('error', res.error ?? '폴더를 열 수 없습니다.');
    }
  }, [id, push]);

  const handleBackToEditor = useCallback((): void => {
    if (!id) return;
    navigate(`/projects/${id}/edit`);
  }, [id, navigate]);

  const handleHome = useCallback((): void => {
    navigate('/');
  }, [navigate]);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl">
        {state.phase === 'loading' && (
          <div className="flex items-center justify-center py-24">
            <p className="text-sm text-ink-soft">불러오는 중…</p>
          </div>
        )}

        {state.phase === 'error' && (
          <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-8 space-y-4">
            <h1 className="text-xl font-bold tracking-tight text-red-100">
              결과를 불러올 수 없습니다
            </h1>
            <p className="kr-body text-sm text-red-200">{state.message}</p>
            <div className="pt-2">
              <button
                type="button"
                onClick={handleHome}
                className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:border-line hover:text-ink transition-colors"
              >
                메인으로
              </button>
            </div>
          </div>
        )}

        {state.phase === 'no-output' && (
          <div className="rounded-xl border border-line bg-canvas-soft p-8 space-y-4 text-center">
            <div
              className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-canvas-raised text-ink-soft text-xl"
              aria-hidden
            >
              ⏳
            </div>
            <h1 className="text-lg font-bold tracking-tight">처리된 영상이 없습니다</h1>
            <p className="kr-body mx-auto max-w-md text-sm text-ink-soft">
              "{state.project.name}" 프로젝트에 출력 파일이 없습니다. 편집기로 돌아가
              처리를 시작해주세요.
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleBackToEditor}
                className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-canvas hover:bg-accent-hot transition-colors"
              >
                편집기로 돌아가기
              </button>
              <button
                type="button"
                onClick={handleHome}
                className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:border-line hover:text-ink transition-colors"
              >
                메인으로
              </button>
            </div>
          </div>
        )}

        {state.phase === 'ready' && (
          <ReadyView
            project={state.project}
            outputPath={state.outputPath}
            onOpenFolder={() => void handleOpenFolder()}
            onBackToEditor={handleBackToEditor}
            onHome={handleHome}
          />
        )}
      </div>
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </AppShell>
  );
}

interface ReadyViewProps {
  project: Project;
  outputPath: string;
  onOpenFolder: () => void;
  onBackToEditor: () => void;
  onHome: () => void;
}

function ReadyView({
  project,
  outputPath,
  onOpenFolder,
  onBackToEditor,
  onHome,
}: ReadyViewProps) {
  return (
    <div className="space-y-8">
      <header className="text-center space-y-3">
        <div
          className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-700/40 text-emerald-200 text-3xl"
          aria-hidden
        >
          ✓
        </div>
        <p className="text-xs uppercase tracking-widest text-ink-faint font-mono">
          처리 완료
        </p>
        <h1 className="text-2xl font-bold tracking-tight truncate">{project.name}</h1>
        <p className="kr-body text-sm text-ink-soft">
          숏츠 영상이 준비되었습니다. 출력 폴더에서 확인할 수 있습니다.
        </p>
      </header>

      <section className="rounded-xl border border-line-soft bg-canvas-soft p-5 space-y-2">
        <p className="text-xs uppercase tracking-widest text-ink-faint font-mono">
          출력 파일
        </p>
        <p
          className="font-mono text-xs text-ink break-all leading-relaxed"
          title={outputPath}
        >
          {outputPath}
        </p>
        <p className="text-xs text-ink-faint pt-1">
          처리 시각: {formatTimestamp(project.updatedAt)}
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onOpenFolder}
          className="rounded-md bg-accent px-4 py-3 text-sm font-semibold text-canvas hover:bg-accent-hot transition-colors"
        >
          출력 폴더 열기
        </button>
        <button
          type="button"
          onClick={onBackToEditor}
          className="rounded-md border border-line-soft px-4 py-3 text-sm text-ink hover:border-line transition-colors"
        >
          편집기로 돌아가기
        </button>
      </div>

      <div className="flex justify-center pt-2">
        <button
          type="button"
          onClick={onHome}
          className="text-sm text-ink-faint hover:text-ink transition-colors"
        >
          메인으로
        </button>
      </div>
    </div>
  );
}

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
  } catch {
    return iso;
  }
}
