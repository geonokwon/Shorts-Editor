import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Project } from '@shared/types';
import AppShell from '../components/AppShell';
import StatusBadge from '../components/StatusBadge';
import { humanizeRelative, formatDuration } from '../lib/time';
import { routeForStatus } from '../lib/status';

type LoadState =
  | { phase: 'loading' }
  | { phase: 'ready'; projects: Project[] }
  | { phase: 'error'; message: string };

export default function S6Projects() {
  const [state, setState] = useState<LoadState>({ phase: 'loading' });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    const res = await window.api.projects.list();
    if (!res.success || !res.data) {
      setState({ phase: 'error', message: res.error ?? '프로젝트 목록을 불러올 수 없습니다.' });
      return;
    }
    setState({ phase: 'ready', projects: res.data });
  }, []);

  useEffect(() => {
    void refresh();
    const onFocus = (): void => {
      void refresh();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const sorted = useMemo(() => {
    if (state.phase !== 'ready') return [];
    return [...state.projects].sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    );
  }, [state]);

  const handleDelete = useCallback(
    async (project: Project) => {
      const ok = window.confirm(
        `"${project.name}" 프로젝트를 삭제하시겠습니까? 분석 결과와 편집본이 모두 삭제됩니다.`,
      );
      if (!ok) return;
      setBusyId(project.id);
      const res = await window.api.projects.delete(project.id, true);
      setBusyId(null);
      if (!res.success) {
        setToast(`삭제 실패: ${res.error ?? '알 수 없는 오류'}`);
        return;
      }
      setToast(`"${project.name}" 프로젝트를 삭제했습니다.`);
      await refresh();
    },
    [refresh],
  );

  const handleOpen = useCallback(
    (project: Project) => {
      navigate(routeForStatus(project.id, project.status));
    },
    [navigate],
  );

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl">
        <header className="flex items-end justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">프로젝트</h1>
            <p className="kr-body mt-1 text-sm text-ink-soft">
              지금까지 만든 숏츠 프로젝트를 한눈에 확인할 수 있습니다.
            </p>
          </div>
          <Link
            to="/main"
            className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-canvas hover:bg-accent-hot transition-colors"
          >
            <span aria-hidden>＋</span> 새 영상
          </Link>
        </header>

        {state.phase === 'loading' && <ListSkeleton />}

        {state.phase === 'error' && (
          <div className="rounded-lg border border-red-800 bg-red-950/50 px-4 py-3 text-sm text-red-200">
            {state.message}
            <button
              type="button"
              onClick={() => void refresh()}
              className="ml-3 underline hover:text-red-100"
            >
              다시 시도하기
            </button>
          </div>
        )}

        {state.phase === 'ready' && sorted.length === 0 && <EmptyState />}

        {state.phase === 'ready' && sorted.length > 0 && (
          <ul className="space-y-2">
            {sorted.map((p) => (
              <ProjectRow
                key={p.id}
                project={p}
                busy={busyId === p.id}
                onOpen={handleOpen}
                onDelete={handleDelete}
              />
            ))}
          </ul>
        )}

        {toast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-md border border-line bg-canvas-raised px-4 py-2 text-sm text-ink shadow-lg">
            {toast}
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-3 text-ink-faint hover:text-ink"
              aria-label="알림 닫기"
            >
              ×
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}

interface ProjectRowProps {
  project: Project;
  busy: boolean;
  onOpen: (p: Project) => void;
  onDelete: (p: Project) => void;
}

function ProjectRow({ project, busy, onOpen, onDelete }: ProjectRowProps) {
  return (
    <li>
      <div className="group flex items-center gap-4 rounded-lg border border-line-soft bg-canvas-soft px-4 py-3 hover:border-line hover:bg-canvas-raised transition-colors">
        <button
          type="button"
          onClick={() => onOpen(project)}
          className="flex flex-1 items-center gap-4 min-w-0 text-left focus:outline-none"
        >
          <Thumbnail name={project.name} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="truncate font-semibold text-ink">{project.name}</h3>
              <StatusBadge status={project.status} />
            </div>
            <div className="flex items-center gap-3 text-xs text-ink-faint font-mono">
              <span>{formatDuration(project.sourceDuration)}</span>
              <span aria-hidden>·</span>
              <span>{humanizeRelative(project.updatedAt)}</span>
              <span aria-hidden>·</span>
              <span className="truncate">
                {project.options.targetDuration}초 / {toneLabel(project.options.tone)}
              </span>
            </div>
          </div>
          <span className="text-ink-faint group-hover:text-accent transition-colors" aria-hidden>
            →
          </span>
        </button>
        <button
          type="button"
          onClick={() => onDelete(project)}
          disabled={busy}
          className="rounded-md border border-transparent px-2.5 py-1.5 text-xs text-ink-faint hover:border-red-700 hover:text-red-300 disabled:opacity-40 transition-colors"
          aria-label={`${project.name} 삭제`}
        >
          {busy ? '삭제 중…' : '삭제'}
        </button>
      </div>
    </li>
  );
}

function Thumbnail({ name }: { name: string }) {
  // 첫 글자 기반 시각 식별자. 추후 ffmpeg 썸네일로 교체 가능.
  const initial = name.replace(/[^\p{L}\p{N}]/gu, '').charAt(0) || '?';
  return (
    <div
      className="flex h-12 w-20 flex-none items-center justify-center rounded-md bg-gradient-to-br from-canvas-raised to-canvas-soft border border-line-soft text-lg font-bold text-ink-soft"
      aria-hidden
    >
      {initial.toUpperCase()}
    </div>
  );
}

function ListSkeleton() {
  return (
    <ul className="space-y-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <li
          key={i}
          className="h-[72px] rounded-lg border border-line-soft bg-canvas-soft animate-pulse"
        />
      ))}
    </ul>
  );
}

function EmptyState() {
  return (
    <div className="rounded-xl border border-dashed border-line bg-canvas-soft canvas-grid p-12 text-center">
      <div
        className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-accent/10 text-accent text-2xl"
        aria-hidden
      >
        ▷
      </div>
      <h2 className="text-lg font-bold tracking-tight">아직 프로젝트가 없어요</h2>
      <p className="kr-body mx-auto mt-2 max-w-md text-sm text-ink-soft">
        영상 한 편을 끌어다 놓으면 AI가 분석해서 숏츠 후보를 골라드립니다. 결과는 직접
        검토하고 수정한 뒤에 처리할 수 있어요.
      </p>
      <Link
        to="/main"
        className="mt-6 inline-flex items-center gap-2 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-hot transition-colors"
      >
        첫 영상 시작하기
      </Link>
    </div>
  );
}

function toneLabel(tone: string): string {
  switch (tone) {
    case 'funny':
      return '재미';
    case 'serious':
      return '진중';
    case 'emotional':
      return '감동';
    case 'informative':
      return '정보';
    default:
      return tone;
  }
}
