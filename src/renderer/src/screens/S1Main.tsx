import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ShortsOptions } from '@shared/types';
import type { KnowledgeFile } from '@shared/knowledge';
import AppShell from '../components/AppShell';
import { formatBytes, formatDuration } from '../lib/time';
import { getAnalysisApi } from '../lib/analysis-ipc';

const VIDEO_EXTS = ['mp4', 'mov', 'mkv', 'webm'] as const;
const DROPPED_FILE_KEY = 'shorts.s1.dropped-file';

interface DroppedFile {
  path: string;
  name: string;
  size: number;
  duration: number;
}

// 페이지 이동 (지침/설정 갔다 와도) 영상 드롭 상태 보존
function readPersistedFile(): DroppedFile | null {
  try {
    const raw = sessionStorage.getItem(DROPPED_FILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DroppedFile;
    if (typeof parsed.path !== 'string' || !parsed.path) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persistFile(file: DroppedFile | null): void {
  try {
    if (file) sessionStorage.setItem(DROPPED_FILE_KEY, JSON.stringify(file));
    else sessionStorage.removeItem(DROPPED_FILE_KEY);
  } catch {
    // ignore quota/private mode errors
  }
}

/**
 * 분석 단계는 사용자가 옵션을 고르지 않음. AI가 영상+지침 보고 결정.
 * 단, projects.create의 zod 스키마는 여전히 options를 요구하므로 placeholder 전달.
 * 사용자는 S3 검토 화면(M7)에서 AI 추천을 보고 조정.
 */
const PLACEHOLDER_OPTIONS: ShortsOptions = {
  targetDuration: 30,
  tone: 'funny',
  targetAudience: 'all',
  hookStrength: 'medium',
  subtitleStyle: 'simple',
  maxSegments: 3,
  excludeKeywords: [],
};

export default function S1Main() {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  // 신규 모드일 때 sessionStorage에서 복원. 재진입(:id)은 useEffect에서 별도 prefill.
  const [file, setFile] = useState<DroppedFile | null>(() =>
    id ? null : readPersistedFile(),
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reentryName, setReentryName] = useState<string | null>(null);
  const [knowledgeFiles, setKnowledgeFiles] = useState<KnowledgeFile[]>([]);
  const [knowledgeLoading, setKnowledgeLoading] = useState(true);

  // 신규 모드에서 file 변경되면 sessionStorage 동기화
  useEffect(() => {
    if (id) return; // 재진입은 보존 대상 아님
    persistFile(file);
  }, [file, id]);

  // 첨부 지침 로드 + 페이지 포커스 시 새로고침
  const loadKnowledge = useCallback(async (): Promise<void> => {
    setKnowledgeLoading(true);
    const res = await window.api.knowledge.list();
    if (res.success && res.data) {
      setKnowledgeFiles(res.data);
    }
    setKnowledgeLoading(false);
  }, []);
  useEffect(() => {
    void loadKnowledge();
    const onFocus = (): void => void loadKnowledge();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadKnowledge]);

  // 재진입(`/projects/:id/main`): 기존 프로젝트 정보 prefill.
  // 이미 분석된(또는 처리 실패해도 analysis.json 보존된) 프로젝트면 분석 화면을
  // 거치지 말고 바로 편집기로. 사용자가 의도적으로 재분석을 원하는 경우는 별도 흐름.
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
      const bundle = res.data;
      const proj = bundle.project;

      // 분석본이 디스크에 있으면 분석 단계 스킵 — S3로 직행.
      // (status가 'failed'여도 analysis.json이 있으면 처리 단계만 실패한 것이므로
      //  편집/재처리 가능한 상태)
      if (bundle.analysis) {
        navigate(`/projects/${id}/edit`, { replace: true });
        return;
      }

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
  }, [id, navigate]);

  const acceptFile = useCallback(async (raw: File): Promise<void> => {
    setError(null);
    const ext = raw.name.split('.').pop()?.toLowerCase() ?? '';
    if (!(VIDEO_EXTS as readonly string[]).includes(ext)) {
      setError(`지원하지 않는 형식입니다. (${VIDEO_EXTS.join(', ')} 만 가능)`);
      return;
    }
    // Electron 32+: File.path 비표준 속성 제거됨 → webUtils.getPathForFile 사용
    let filePath = '';
    try {
      filePath = window.api.fs.getPathForFile(raw);
    } catch {
      // ignore — 아래 빈 문자열 검사에서 처리
    }
    if (!filePath) {
      setError('파일 경로를 읽을 수 없습니다. 파일을 다시 선택해주세요.');
      return;
    }
    // 메타데이터(특히 duration)는 best-effort. Chromium video element는
    // HEVC/H.265, 일부 MKV, 일부 코덱을 못 읽음. 실패해도 막지 않고 0으로 진행 →
    // 분석 단계의 ffmpeg가 실제 duration을 정확히 측정.
    const url = URL.createObjectURL(raw);
    let duration = 0;
    try {
      duration = await readVideoDuration(url);
    } catch {
      duration = 0;
    } finally {
      URL.revokeObjectURL(url);
    }
    setFile({ path: filePath, name: raw.name, size: raw.size, duration });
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
      if (picked) void acceptFile(picked);
      e.target.value = '';
    },
    [acceptFile],
  );

  const handleSubmit = useCallback(async (): Promise<void> => {
    if (!file || submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      // 재진입: 기존 프로젝트 ID 사용. 신규: 새 프로젝트 생성.
      let projectId = id;
      if (!projectId) {
        const baseName =
          file.name.replace(/\.[^/.]+$/, '').slice(0, 60) || '새 영상';
        const created = await window.api.projects.create({
          name: baseName,
          sourceVideo: file.path,
          sourceDuration: file.duration,
          options: PLACEHOLDER_OPTIONS,
        });
        if (!created.success || !created.data) {
          setError(created.error ?? '프로젝트 생성 실패');
          setSubmitting(false);
          return;
        }
        projectId = created.data.id;
      }

      const analysis = getAnalysisApi();
      if (!analysis) {
        setError('분석 시스템을 사용할 수 없습니다. 앱을 재시작해주세요.');
        setSubmitting(false);
        return;
      }
      const started = await analysis.start({ projectId });
      if (!started.success) {
        setError(started.error ?? '분석 시작 실패');
        setSubmitting(false);
        return;
      }
      persistFile(null); // 분석 시작했으니 신규 모드의 임시 보존본 정리
      navigate(`/projects/${projectId}/analyze`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '알 수 없는 오류');
      setSubmitting(false);
    }
  }, [file, id, navigate, submitting]);

  const canSubmit = !!file && !submitting;

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-2 pb-12">
        {/* 헤더 */}
        <header className="mb-8">
          <p className="text-xs uppercase tracking-widest text-ink-faint mono mb-1">
            S1 / NEW VIDEO
          </p>
          <h1 className="display text-3xl text-ink">
            {reentryName ? reentryName : '새 영상 분석'}
          </h1>
          <p className="kr-body mt-2 text-sm text-ink-soft">
            영상을 끌어다 놓으면 첨부된 지침과 함께 AI가 분석해서 편집 대본을 만들어 줍니다.
          </p>
        </header>

        {/* 본문: 좌(드롭존) + 우(지침 패널) */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
          {/* 좌측: 드롭존 — min-w-0 없으면 긴 파일명/경로가 grid track을 늘려버림 */}
          <div className="min-w-0">
            <input
              ref={inputRef}
              type="file"
              accept={VIDEO_EXTS.map((e) => `.${e}`).join(',')}
              onChange={handleFileInput}
              className="hidden"
            />
            <DropZone
              file={file}
              dragOver={dragOver}
              disabledForReentry={!!reentryName}
              onClickPick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClear={() => setFile(null)}
            />
          </div>

          {/* 우측: 첨부 지침 패널 */}
          <KnowledgePanel
            files={knowledgeFiles}
            loading={knowledgeLoading}
          />
        </div>

        {/* 에러 */}
        {error && (
          <div className="mt-6 rounded-md bg-danger-soft/30 border border-danger/40 px-4 py-3 text-sm text-danger kr-body">
            {error}
          </div>
        )}

        {/* CTA */}
        <div className="mt-8 flex items-center justify-between gap-4">
          <p className="text-xs text-ink-faint kr-body">
            지침이 비어 있으면 일반적인 결과만 나옵니다. 좋은 결과를 원하면 채널 가이드를 먼저 첨부하세요.
          </p>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="px-6 py-3 rounded-md text-canvas font-semibold text-sm tracking-wide kr-tight disabled:opacity-40 disabled:cursor-not-allowed hover:brightness-110 active:brightness-95"
            style={{
              background: canSubmit
                ? 'linear-gradient(180deg, var(--color-accent-hot), var(--color-accent))'
                : 'var(--color-line)',
            }}
          >
            {submitting ? '분석 시작 중…' : '분석 시작 →'}
          </button>
        </div>
      </div>
    </AppShell>
  );
}

// ─────────────────────────────────────────────
// DropZone
// ─────────────────────────────────────────────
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
      <div className="w-full min-w-0 rounded-xl border border-line-soft bg-canvas-soft p-5 space-y-4 brass-edge overflow-hidden">
        <div className="flex items-start gap-3">
          <div
            className="flex-none flex h-12 w-12 items-center justify-center rounded-md bg-accent/10 text-accent text-xl"
            aria-hidden
          >
            🎬
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold truncate" title={file.name}>
              {ellipsizeFilename(file.name, 48)}
            </p>
            <p className="mt-1 text-xs text-ink-faint mono">
              {file.duration > 0 ? formatDuration(file.duration) : '길이 측정 보류'}
              {file.size > 0 && ` · ${formatBytes(file.size)}`}
            </p>
          </div>
          {!disabledForReentry && (
            <button
              type="button"
              onClick={onClear}
              className="flex-none text-xs text-ink-faint hover:text-ink"
            >
              변경
            </button>
          )}
        </div>
        <div
          className="rounded-md bg-canvas-sunk px-3 py-2 text-[11px] text-ink-faint mono truncate"
          title={file.path}
        >
          {ellipsizePath(file.path, 80)}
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
      className={`canvas-grid flex min-h-[420px] w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed text-center cursor-pointer transition-colors ${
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
      <p className="text-[11px] text-ink-faint mono">
        {VIDEO_EXTS.join(' · ')}
      </p>
    </div>
  );
}

// ─────────────────────────────────────────────
// KnowledgePanel — 분석에 첨부될 지침 표시 (read-only)
// ─────────────────────────────────────────────
interface KnowledgePanelProps {
  files: KnowledgeFile[];
  loading: boolean;
}

function KnowledgePanel({ files, loading }: KnowledgePanelProps) {
  return (
    <aside className="rounded-xl border border-line-soft bg-canvas-soft p-5 brass-edge warm-glow">
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="text-xs uppercase tracking-widest text-ink-faint mono">
          첨부 지침 ({files.length})
        </h2>
        <Link
          to="/knowledge"
          className="text-xs text-accent hover:text-accent-hot mono"
        >
          관리 →
        </Link>
      </div>

      {loading ? (
        <p className="text-sm text-ink-faint kr-tight">불러오는 중…</p>
      ) : files.length === 0 ? (
        <div className="canvas-grid rounded-md bg-canvas-sunk/40 px-4 py-6 text-center">
          <p className="text-sm text-ink kr-body">
            첨부된 지침이 없어요.
          </p>
          <p className="kr-body mt-1 text-xs text-ink-faint">
            채널 톤·구조 가이드를 .md/.json으로 올려두면<br />
            매 분석에 자동으로 반영됩니다.
          </p>
          <Link
            to="/knowledge"
            className="inline-block mt-4 px-3 py-1.5 rounded-md bg-canvas-raised border border-line hover:border-accent text-xs text-ink kr-tight"
          >
            지침 추가하기
          </Link>
        </div>
      ) : (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li
              key={f.name}
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-md bg-canvas-sunk/40 hover:bg-canvas-sunk/70 transition-colors"
            >
              <span
                className={`flex-none inline-block w-1.5 h-1.5 rounded-full ${
                  f.kind === 'json' ? 'bg-cool' : 'bg-accent'
                }`}
                aria-hidden
              />
              <span className="flex-1 truncate text-sm mono text-ink" title={f.name}>
                {f.name}
              </span>
              <span className="flex-none text-[11px] text-ink-faint mono">
                {formatBytes(f.size)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="kr-body mt-4 text-[11px] text-ink-faint">
        분석 시 위 파일이 모두 시스템 프롬프트에 포함되어 Gemini로 전달됩니다.
      </p>
    </aside>
  );
}

// ─────────────────────────────────────────────
// helpers
// ─────────────────────────────────────────────
function readVideoDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    const cleanup = (): void => {
      v.onloadedmetadata = null;
      v.onerror = null;
      v.src = '';
      clearTimeout(timer);
    };
    // Chromium video가 일부 컨테이너에서 loadedmetadata 자체를 안 fire하는 경우 방어
    const timer = setTimeout(() => {
      cleanup();
      resolve(0);
    }, 3000);
    v.onloadedmetadata = (): void => {
      const d = v.duration;
      cleanup();
      // duration이 NaN/Infinity/0이면 0으로 정규화 (스트리밍 추정 안 되는 컨테이너)
      resolve(Number.isFinite(d) && d > 0 ? d : 0);
    };
    v.onerror = (): void => {
      cleanup();
      reject(new Error('metadata load failed'));
    };
    v.src = url;
  });
}

/** 파일명 길면 확장자 보존하면서 가운데 ellipsis. e.g. "Instagram 비디오 다운…load (1).mp4" */
function ellipsizeFilename(name: string, max: number): string {
  if (name.length <= max) return name;
  const dot = name.lastIndexOf('.');
  // 확장자 없거나 12자 넘으면 그냥 끝에 ellipsis
  if (dot < 0 || name.length - dot > 12) return name.slice(0, max - 1) + '…';
  const ext = name.slice(dot);
  const base = name.slice(0, dot);
  const keep = max - ext.length - 1;
  if (keep <= 0) return name.slice(0, max - 1) + '…';
  return base.slice(0, keep) + '…' + ext;
}

/** 경로 길면 앞쪽 보존 + 가운데 ellipsis로 마지막 두 디렉터리/파일은 보이게 */
function ellipsizePath(path: string, max: number): string {
  if (path.length <= max) return path;
  const parts = path.split('/');
  if (parts.length < 4) return path.slice(0, max - 1) + '…';
  // 끝 2개(폴더 + 파일)는 보존
  const tail = parts.slice(-2).join('/');
  const headBudget = max - tail.length - 3; // " … "
  if (headBudget <= 0) return '…/' + tail.slice(-(max - 2));
  const head = parts.slice(0, -2).join('/');
  return head.slice(0, headBudget) + '…/' + tail;
}
