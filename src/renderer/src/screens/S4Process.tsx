import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Project } from '@shared/types';
import AppShell from '../components/AppShell';
import ToastStack, { useToast } from '../components/Toast';
import {
  PROCESS_STAGE_LABEL,
  PROCESS_STAGE_ORDER,
  getProcessApi,
  processStageIndex,
  type ProcessCompleteEvent,
  type ProcessErrorEvent,
  type ProcessProgressEvent,
  type ProcessStage,
} from '../lib/process-ipc';
import { usePreferencesStore } from '../store/preferences';

type ProcessState =
  | { phase: 'loading' }
  | {
      phase: 'progress';
      project: Project;
      stage: ProcessStage;
      percent: number;
      message: string;
    }
  | {
      phase: 'done';
      project: Project;
      outputPath: string;
      durationMs: number;
    }
  | {
      phase: 'error';
      project: Project;
      stage: ProcessStage;
      message: string;
    }
  | { phase: 'cancelling'; project: Project }
  | { phase: 'unavailable'; project: Project };

export default function S4Process() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [state, setState] = useState<ProcessState>({ phase: 'loading' });
  const [elapsedSec, setElapsedSec] = useState(0);
  const startedAtRef = useRef<number>(Date.now());
  const { toasts, push, dismiss } = useToast();

  // 프로젝트 로드 + 처리 이벤트 구독 + start 호출
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const unsubscribers: Array<() => void> = [];

    (async () => {
      const res = await window.api.projects.get(id);
      if (cancelled) return;
      if (!res.success || !res.data) {
        setState({
          phase: 'error',
          project: {} as Project,
          stage: 'preparing',
          message: res.error ?? '프로젝트를 불러올 수 없습니다.',
        });
        return;
      }
      const project = res.data.project;
      const proc = getProcessApi();
      if (!proc) {
        setState({ phase: 'unavailable', project });
        return;
      }

      setState({
        phase: 'progress',
        project,
        stage: 'preparing',
        percent: 0,
        message: '처리를 준비하는 중입니다…',
      });
      startedAtRef.current = Date.now();

      const offProgress = proc.onProgress((p: ProcessProgressEvent) => {
        if (p.projectId !== id) return;
        setState((prev) => {
          if (prev.phase === 'cancelling' || prev.phase === 'error') return prev;
          if (prev.phase !== 'progress') return prev;
          return {
            phase: 'progress',
            project: prev.project,
            stage: p.stage,
            percent: Math.max(0, Math.min(100, p.percent)),
            message: p.message ?? PROCESS_STAGE_LABEL[p.stage],
          };
        });
      });

      const offComplete = proc.onComplete((p: ProcessCompleteEvent) => {
        if (p.projectId !== id) return;
        setState((prev) => {
          const proj = prev.phase === 'progress' || prev.phase === 'cancelling'
            ? prev.project
            : project;
          return {
            phase: 'done',
            project: proj,
            outputPath: p.outputPath,
            durationMs: p.durationMs,
          };
        });
      });

      const offError = proc.onError((p: ProcessErrorEvent) => {
        if (p.projectId !== id) return;
        setState((prev) => {
          const proj = prev.phase === 'progress' || prev.phase === 'cancelling'
            ? prev.project
            : project;
          return {
            phase: 'error',
            project: proj,
            stage: p.stage,
            message: p.message,
          };
        });
      });

      unsubscribers.push(offProgress, offComplete, offError);

      // start 호출. 사용자가 S7에서 지정한 기본 자막 폰트(있다면)도 함께 전달.
      const prefs = usePreferencesStore.getState();
      const startRes = await proc.start({
        projectId: id,
        fontFamily: prefs.defaultSubtitleFontFamily,
        fontFile: prefs.defaultSubtitleFontFile,
      });
      if (cancelled) return;
      if (!startRes.success) {
        setState({
          phase: 'error',
          project,
          stage: 'preparing',
          message: startRes.error ?? '처리를 시작할 수 없습니다.',
        });
      }
    })();

    return () => {
      cancelled = true;
      for (const off of unsubscribers) off();
    };
  }, [id]);

  // 완료 시 1초 후 결과 화면으로 이동
  useEffect(() => {
    if (state.phase !== 'done') return;
    const t = window.setTimeout(() => {
      navigate(`/projects/${id}/result`, { replace: true });
    }, 1000);
    return () => window.clearTimeout(t);
  }, [state.phase, id, navigate]);

  // 경과 시간 타이머
  useEffect(() => {
    if (state.phase !== 'progress') return;
    const t = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(t);
  }, [state.phase]);

  const handleCancel = useCallback(async (): Promise<void> => {
    if (!id) return;
    const proc = getProcessApi();
    if (!proc) {
      navigate(`/projects/${id}/edit`);
      return;
    }
    setState((prev) =>
      prev.phase === 'progress'
        ? { phase: 'cancelling', project: prev.project }
        : prev,
    );
    const res = await proc.cancel({ projectId: id });
    if (res.success) {
      push('info', '처리를 취소했습니다.');
    } else {
      push('error', res.error ?? '처리를 취소할 수 없습니다.');
    }
    navigate(`/projects/${id}/edit`);
  }, [id, navigate, push]);

  const handleBackToEditor = useCallback((): void => {
    if (!id) return;
    navigate(`/projects/${id}/edit`);
  }, [id, navigate]);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl">
        {state.phase === 'loading' && (
          <div className="flex items-center justify-center py-24">
            <p className="text-sm text-ink-soft">불러오는 중…</p>
          </div>
        )}

        {state.phase === 'unavailable' && (
          <UnavailableNotice
            projectName={state.project.name ?? '프로젝트'}
            onBack={handleBackToEditor}
          />
        )}

        {state.phase === 'progress' && (
          <ProgressView
            projectName={state.project.name}
            stage={state.stage}
            percent={state.percent}
            message={state.message}
            elapsedSec={elapsedSec}
            onCancel={() => void handleCancel()}
          />
        )}

        {state.phase === 'cancelling' && (
          <div className="py-24 text-center text-sm text-ink-soft">취소 중입니다…</div>
        )}

        {state.phase === 'done' && (
          <DoneView projectName={state.project.name} durationMs={state.durationMs} />
        )}

        {state.phase === 'error' && (
          <ErrorView
            projectName={state.project.name ?? '프로젝트'}
            stage={state.stage}
            message={state.message}
            onBack={handleBackToEditor}
          />
        )}
      </div>
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </AppShell>
  );
}

interface ProgressViewProps {
  projectName: string;
  stage: ProcessStage;
  percent: number;
  message: string;
  elapsedSec: number;
  onCancel: () => void;
}

function ProgressView({
  projectName,
  stage,
  percent,
  message,
  elapsedSec,
  onCancel,
}: ProgressViewProps) {
  const currentIdx = processStageIndex(stage);
  const isDone = stage === 'done';

  // process-ipc는 누적 percent를 직접 emit하므로 그대로 사용
  const overall = useMemo(() => {
    if (isDone) return 100;
    return Math.min(99, Math.round(percent));
  }, [isDone, percent]);

  const isBurning = stage === 'burning';

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs uppercase tracking-widest text-ink-faint font-mono">
          처리 중
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight truncate">{projectName}</h1>
      </header>

      <section className="rounded-xl border border-line-soft bg-canvas-soft p-6 space-y-4">
        <div className="flex items-baseline justify-between">
          <div>
            <p className="text-sm text-ink-soft">현재 단계</p>
            <p className="mt-0.5 text-lg font-semibold text-ink">
              {PROCESS_STAGE_LABEL[stage]}
            </p>
          </div>
          <p className="text-3xl font-bold tabular-nums text-accent">{overall}%</p>
        </div>

        <div className="relative h-2 overflow-hidden rounded-full bg-canvas">
          <div
            className="h-full bg-gradient-to-r from-accent-deep via-accent to-accent-hot transition-[width] duration-500"
            style={{ width: `${overall}%` }}
          />
          {!isDone && (
            <div className="shimmer-bar pointer-events-none absolute inset-0 overflow-hidden rounded-full" />
          )}
        </div>

        <p className="kr-body text-sm text-ink-soft min-h-[1.5em]">{message}</p>

        {isBurning && (
          <p className="kr-body text-xs text-ink-faint">
            자막 입히는 단계는 가장 오래 걸립니다. 잠시만 기다려주세요.
          </p>
        )}

        <div className="flex items-center justify-between text-xs font-mono text-ink-faint">
          <span>경과 {formatElapsed(elapsedSec)}</span>
          <span>{currentIdx + 1} / {PROCESS_STAGE_ORDER.length}</span>
        </div>
      </section>

      <ol className="space-y-2">
        {PROCESS_STAGE_ORDER.filter((s) => s !== 'done').map((s, i) => {
          const idx = i;
          const status: 'done' | 'active' | 'pending' =
            idx < currentIdx || isDone
              ? 'done'
              : idx === currentIdx
                ? 'active'
                : 'pending';
          return (
            <li
              key={s}
              className={`flex items-center gap-3 rounded-md border px-3 py-2 transition-colors ${
                status === 'active'
                  ? 'border-accent/50 bg-accent/5'
                  : status === 'done'
                    ? 'border-line-soft bg-canvas-soft text-ink-soft'
                    : 'border-line-soft bg-canvas-soft/50 text-ink-faint'
              }`}
            >
              <StepDot status={status} number={idx + 1} />
              <span
                className={`text-sm ${status === 'active' ? 'font-semibold text-ink' : ''}`}
              >
                {PROCESS_STAGE_LABEL[s]}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:border-line hover:text-ink transition-colors"
        >
          취소
        </button>
      </div>
    </div>
  );
}

function StepDot({
  status,
  number,
}: {
  status: 'done' | 'active' | 'pending';
  number: number;
}) {
  if (status === 'done') {
    return (
      <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-emerald-700/40 text-emerald-300 text-xs">
        ✓
      </span>
    );
  }
  if (status === 'active') {
    return (
      <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-accent text-canvas text-xs font-bold">
        {number}
      </span>
    );
  }
  return (
    <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full border border-line text-ink-faint text-xs font-mono">
      {number}
    </span>
  );
}

interface DoneViewProps {
  projectName: string;
  durationMs: number;
}

function DoneView({ projectName, durationMs }: DoneViewProps) {
  return (
    <div className="rounded-xl border border-emerald-700/50 bg-emerald-950/20 p-8 text-center space-y-4">
      <div
        className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700/40 text-emerald-200 text-2xl"
        aria-hidden
      >
        ✓
      </div>
      <h1 className="text-xl font-bold tracking-tight text-emerald-100 truncate">
        처리 완료
      </h1>
      <p className="kr-body text-sm text-emerald-200">
        "{projectName}" 영상 처리가 완료되었습니다. 결과 화면으로 이동합니다…
      </p>
      <p className="font-mono text-xs text-emerald-300/80">
        소요 {formatDuration(durationMs)}
      </p>
    </div>
  );
}

interface ErrorViewProps {
  projectName: string;
  stage: ProcessStage;
  message: string;
  onBack: () => void;
}

function ErrorView({ projectName, stage, message, onBack }: ErrorViewProps) {
  return (
    <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-8 space-y-4">
      <div>
        <p className="text-xs uppercase tracking-widest text-red-300 font-mono">
          처리 실패 · {PROCESS_STAGE_LABEL[stage]}
        </p>
        <h1 className="mt-1 text-xl font-bold tracking-tight text-red-100 truncate">
          {projectName}
        </h1>
      </div>
      <p className="kr-body text-sm text-red-200">{message}</p>
      <div className="flex items-center gap-2 pt-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:border-line hover:text-ink transition-colors"
        >
          편집기로 돌아가기
        </button>
      </div>
    </div>
  );
}

interface UnavailableNoticeProps {
  projectName: string;
  onBack: () => void;
}

function UnavailableNotice({ projectName, onBack }: UnavailableNoticeProps) {
  return (
    <div className="rounded-xl border border-line bg-canvas-soft p-8 space-y-4 text-center">
      <div
        className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-canvas-raised text-ink-soft text-xl"
        aria-hidden
      >
        ⏳
      </div>
      <h1 className="text-lg font-bold tracking-tight">처리 시스템이 아직 준비되지 않았습니다</h1>
      <p className="kr-body mx-auto max-w-md text-sm text-ink-soft">
        "{projectName}" 프로젝트는 편집되었지만, 처리 IPC 채널이 아직 연결되지 않아
        자동 처리를 시작할 수 없습니다. 잠시 후 다시 시도해주세요.
      </p>
      <button
        type="button"
        onClick={onBack}
        className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:text-ink hover:border-line transition-colors"
      >
        편집기로 돌아가기
      </button>
    </div>
  );
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDuration(ms: number): string {
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s}초`;
  return `${m}분 ${s}초`;
}
