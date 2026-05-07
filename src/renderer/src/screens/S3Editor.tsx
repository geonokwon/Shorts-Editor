import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import type { Segment, Subtitle } from '@shared/analysis';
import type { ProjectBundle } from '@shared/types';
import AppShell from '../components/AppShell';
import ToastStack, { useToast } from '../components/Toast';
import VideoPreview, {
  type VideoPreviewHandle,
} from '../components/editor/VideoPreview';
import SegmentList from '../components/editor/SegmentList';
import SubtitleList from '../components/editor/SubtitleList';
import RestoreOriginalButton from '../components/editor/RestoreOriginalButton';
import {
  flushAutoSave,
  useAutoSave,
} from '../components/editor/useAutoSave';
import CollapsiblePanel from '../components/editor/CollapsiblePanel';
import { useEditorStore } from '../store/editor';
import {
  outputToOriginalTime,
  totalOutputDuration,
} from '../lib/time-axis';
import {
  ActionBar,
  DefaultSubtitleFontControl,
  EditableProjectName,
  SaveIndicator,
  TabSwitcher,
  UsageBadge,
} from '../components/editor/EditorChrome';

type LoadState =
  | { phase: 'loading' }
  | { phase: 'ready'; bundle: ProjectBundle }
  | { phase: 'no-analysis'; bundle: ProjectBundle }
  | { phase: 'error'; message: string };

export default function S3Editor() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [load, setLoad] = useState<LoadState>({ phase: 'loading' });

  const setBundle = useEditorStore((s) => s.setBundle);
  const reset = useEditorStore((s) => s.reset);
  const projectId = useEditorStore((s) => s.projectId);
  const edit = useEditorStore((s) => s.edit);
  const dirty = useEditorStore((s) => s.dirty);
  const savePhase = useEditorStore((s) => s.savePhase);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const lastSaveError = useEditorStore((s) => s.lastSaveError);
  const activeTab = useEditorStore((s) => s.activeTab);
  const setActiveTab = useEditorStore((s) => s.setActiveTab);
  const applyAnalysisAsEdit = useEditorStore((s) => s.applyAnalysisAsEdit);

  const { toasts, push: pushToast, dismiss: dismissToast } = useToast();
  const videoRef = useRef<VideoPreviewHandle | null>(null);

  /* ─── 프로젝트 번들 로드 ─── */
  useEffect(() => {
    if (!id) {
      setLoad({ phase: 'error', message: '프로젝트 ID가 잘못되었습니다.' });
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await window.api.projects.get(id);
      if (cancelled) return;
      if (!res.success || !res.data) {
        setLoad({
          phase: 'error',
          message: res.error ?? '프로젝트를 불러올 수 없습니다.',
        });
        return;
      }
      const bundle = res.data;
      if (!bundle.analysis && !bundle.edit) {
        setLoad({ phase: 'no-analysis', bundle });
        return;
      }
      setBundle(id, bundle);
      setLoad({ phase: 'ready', bundle });
    })();
    return () => {
      cancelled = true;
    };
  }, [id, setBundle]);

  // 화면 언마운트 시 store reset (다음 진입 시 깨끗한 상태)
  useEffect(() => {
    return () => reset();
  }, [reset]);

  /* ─── 자동 저장 ─── */
  useAutoSave({
    projectId,
    edit,
    onError: (msg) => pushToast('error', `저장에 실패했습니다: ${msg}`),
  });

  /* ─── 비디오 컨트롤 위임 ─── */
  const handleSegmentSeek = useCallback((originalTime: number): void => {
    videoRef.current?.seek(originalTime);
  }, []);

  const handleSegmentPlayPreview = useCallback((segment: Segment): void => {
    videoRef.current?.playRange(segment.start, segment.end);
  }, []);

  const handleSubtitleSeek = useCallback(
    (outputTime: number): void => {
      const segments = edit?.segments ?? [];
      const original = outputToOriginalTime(outputTime, segments);
      if (original !== null) videoRef.current?.seek(original);
    },
    [edit],
  );

  const handleSubtitlePlayPreview = useCallback(
    (subtitle: Subtitle): void => {
      const segments = edit?.segments ?? [];
      const start = outputToOriginalTime(subtitle.start, segments);
      const end = outputToOriginalTime(subtitle.end, segments);
      if (start !== null && end !== null) {
        videoRef.current?.playRange(start, end);
      }
    },
    [edit],
  );

  /* ─── 원본 복원 ─── */
  const handleRestore = useCallback(async (): Promise<void> => {
    if (!projectId || !load) return;
    if (load.phase !== 'ready') return;
    const analysis = load.bundle.analysis;
    if (!analysis) {
      pushToast('error', '복원할 원본 분석이 없습니다.');
      return;
    }
    const res = await window.api.projects.saveEdit(projectId, analysis, '원본 복원');
    if (!res.success) {
      pushToast('error', res.error ?? '원본 복원에 실패했습니다.');
      throw new Error(res.error ?? 'restore failed');
    }
    applyAnalysisAsEdit(analysis);
    pushToast('success', '원본 분석으로 되돌렸습니다.');
  }, [projectId, load, applyAnalysisAsEdit, pushToast]);

  /* ─── 프로젝트 이름 변경 ─── */
  const handleRenamed = useCallback((newName: string): void => {
    setLoad((prev) => {
      if (prev.phase !== 'ready' && prev.phase !== 'no-analysis') return prev;
      const nextBundle: ProjectBundle = {
        ...prev.bundle,
        project: { ...prev.bundle.project, name: newName },
      };
      return { ...prev, bundle: nextBundle };
    });
    pushToast('success', '프로젝트 이름이 변경되었습니다.');
  }, [pushToast]);

  /* ─── 처리 시작 ─── */
  const [navigating, setNavigating] = useState(false);
  const handleStartProcess = useCallback(async (): Promise<void> => {
    if (!projectId || !edit) return;
    setNavigating(true);
    try {
      // dirty면 먼저 저장 후 이동
      if (dirty) {
        const ok = await flushAutoSave(projectId, edit);
        if (!ok) {
          pushToast('error', '변경사항을 저장하지 못해 이동을 취소했습니다.');
          setNavigating(false);
          return;
        }
      }
      navigate(`/projects/${projectId}/process`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '알 수 없는 오류';
      pushToast('error', `처리 시작에 실패했습니다: ${msg}`);
      setNavigating(false);
    }
  }, [projectId, edit, dirty, navigate, pushToast]);

  /* ─── 렌더 분기 ─── */
  if (load.phase === 'loading') {
    return (
      <AppShell>
        <div className="flex items-center justify-center py-24">
          <p className="text-sm text-ink-soft">편집 데이터를 불러오는 중…</p>
        </div>
      </AppShell>
    );
  }

  if (load.phase === 'error') {
    return (
      <AppShell>
        <div className="mx-auto w-full max-w-xl rounded-xl border border-red-800/60 bg-red-950/30 p-8 space-y-3">
          <p className="text-xs uppercase tracking-widest text-red-300 font-mono">
            S3 · 편집 화면 오류
          </p>
          <p className="kr-body text-sm text-red-200">{load.message}</p>
          <Link
            to="/projects"
            className="inline-flex items-center gap-2 rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:text-ink hover:border-line transition-colors"
          >
            ← 프로젝트 목록으로
          </Link>
        </div>
      </AppShell>
    );
  }

  if (load.phase === 'no-analysis') {
    return (
      <AppShell>
        <div className="mx-auto w-full max-w-xl rounded-xl border border-line bg-canvas-soft p-8 space-y-3 text-center">
          <p className="text-2xl" aria-hidden>
            ⏳
          </p>
          <h1 className="text-lg font-bold tracking-tight">
            아직 분석 결과가 없습니다
          </h1>
          <p className="kr-body text-sm text-ink-soft">
            "{load.bundle.project.name}" 프로젝트는 분석이 완료되지 않아 편집할 수
            없습니다. 분석 화면으로 이동해서 분석을 먼저 진행해주세요.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <Link
              to={`/projects/${load.bundle.project.id}/analyze`}
              className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-canvas hover:bg-accent-hot transition-colors"
            >
              분석 화면으로
            </Link>
            <Link
              to="/projects"
              className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:text-ink hover:border-line transition-colors"
            >
              목록으로
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  // ready
  return (
    <S3EditorReady
      bundle={load.bundle}
      videoRef={videoRef}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      onSegmentSeek={handleSegmentSeek}
      onSegmentPlayPreview={handleSegmentPlayPreview}
      onSubtitleSeek={handleSubtitleSeek}
      onSubtitlePlayPreview={handleSubtitlePlayPreview}
      onRestore={handleRestore}
      onStartProcess={handleStartProcess}
      onRenamed={handleRenamed}
      onRenameError={(msg) => pushToast('error', msg)}
      navigating={navigating}
      savePhase={savePhase}
      dirty={dirty}
      lastSavedAt={lastSavedAt}
      lastSaveError={lastSaveError}
      toasts={toasts}
      onDismissToast={dismissToast}
    />
  );
}

interface ReadyProps {
  bundle: ProjectBundle;
  videoRef: React.MutableRefObject<VideoPreviewHandle | null>;
  activeTab: 'segments' | 'subtitles';
  setActiveTab: (tab: 'segments' | 'subtitles') => void;
  onSegmentSeek: (t: number) => void;
  onSegmentPlayPreview: (s: Segment) => void;
  onSubtitleSeek: (t: number) => void;
  onSubtitlePlayPreview: (s: Subtitle) => void;
  onRestore: () => Promise<void>;
  onStartProcess: () => Promise<void>;
  onRenamed: (newName: string) => void;
  onRenameError: (msg: string) => void;
  navigating: boolean;
  savePhase: 'idle' | 'saving' | 'saved' | 'error';
  dirty: boolean;
  lastSavedAt: string | null;
  lastSaveError: string | null;
  toasts: ReturnType<typeof useToast>['toasts'];
  onDismissToast: (id: number) => void;
}

function S3EditorReady({
  bundle,
  videoRef,
  activeTab,
  setActiveTab,
  onSegmentSeek,
  onSegmentPlayPreview,
  onSubtitleSeek,
  onSubtitlePlayPreview,
  onRestore,
  onStartProcess,
  onRenamed,
  onRenameError,
  navigating,
  savePhase,
  dirty,
  lastSavedAt,
  lastSaveError,
  toasts,
  onDismissToast,
}: ReadyProps) {
  const segmentsCount = useEditorStore(
    (s) => s.edit?.segments.length ?? 0,
  );
  const subtitlesCount = useEditorStore(
    (s) => s.edit?.subtitles.length ?? 0,
  );
  const segments = useEditorStore((s) => s.edit?.segments ?? []);
  const outputDur = useMemo(() => totalOutputDuration(segments), [segments]);

  const project = bundle.project;

  return (
    <AppShell
      bleed
      rightSlot={
        <div className="flex items-center gap-2 mr-2">
          <button
            type="button"
            onClick={async () => {
              await window.api.projects.openFolder(project.id);
            }}
            className="px-3 py-1.5 rounded-md bg-canvas-raised border border-line hover:border-accent hover:text-accent text-xs text-ink kr-tight"
            title="analysis.json / analysis.raw.txt / edit.json 등이 있는 폴더 열기"
          >
            📂 원본 보기
          </button>
          <RestoreOriginalButton
            hasAnalysis={!!bundle.analysis}
            onConfirm={onRestore}
          />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-7xl px-6 pt-4 pb-28">
        {/* 화면 헤더 */}
        <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-widest text-ink-faint font-mono">
              S3 · 검토 / 수정
            </p>
            <EditableProjectName
              projectId={project.id}
              initialName={project.name}
              onRenamed={onRenamed}
              onError={onRenameError}
            />
            <p className="mt-1 text-xs text-ink-faint mono">
              구간 {segmentsCount} · 자막 {subtitlesCount} · 출력 길이 ≈ {formatDur(outputDur)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <UsageBadge usage={bundle.usage} />
            <DefaultSubtitleFontControl />
            <SaveIndicator
              savePhase={savePhase}
              dirty={dirty}
              lastSavedAt={lastSavedAt}
              lastSaveError={lastSaveError}
            />
          </div>
        </header>

        {/* 본문 grid: 좌(비디오) / 우(편집 패널) */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          {/* 좌: 비디오 */}
          <div className="space-y-3 lg:sticky lg:top-20 lg:self-start">
            <VideoPreview
              ref={videoRef}
              sourcePath={project.sourceVideo}
              sourceDuration={project.sourceDuration}
            />
            <VideoAnalysisPanel />
            <CustomSectionsPanel />
            <TranscriptPanel />
          </div>

          {/* 우: 탭 + 리스트 */}
          <div className="space-y-3">
            <TabSwitcher
              active={activeTab}
              onChange={setActiveTab}
              segmentsCount={segmentsCount}
              subtitlesCount={subtitlesCount}
            />

            {activeTab === 'segments' ? (
              <SegmentList
                sourceDuration={project.sourceDuration}
                onSeek={onSegmentSeek}
                onPlayPreview={onSegmentPlayPreview}
              />
            ) : (
              <SubtitleList
                onSeekFromOutput={onSubtitleSeek}
                onPlayPreview={onSubtitlePlayPreview}
              />
            )}
          </div>
        </div>
      </div>

      {/* 하단 액션 바 (sticky) */}
      <ActionBar
        dirty={dirty}
        navigating={navigating}
        onStartProcess={() => void onStartProcess()}
      />

      <ToastStack toasts={toasts} onDismiss={onDismissToast} />
    </AppShell>
  );
}

function formatDur(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0초';
  const totalSec = Math.round(sec * 10) / 10;
  const m = Math.floor(totalSec / 60);
  const s = totalSec - m * 60;
  if (m > 0) return `${m}분 ${s.toFixed(1)}초`;
  return `${s.toFixed(1)}초`;
}

/**
 * AI가 영상 전체를 본 종합 분석 (주제/장르/톤/타겟 등 자유 문장).
 * 빈 문자열이면 패널 미표시. 기본 펼친 상태 — 분석 내용은 자주 봐야 함.
 */
function VideoAnalysisPanel() {
  const videoAnalysis = useEditorStore((s) => s.edit?.videoAnalysis ?? '');
  const trimmed = videoAnalysis.trim();
  if (trimmed.length === 0) return null;

  return (
    <CollapsiblePanel title="AI 영상 분석" defaultOpen>
      <p className="kr-body whitespace-pre-wrap text-ink leading-relaxed">
        {videoAnalysis}
      </p>
    </CollapsiblePanel>
  );
}

/**
 * 사용자 지침 기반 추가 분석 섹션들. 각 섹션은 그 자체로 독립적인 CollapsiblePanel.
 * 2단 드롭다운 구조: 외곽 컨테이너 1개("지침 추가 분석") 안에 각 섹션이 또 드롭다운.
 * 빈 배열이면 아무 것도 렌더하지 않음.
 * 외곽은 기본 펼침(섹션 N개 보유 알림용), 내부 각 섹션은 기본 접힘.
 */
function CustomSectionsPanel() {
  const sections = useEditorStore((s) => s.edit?.customSections ?? []);
  if (sections.length === 0) return null;

  return (
    <CollapsiblePanel
      title={`지침 추가 분석 · ${sections.length}개 항목`}
      defaultOpen
    >
      <div className="space-y-2">
        {sections.map((sec, idx) => (
          <CollapsiblePanel
            key={`${idx}-${sec.title}`}
            title={sec.title}
            preview={makePreview(sec.content, 60)}
          >
            <p className="kr-body whitespace-pre-wrap text-ink leading-relaxed">
              {sec.content}
            </p>
          </CollapsiblePanel>
        ))}
      </div>
    </CollapsiblePanel>
  );
}

/**
 * 영상 전체 음성 전사(원어) + 한국어 번역 표시.
 * 두 필드 모두 비어있으면 패널을 띄우지 않음.
 * 원본=번역 동일(원본이 한국어인 경우)이면 번역 블록은 생략.
 * 기본 접힌 상태 — 길이가 길면 화면을 많이 차지함.
 */
function TranscriptPanel() {
  const transcript = useEditorStore((s) => s.edit?.transcript ?? '');
  const translation = useEditorStore((s) => s.edit?.translation ?? '');

  const hasTranscript = transcript.trim().length > 0;
  const hasTranslation = translation.trim().length > 0;
  const sameAsTranscript = hasTranslation && translation.trim() === transcript.trim();

  if (!hasTranscript && !hasTranslation) {
    return null;
  }

  // 닫혀 있을 때 미리보기: transcript 우선, 없으면 translation. 50자 + ...
  const previewSource = hasTranscript ? transcript : translation;
  const preview = makePreview(previewSource, 50);

  return (
    <CollapsiblePanel title="음성 전사 · 번역" preview={preview}>
      {hasTranscript && (
        <div className="space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
            영상 전체 원본
          </p>
          <p className="kr-body whitespace-pre-wrap text-ink leading-relaxed">
            {transcript}
          </p>
        </div>
      )}
      {hasTranslation && !sameAsTranscript && (
        <div className="space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
            영상 전체 한국어 번역
          </p>
          <p className="kr-body whitespace-pre-wrap text-ink leading-relaxed">
            {translation}
          </p>
        </div>
      )}
    </CollapsiblePanel>
  );
}

function makePreview(text: string, maxLen: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= maxLen) return flat;
  return flat.slice(0, maxLen) + '…';
}
