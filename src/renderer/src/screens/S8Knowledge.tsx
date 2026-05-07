import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import type { KnowledgeFile } from '@shared/knowledge';
import AppShell from '../components/AppShell';
import ToastStack, { useToast } from '../components/Toast';
import KnowledgeRow from '../components/knowledge/KnowledgeRow';
import KnowledgePreviewModal from '../components/knowledge/KnowledgePreviewModal';
import KnowledgeRenameModal from '../components/knowledge/KnowledgeRenameModal';
import KnowledgeDeleteModal from '../components/knowledge/KnowledgeDeleteModal';
import KnowledgeOverwriteModal from '../components/knowledge/KnowledgeOverwriteModal';
import {
  normalizeForUpload,
  sortKnowledgeFiles,
  validateKnowledgeName,
  validateKnowledgeSize,
  type SortKey,
} from '../lib/knowledge';

type LoadState =
  | { phase: 'loading' }
  | { phase: 'ready'; files: KnowledgeFile[] }
  | { phase: 'error'; message: string };

interface PendingUpload {
  name: string;
  content: string;
}

export default function S8Knowledge() {
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState>({ phase: 'loading' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>('modifiedAt');
  const [dragOver, setDragOver] = useState(false);
  const [previewFile, setPreviewFile] = useState<KnowledgeFile | null>(null);
  const [renameFile, setRenameFile] = useState<KnowledgeFile | null>(null);
  const [deleteFiles, setDeleteFiles] = useState<KnowledgeFile[]>([]);
  const [uploadQueue, setUploadQueue] = useState<PendingUpload[]>([]);
  const [overwriteAsk, setOverwriteAsk] = useState<PendingUpload | null>(null);
  const [busy, setBusy] = useState(false);
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toasts, push: pushToast, dismiss: dismissToast } = useToast();

  const refresh = useCallback(async (): Promise<void> => {
    const res = await window.api.knowledge.list();
    if (!res.success || !res.data) {
      setState({
        phase: 'error',
        message: res.error ?? '지침 목록을 불러올 수 없습니다.',
      });
      return;
    }
    setState({ phase: 'ready', files: res.data });
    // 삭제된 파일이 있으면 선택에서도 제거
    setSelected((prev) => {
      const valid = new Set(res.data!.map((f) => f.name));
      const next = new Set<string>();
      for (const name of prev) if (valid.has(name)) next.add(name);
      return next;
    });
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const sortedFiles = useMemo(() => {
    if (state.phase !== 'ready') return [];
    return sortKnowledgeFiles(state.files, sortKey);
  }, [state, sortKey]);

  // ── 다중 선택 ──
  const allSelected =
    sortedFiles.length > 0 && selected.size === sortedFiles.length;
  const partiallySelected = selected.size > 0 && !allSelected;

  const toggleSelect = useCallback((name: string): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback((): void => {
    setSelected((prev) => {
      if (prev.size === sortedFiles.length) return new Set();
      return new Set(sortedFiles.map((f) => f.name));
    });
  }, [sortedFiles]);

  // ── 업로드 처리 ──
  const processNextUpload = useCallback(
    async (queue: PendingUpload[]): Promise<void> => {
      if (queue.length === 0) {
        setBusy(false);
        await refresh();
        return;
      }
      setBusy(true);
      const [head, ...rest] = queue;
      // 매번 fresh list로 충돌 여부 확인 (낙관적 동시 업로드 회피)
      const fresh = await window.api.knowledge.list();
      const exists =
        fresh.success && fresh.data
          ? fresh.data.some((f) => f.name === head.name)
          : false;

      if (exists) {
        setOverwriteAsk(head);
        setUploadQueue(rest);
        // overwrite 모달이 사용자 결정을 기다림
        return;
      }

      const res = await window.api.knowledge.upload(head.name, head.content);
      if (!res.success || !res.data) {
        pushToast(
          'error',
          `"${head.name}" 업로드 실패: ${res.error ?? '알 수 없는 오류'}`,
        );
      } else {
        pushToast('success', `"${head.name}" 업로드 완료`);
      }
      setUploadQueue(rest);
      // 다음 항목으로
      await processNextUpload(rest);
    },
    [pushToast, refresh],
  );

  const enqueueFiles = useCallback(
    async (files: File[]): Promise<void> => {
      const accepted: PendingUpload[] = [];
      for (const f of files) {
        // macOS NFD 한글 대응: 정규화된 이름으로 검증·저장
        const normalizedName = normalizeForUpload(f.name);
        const nameCheck = validateKnowledgeName(normalizedName);
        if (!nameCheck.ok) {
          pushToast(
            'error',
            `"${f.name}" 업로드 거부: ${nameCheck.reason ?? ''}`,
          );
          continue;
        }
        const sizeCheck = validateKnowledgeSize(f.size);
        if (!sizeCheck.ok) {
          pushToast(
            'error',
            `"${f.name}" 업로드 거부: ${sizeCheck.reason ?? ''}`,
          );
          continue;
        }
        try {
          const text = await f.text();
          accepted.push({ name: normalizedName, content: text });
        } catch {
          pushToast('error', `"${f.name}" 본문을 읽을 수 없습니다.`);
        }
      }
      if (accepted.length === 0) return;
      setUploadQueue(accepted);
      await processNextUpload(accepted);
    },
    [processNextUpload, pushToast],
  );

  const handleOverwriteConfirm = useCallback(async () => {
    if (!overwriteAsk) return;
    const target = overwriteAsk;
    setOverwriteAsk(null);
    setBusy(true);
    const res = await window.api.knowledge.update(target.name, target.content);
    if (!res.success || !res.data) {
      pushToast(
        'error',
        `"${target.name}" 덮어쓰기 실패: ${res.error ?? '알 수 없는 오류'}`,
      );
    } else {
      pushToast('success', `"${target.name}" 덮어썼습니다.`);
    }
    await processNextUpload(uploadQueue);
  }, [overwriteAsk, processNextUpload, pushToast, uploadQueue]);

  const handleOverwriteSkip = useCallback(async () => {
    if (!overwriteAsk) return;
    pushToast('info', `"${overwriteAsk.name}" 건너뛰었습니다.`);
    setOverwriteAsk(null);
    await processNextUpload(uploadQueue);
  }, [overwriteAsk, processNextUpload, pushToast, uploadQueue]);

  const handleOverwriteCancel = useCallback(async () => {
    setOverwriteAsk(null);
    setUploadQueue([]);
    setBusy(false);
    pushToast('info', '업로드를 취소했습니다.');
    await refresh();
  }, [pushToast, refresh]);

  // ── 드래그앤드롭 ──
  const handleDragEnter = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer?.types?.includes('Files')) {
      dragDepthRef.current++;
      setDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  }, []);

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragOver(false);
      const dropped = Array.from(e.dataTransfer?.files ?? []);
      if (dropped.length === 0) return;
      void enqueueFiles(dropped);
    },
    [enqueueFiles],
  );

  const handleFileInput = useCallback(
    (e: ChangeEvent<HTMLInputElement>): void => {
      const picked = Array.from(e.target.files ?? []);
      e.target.value = '';
      if (picked.length === 0) return;
      void enqueueFiles(picked);
    },
    [enqueueFiles],
  );

  // ── 폴더 열기 ──
  const handleOpenFolder = useCallback(async (): Promise<void> => {
    const res = await window.api.knowledge.openFolder();
    if (!res.success) {
      pushToast(
        'error',
        `폴더를 열 수 없습니다: ${res.error ?? '알 수 없는 오류'}`,
      );
    }
  }, [pushToast]);

  // ── 삭제 ──
  const handleDeleteCompleted = useCallback(
    async (result: {
      deleted: string[];
      failed: { name: string; error: string }[];
    }): Promise<void> => {
      if (result.deleted.length > 0) {
        pushToast(
          'success',
          result.deleted.length === 1
            ? `"${result.deleted[0]}" 삭제했습니다.`
            : `${result.deleted.length}개 파일을 삭제했습니다.`,
        );
      }
      for (const f of result.failed) {
        pushToast('error', `"${f.name}" 삭제 실패: ${f.error}`);
      }
      setDeleteFiles([]);
      await refresh();
    },
    [pushToast, refresh],
  );

  const requestDeleteSelected = useCallback((): void => {
    if (state.phase !== 'ready') return;
    const targets = state.files.filter((f) => selected.has(f.name));
    if (targets.length === 0) return;
    setDeleteFiles(targets);
  }, [selected, state]);

  return (
    <AppShell>
      <div
        className="relative mx-auto w-full max-w-5xl"
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        {/* Header */}
        <header className="flex items-end justify-between mb-7 border-b border-line-soft pb-5">
          <div>
            <p className="text-xs uppercase tracking-widest text-ink-faint mono mb-0.5">
              S8 / KNOWLEDGE
            </p>
            <h1 className="display text-2xl text-ink leading-none">지침</h1>
            <p className="kr-body mt-2 text-sm text-ink-soft max-w-xl">
              채널 운영 지침서, 톤 가이드, 자주 쓰는 표현 모음을 .md / .json 파일로
              올려두면 매 분석에 자동 반영됩니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) navigate(-1);
                else navigate('/');
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-canvas-raised border border-line hover:border-accent hover:text-accent text-sm text-ink kr-tight"
            >
              <span className="text-base leading-none">←</span>
              <span>뒤로</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenFolder()}
              className="px-3 py-2 rounded-md bg-canvas-raised border border-line hover:border-accent text-sm text-ink kr-tight"
            >
              폴더 열기
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-md text-canvas font-semibold text-sm kr-tight"
              style={{
                background:
                  'linear-gradient(180deg, var(--color-accent-hot), var(--color-accent))',
              }}
            >
              ＋ 파일 추가
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.json,application/json,text/markdown"
              multiple
              onChange={handleFileInput}
              className="hidden"
            />
          </div>
        </header>

        {/* 다중선택 컨트롤 바 */}
        {state.phase === 'ready' && state.files.length > 0 && (
          <div className="flex items-center gap-3 mb-4">
            <label className="flex items-center gap-2 cursor-pointer kr-tight text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={allSelected}
                ref={(el) => {
                  if (el) el.indeterminate = partiallySelected;
                }}
                onChange={toggleSelectAll}
                className="h-4 w-4 accent-amber-500"
                aria-label="전체 선택"
              />
              <span>전체 선택</span>
            </label>
            <span className="text-xs text-ink-faint mono">
              선택된 {selected.size}개
            </span>
            <button
              type="button"
              onClick={requestDeleteSelected}
              disabled={selected.size === 0 || busy}
              className="px-3 py-1.5 rounded-md border text-xs kr-tight transition-colors disabled:opacity-30 disabled:cursor-not-allowed bg-danger/10 border-danger/40 text-danger hover:bg-danger/20"
            >
              선택 삭제
            </button>
            <div className="ml-auto flex items-center gap-1 text-xs">
              <span className="text-ink-faint mr-1 kr-tight">정렬</span>
              <SortToggle
                active={sortKey === 'modifiedAt'}
                onClick={() => setSortKey('modifiedAt')}
              >
                수정 시각
              </SortToggle>
              <SortToggle
                active={sortKey === 'name'}
                onClick={() => setSortKey('name')}
              >
                이름
              </SortToggle>
            </div>
          </div>
        )}

        {/* 본문 */}
        {state.phase === 'loading' && <ListSkeleton />}

        {state.phase === 'error' && (
          <div className="rounded-lg border border-danger/40 bg-danger-soft/30 px-4 py-3 text-sm text-danger kr-body">
            {state.message}
            <button
              type="button"
              onClick={() => void refresh()}
              className="ml-3 underline hover:text-danger/80"
            >
              다시 시도하기
            </button>
          </div>
        )}

        {state.phase === 'ready' && state.files.length === 0 && (
          <EmptyState onPick={() => fileInputRef.current?.click()} />
        )}

        {state.phase === 'ready' && state.files.length > 0 && (
          <ul className="space-y-2">
            {sortedFiles.map((f, idx) => (
              <KnowledgeRow
                key={f.name}
                file={f}
                selected={selected.has(f.name)}
                busy={busy}
                staggerIndex={idx}
                onToggleSelect={toggleSelect}
                onOpen={(target) => setPreviewFile(target)}
                onRename={(target) => setRenameFile(target)}
                onDelete={(target) => setDeleteFiles([target])}
              />
            ))}
          </ul>
        )}

        {/* 드롭존 오버레이 */}
        {dragOver && (
          <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center p-10">
            <div className="absolute inset-0 bg-canvas/80 backdrop-blur-sm" />
            <div className="relative rounded-2xl border-2 border-dashed border-accent bg-canvas-soft/90 px-12 py-10 text-center brass-edge warm-glow">
              <div className="text-5xl text-accent drop-pulse" aria-hidden>
                ⤓
              </div>
              <p className="mt-4 display text-2xl text-ink">여기에 드롭하세요</p>
              <p className="mt-2 text-sm text-ink-soft kr-body">
                .md / .json 파일을 업로드합니다
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <KnowledgePreviewModal
        open={previewFile !== null}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        onSaved={() => {
          void refresh();
        }}
        onRequestRename={(f) => {
          setPreviewFile(null);
          setRenameFile(f);
        }}
        onError={(m) => pushToast('error', m)}
        onSuccess={(m) => pushToast('success', m)}
      />
      <KnowledgeRenameModal
        open={renameFile !== null}
        file={renameFile}
        onClose={() => setRenameFile(null)}
        onRenamed={() => {
          void refresh();
        }}
        onError={(m) => pushToast('error', m)}
        onSuccess={(m) => pushToast('success', m)}
      />
      <KnowledgeDeleteModal
        open={deleteFiles.length > 0}
        files={deleteFiles}
        onClose={() => setDeleteFiles([])}
        onCompleted={(r) => void handleDeleteCompleted(r)}
      />
      <KnowledgeOverwriteModal
        open={overwriteAsk !== null}
        fileName={overwriteAsk?.name ?? null}
        remainingCount={uploadQueue.length}
        onCancel={() => void handleOverwriteCancel()}
        onSkip={() => void handleOverwriteSkip()}
        onOverwrite={() => void handleOverwriteConfirm()}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </AppShell>
  );
}

interface SortToggleProps {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function SortToggle({ active, onClick, children }: SortToggleProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-2.5 py-1 rounded-md kr-tight transition-colors ${
        active
          ? 'bg-accent/15 text-accent border border-accent/40'
          : 'text-ink-faint hover:text-ink border border-transparent'
      }`}
    >
      {children}
    </button>
  );
}

function ListSkeleton() {
  return (
    <ul className="space-y-2" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <li
          key={i}
          className="h-[56px] rounded-lg border border-line-soft bg-canvas-soft animate-pulse"
        />
      ))}
    </ul>
  );
}

interface EmptyStateProps {
  onPick: () => void;
}

function EmptyState({ onPick }: EmptyStateProps) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-canvas-soft canvas-grid p-14 text-center card-rise">
      <div
        className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-accent/10 text-accent text-2xl drop-pulse"
        aria-hidden
      >
        ⤓
      </div>
      <h2 className="display text-xl text-ink">아직 업로드된 지침이 없어요</h2>
      <p className="kr-body mx-auto mt-3 max-w-md text-sm text-ink-soft">
        채널 운영 지침서, 톤 가이드, 자주 쓰는 표현 모음 등을 .md / .json 파일로
        첨부하면 매 분석에 반영됩니다.
      </p>
      <div className="mt-7 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onPick}
          className="px-5 py-2.5 rounded-md text-canvas font-semibold text-sm kr-tight"
          style={{
            background:
              'linear-gradient(180deg, var(--color-accent-hot), var(--color-accent))',
          }}
        >
          ＋ 파일 추가
        </button>
        <p className="text-xs text-ink-faint kr-tight">
          또는 파일을 여기로 드래그하세요
        </p>
      </div>
    </div>
  );
}
