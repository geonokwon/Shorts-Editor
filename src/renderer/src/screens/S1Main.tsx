import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { ShortsOptions } from '@shared/types';
import AppShell from '../components/AppShell';
import PillGroup from '../components/PillGroup';
import { formatBytes, formatDuration } from '../lib/time';
import { getAnalysisApi } from '../lib/analysis-ipc';

const VIDEO_EXTS = ['mp4', 'mov', 'mkv', 'webm'] as const;

interface DroppedFile {
  path: string;
  name: string;
  size: number;
  duration: number;
}

const DEFAULT_OPTIONS: ShortsOptions = {
  targetDuration: 30,
  tone: 'funny',
  targetAudience: 'all',
  hookStrength: 'strong',
  subtitleStyle: 'highlight',
  maxSegments: 3,
  excludeKeywords: [],
};

export default function S1Main() {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState<DroppedFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<ShortsOptions>(DEFAULT_OPTIONS);
  const [excludeText, setExcludeText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reentryName, setReentryName] = useState<string | null>(null);

  // 재진입(`/projects/:id/main`): 기존 프로젝트 옵션 prefill
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      const res = await window.api.projects.get(id);
      if (cancelled) return;
      if (!res.success || !res.data) {
        setError(res.error ?? '프로젝트를 불러올 수 없습니다.');
        return;
      }
      const proj = res.data.project;
      setOptions(proj.options);
      setExcludeText((proj.options.excludeKeywords ?? []).join(', '));
      setReentryName(proj.name);
      setFile({
        path: proj.sourceVideo,
        name: proj.name,
        size: 0,
        duration: proj.sourceDuration,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const acceptFile = useCallback(async (raw: File): Promise<void> => {
    setError(null);
    const ext = raw.name.split('.').pop()?.toLowerCase() ?? '';
    if (!(VIDEO_EXTS as readonly string[]).includes(ext)) {
      setError(`지원하지 않는 형식입니다. (${VIDEO_EXTS.join(', ')} 만 가능)`);
      return;
    }
    // Electron의 File에는 비표준 path 속성이 있음. 없으면 처리 불가.
    const filePath = (raw as File & { path?: string }).path;
    if (!filePath) {
      setError('파일 경로를 읽을 수 없습니다. 파일 선택 다이얼로그로 다시 시도해주세요.');
      return;
    }

    // duration은 video element 메타데이터로 추정
    const url = URL.createObjectURL(raw);
    try {
      const duration = await readVideoDuration(url);
      setFile({
        path: filePath,
        name: raw.name,
        size: raw.size,
        duration,
      });
    } catch {
      setError('영상 메타데이터를 읽을 수 없습니다. 파일이 손상됐을 수 있습니다.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>): void => {
      e.preventDefault();
      setDragOver(false);
      const dropped = e.dataTransfer.files[0];
      if (!dropped) return;
      void acceptFile(dropped);
    },
    [acceptFile],
  );

  const handleFileInput = useCallback(
    (e: ChangeEvent<HTMLInputElement>): void => {
      const picked = e.target.files?.[0];
      if (!picked) return;
      void acceptFile(picked);
      // 같은 파일 재선택 가능하게
      e.target.value = '';
    },
    [acceptFile],
  );

  const updateOption = useCallback(
    <K extends keyof ShortsOptions>(key: K, value: ShortsOptions[K]): void => {
      setOptions((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const canSubmit = useMemo(() => {
    if (!file) return false;
    if (submitting) return false;
    return true;
  }, [file, submitting]);

  const handleSubmit = useCallback(async (): Promise<void> => {
    if (!file) return;
    setSubmitting(true);
    setError(null);

    const excludeKeywords = excludeText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const finalOptions: ShortsOptions = {
      ...options,
      excludeKeywords: excludeKeywords.length > 0 ? excludeKeywords : undefined,
    };

    try {
      let projectId = id;
      if (!projectId) {
        const created = await window.api.projects.create({
          name: file.name,
          sourceVideo: file.path,
          sourceDuration: file.duration,
          options: finalOptions,
        });
        if (!created.success || !created.data) {
          setError(created.error ?? '프로젝트를 생성할 수 없습니다.');
          return;
        }
        projectId = created.data.id;
      }

      const analysis = getAnalysisApi();
      if (!analysis) {
        // 분석 IPC 미구현 — 화면만 이동시켜 S2에서 안내 표시
        navigate(`/projects/${projectId}/analyze`);
        return;
      }

      const started = await analysis.start({ projectId });
      if (!started.success) {
        setError(started.error ?? '분석을 시작할 수 없습니다.');
        return;
      }
      navigate(`/projects/${projectId}/analyze`);
    } finally {
      setSubmitting(false);
    }
  }, [excludeText, file, id, navigate, options]);

  const headerTitle = reentryName ? '옵션 다시 설정' : '새 영상 분석';
  const headerHint = reentryName
    ? `"${reentryName}" 프로젝트의 옵션을 수정한 뒤 분석을 다시 시작할 수 있습니다.`
    : '영상을 끌어다 놓고, 어떤 숏츠로 만들지 정해보세요.';

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">{headerTitle}</h1>
          <p className="kr-body mt-1 text-sm text-ink-soft">{headerHint}</p>
        </header>

        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          {/* Drop zone */}
          <section>
            <DropZone
              file={file}
              dragOver={dragOver}
              disabledForReentry={Boolean(reentryName)}
              onClickPick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClear={() => setFile(null)}
            />
            <input
              ref={inputRef}
              type="file"
              accept={VIDEO_EXTS.map((e) => `.${e}`).join(',')}
              onChange={handleFileInput}
              className="hidden"
            />
          </section>

          {/* Options */}
          <section className="rounded-xl border border-line-soft bg-canvas-soft p-5 space-y-5">
            <h2 className="text-sm font-semibold uppercase tracking-widest text-ink-faint">
              옵션
            </h2>

            <FieldRow label="목표 길이">
              <PillGroup
                ariaLabel="목표 길이"
                value={options.targetDuration}
                onChange={(v) => updateOption('targetDuration', v)}
                options={[
                  { value: 15, label: '15초' },
                  { value: 30, label: '30초' },
                  { value: 60, label: '60초' },
                ] as const}
              />
            </FieldRow>

            <FieldRow label="톤">
              <PillGroup
                ariaLabel="톤"
                value={options.tone}
                onChange={(v) => updateOption('tone', v)}
                options={[
                  { value: 'funny', label: '재미' },
                  { value: 'serious', label: '진중' },
                  { value: 'emotional', label: '감동' },
                  { value: 'informative', label: '정보' },
                ] as const}
              />
            </FieldRow>

            <FieldRow label="타겟">
              <PillGroup
                ariaLabel="타겟"
                value={options.targetAudience}
                onChange={(v) => updateOption('targetAudience', v)}
                options={[
                  { value: 'teens', label: '10대' },
                  { value: 'twenties', label: '20대' },
                  { value: 'thirties_plus', label: '30대+' },
                  { value: 'all', label: '전체' },
                ] as const}
              />
            </FieldRow>

            <FieldRow label="후크 강도">
              <PillGroup
                ariaLabel="후크 강도"
                value={options.hookStrength}
                onChange={(v) => updateOption('hookStrength', v)}
                options={[
                  { value: 'soft', label: '약하게' },
                  { value: 'medium', label: '보통' },
                  { value: 'strong', label: '강하게' },
                ] as const}
              />
            </FieldRow>

            <FieldRow label="자막 스타일">
              <PillGroup
                ariaLabel="자막 스타일"
                value={options.subtitleStyle}
                onChange={(v) => updateOption('subtitleStyle', v)}
                options={[
                  { value: 'simple', label: '심플' },
                  { value: 'highlight', label: '강조' },
                  { value: 'karaoke', label: '노래방' },
                ] as const}
              />
            </FieldRow>

            <FieldRow label={`구간 개수 · ${options.maxSegments}개`}>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={options.maxSegments}
                onChange={(e) => updateOption('maxSegments', Number(e.target.value))}
                className="w-full accent-amber-500"
                aria-label="구간 개수"
              />
              <div className="flex justify-between text-[11px] text-ink-faint font-mono mt-1 px-0.5">
                <span>1</span><span>2</span><span>3</span><span>4</span><span>5</span>
              </div>
            </FieldRow>

            <FieldRow label="제외 키워드 (선택)" hint="쉼표로 구분 — 예: 광고, PPL">
              <input
                type="text"
                value={excludeText}
                onChange={(e) => setExcludeText(e.target.value)}
                placeholder="광고, 협찬, …"
                className="w-full rounded-md bg-canvas border border-line-soft px-3 py-2 text-sm placeholder:text-ink-faint focus:outline-none focus:border-accent transition-colors"
              />
            </FieldRow>
          </section>
        </div>

        {error && (
          <div className="rounded-md border border-red-800 bg-red-950/50 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-line-soft">
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="px-4 py-2 rounded-md text-sm text-ink-soft hover:text-ink hover:bg-canvas-soft transition-colors"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-hot disabled:bg-canvas-raised disabled:text-ink-faint disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? '시작 중…' : '분석 시작 →'}
          </button>
        </div>
      </div>
    </AppShell>
  );
}

interface DropZoneProps {
  file: DroppedFile | null;
  dragOver: boolean;
  disabledForReentry: boolean;
  onClickPick: () => void;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLDivElement>) => void;
  onClear: () => void;
}

function DropZone({
  file,
  dragOver,
  disabledForReentry,
  onClickPick,
  onDragOver,
  onDragLeave,
  onDrop,
  onClear,
}: DropZoneProps) {
  if (file) {
    return (
      <div className="rounded-xl border border-line-soft bg-canvas-soft p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className="flex-none flex h-12 w-12 items-center justify-center rounded-md bg-accent/10 text-accent text-xl"
            aria-hidden
          >
            🎬
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold truncate" title={file.name}>
              {file.name}
            </p>
            <p className="mt-1 text-xs text-ink-faint font-mono">
              {formatDuration(file.duration)}
              {file.size > 0 && ` · ${formatBytes(file.size)}`}
            </p>
          </div>
          {!disabledForReentry && (
            <button
              type="button"
              onClick={onClear}
              className="text-xs text-ink-faint hover:text-ink"
            >
              변경
            </button>
          )}
        </div>
        <div className="rounded-md bg-canvas px-3 py-2 text-[11px] text-ink-faint font-mono break-all">
          {file.path}
        </div>
      </div>
    );
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClickPick();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClickPick}
      onKeyDown={handleKeyDown}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`canvas-grid flex h-full min-h-[280px] w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed text-center cursor-pointer transition-colors ${
        dragOver
          ? 'border-accent bg-accent/5'
          : 'border-line bg-canvas-soft hover:border-line/80 hover:bg-canvas-raised'
      }`}
    >
      <div
        className={`flex h-14 w-14 items-center justify-center rounded-full bg-accent/10 text-accent text-2xl ${
          dragOver ? '' : 'drop-pulse'
        }`}
        aria-hidden
      >
        ⤓
      </div>
      <div>
        <p className="font-semibold text-ink">영상을 여기로 끌어다 놓으세요</p>
        <p className="kr-body mt-1 text-sm text-ink-soft">
          또는 클릭해서 파일을 선택할 수 있어요
        </p>
      </div>
      <p className="text-[11px] text-ink-faint font-mono">
        {VIDEO_EXTS.join(' · ')}
      </p>
    </div>
  );
}

interface FieldRowProps {
  label: string;
  hint?: string;
  children: React.ReactNode;
}

function FieldRow({ label, hint, children }: FieldRowProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-sm font-medium text-ink">{label}</label>
        {hint && <span className="text-[11px] text-ink-faint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function readVideoDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = (): void => {
      resolve(v.duration || 0);
      v.src = '';
    };
    v.onerror = (): void => {
      reject(new Error('metadata load failed'));
      v.src = '';
    };
    v.src = url;
  });
}
