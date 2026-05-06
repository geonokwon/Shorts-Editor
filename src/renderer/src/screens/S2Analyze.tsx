import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Project } from '@shared/types';
import AppShell from '../components/AppShell';
import {
  STAGE_LABEL,
  STAGE_ORDER,
  getAnalysisApi,
  stageIndex,
  type AnalysisStage,
  type CompletePayload,
  type ErrorPayload,
  type ProgressPayload,
} from '../lib/analysis-ipc';

type AnalyzeState =
  | { phase: 'loading' }
  | {
      phase: 'idle' | 'progress';
      project: Project;
      stage: AnalysisStage;
      percent: number;
      message: string;
    }
  | { phase: 'error'; project: Project; stage: AnalysisStage; message: string }
  | { phase: 'cancelling'; project: Project }
  | { phase: 'unavailable'; project: Project };

export default function S2Analyze() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [state, setState] = useState<AnalyzeState>({ phase: 'loading' });
  const [elapsedSec, setElapsedSec] = useState(0);
  const startedAtRef = useRef<number>(Date.now());

  // 프로젝트 로드 + 분석 이벤트 구독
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
          stage: 'compressing',
          message: res.error ?? '프로젝트를 불러올 수 없습니다.',
        });
        return;
      }
      const project = res.data.project;
      const analysis = getAnalysisApi();
      if (!analysis) {
        setState({ phase: 'unavailable', project });
        return;
      }

      setState({
        phase: 'progress',
        project,
        stage: 'compressing',
        percent: 0,
        message: '분석을 준비하는 중입니다…',
      });
      startedAtRef.current = Date.now();

      const offProgress = analysis.onProgress((p: ProgressPayload) => {
        if (p.projectId !== id) return;
        setState((prev) => {
          if (prev.phase === 'cancelling' || prev.phase === 'error') return prev;
          if (prev.phase !== 'progress' && prev.phase !== 'idle') return prev;
          return {
            phase: 'progress',
            project: prev.phase === 'progress' || prev.phase === 'idle' ? prev.project : project,
            stage: p.stage,
            percent: Math.max(0, Math.min(100, p.percent)),
            message: p.message,
          };
        });
      });

      const offComplete = analysis.onComplete((p: CompletePayload) => {
        if (p.projectId !== id) return;
        navigate(`/projects/${id}/edit`, { replace: true });
      });

      const offError = analysis.onError((p: ErrorPayload) => {
        if (p.projectId !== id) return;
        setState({
          phase: 'error',
          project,
          stage: p.stage,
          message: p.message,
        });
      });

      unsubscribers.push(offProgress, offComplete, offError);
    })();

    return () => {
      cancelled = true;
      for (const off of unsubscribers) off();
    };
  }, [id, navigate]);

  // 경과 시간 타이머
  useEffect(() => {
    if (state.phase !== 'progress' && state.phase !== 'idle') return;
    const t = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(t);
  }, [state.phase]);

  const handleCancel = useCallback(async (): Promise<void> => {
    if (!id) return;
    const analysis = getAnalysisApi();
    if (analysis) {
      setState((prev) =>
        prev.phase === 'progress' || prev.phase === 'idle' || prev.phase === 'error'
          ? { phase: 'cancelling', project: prev.project }
          : prev,
      );
      await analysis.cancel({ projectId: id });
    }
    navigate('/projects');
  }, [id, navigate]);

  const handleRetry = useCallback(async (): Promise<void> => {
    if (!id) return;
    const analysis = getAnalysisApi();
    if (!analysis) {
      setState((prev) =>
        prev.phase === 'error' ? { phase: 'unavailable', project: prev.project } : prev,
      );
      return;
    }
    const res = await analysis.start({ projectId: id });
    if (!res.success) {
      setState((prev) =>
        prev.phase === 'error'
          ? { ...prev, message: res.error ?? '재시도에 실패했습니다.' }
          : prev,
      );
      return;
    }
    setState((prev) =>
      prev.phase === 'error'
        ? {
            phase: 'progress',
            project: prev.project,
            stage: 'compressing',
            percent: 0,
            message: '분석을 다시 시작합니다…',
          }
        : prev,
    );
    startedAtRef.current = Date.now();
  }, [id]);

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
            onBack={() => navigate('/projects')}
          />
        )}

        {(state.phase === 'progress' || state.phase === 'idle') && (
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

        {state.phase === 'error' && (
          <ErrorView
            projectName={state.project.name ?? '프로젝트'}
            stage={state.stage}
            message={state.message}
            onRetry={() => void handleRetry()}
            onBack={() => navigate('/projects')}
          />
        )}
      </div>
    </AppShell>
  );
}

interface ProgressViewProps {
  projectName: string;
  stage: AnalysisStage;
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
  const currentIdx = stageIndex(stage);
  const isDone = stage === 'done';

  const overall = useMemo(() => {
    // 전체 7단계 기준 백분율 (단계 진행도 + 현재 단계 내부 percent)
    const stagesTotal = STAGE_ORDER.length - 1; // done 제외
    if (isDone) return 100;
    const base = (currentIdx / stagesTotal) * 100;
    const slice = (1 / stagesTotal) * percent;
    return Math.min(99, Math.round(base + slice));
  }, [currentIdx, isDone, percent]);

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs uppercase tracking-widest text-ink-faint font-mono">
          분석 중
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight truncate">{projectName}</h1>
      </header>

      {/* 큰 진행 바 */}
      <section className="rounded-xl border border-line-soft bg-canvas-soft p-6 space-y-4">
        <div className="flex items-baseline justify-between">
          <div>
            <p className="text-sm text-ink-soft">현재 단계</p>
            <p className="mt-0.5 text-lg font-semibold text-ink">{STAGE_LABEL[stage]}</p>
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

        <div className="flex items-center justify-between text-xs font-mono text-ink-faint">
          <span>경과 {formatElapsed(elapsedSec)}</span>
          <span>{currentIdx + 1} / {STAGE_ORDER.length}</span>
        </div>
      </section>

      {/* 단계별 스텝 */}
      <ol className="space-y-2">
        {STAGE_ORDER.filter((s) => s !== 'done').map((s, i) => {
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
                {STAGE_LABEL[s]}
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

interface ErrorViewProps {
  projectName: string;
  stage: AnalysisStage;
  message: string;
  onRetry: () => void;
  onBack: () => void;
}

function ErrorView({ projectName, stage, message, onRetry, onBack }: ErrorViewProps) {
  return (
    <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-8 space-y-4">
      <div>
        <p className="text-xs uppercase tracking-widest text-red-300 font-mono">
          분석 실패 · {STAGE_LABEL[stage]}
        </p>
        <h1 className="mt-1 text-xl font-bold tracking-tight text-red-100 truncate">
          {projectName}
        </h1>
      </div>
      <p className="kr-body text-sm text-red-200">{message}</p>
      <div className="flex items-center gap-2 pt-2">
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-canvas hover:bg-accent-hot transition-colors"
        >
          다시 시도하기
        </button>
        <button
          type="button"
          onClick={onBack}
          className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:border-line hover:text-ink transition-colors"
        >
          프로젝트 목록으로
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
      <h1 className="text-lg font-bold tracking-tight">분석 시스템이 아직 준비되지 않았습니다</h1>
      <p className="kr-body mx-auto max-w-md text-sm text-ink-soft">
        "{projectName}" 프로젝트는 생성됐지만, 분석 IPC 채널이 아직 연결되지 않아 자동
        분석을 시작할 수 없습니다. 잠시 후 다시 시도해주세요.
      </p>
      <button
        type="button"
        onClick={onBack}
        className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:text-ink hover:border-line transition-colors"
      >
        프로젝트 목록으로
      </button>
    </div>
  );
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
