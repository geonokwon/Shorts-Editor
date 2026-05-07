import { useCallback, useEffect, useMemo, useState } from 'react';
import type { KnowledgeFile } from '@shared/knowledge';
import Modal from '../Modal';
import KindBadge from './KindBadge';
import { formatBytes } from '../../lib/time';
import { validateJsonContent } from '../../lib/knowledge';

interface KnowledgePreviewModalProps {
  open: boolean;
  file: KnowledgeFile | null;
  onClose: () => void;
  onSaved: (updated: KnowledgeFile) => void;
  onRequestRename: (file: KnowledgeFile) => void;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

type LoadPhase =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'ready'; original: string }
  | { phase: 'error'; message: string };

/**
 * 파일 본문 미리보기 + 편집 모달.
 * - .md / .json 모두 textarea로 직접 편집 (마크다운 렌더링은 추후)
 * - .json은 저장 시 JSON.parse 검증
 * - dirty 상태에서 닫기 시도 시 confirm
 */
export default function KnowledgePreviewModal({
  open,
  file,
  onClose,
  onSaved,
  onRequestRename,
  onError,
  onSuccess,
}: KnowledgePreviewModalProps) {
  const [load, setLoad] = useState<LoadPhase>({ phase: 'idle' });
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);

  // 모달이 열리거나 파일이 바뀌면 본문 다시 로드
  useEffect(() => {
    if (!open || !file) {
      setLoad({ phase: 'idle' });
      setDraft('');
      setJsonError(null);
      return;
    }
    let cancelled = false;
    setLoad({ phase: 'loading' });
    setJsonError(null);
    (async () => {
      const res = await window.api.knowledge.read(file.name);
      if (cancelled) return;
      if (!res.success || !res.data) {
        setLoad({
          phase: 'error',
          message: res.error ?? '파일을 불러올 수 없습니다.',
        });
        return;
      }
      setLoad({ phase: 'ready', original: res.data.content });
      setDraft(res.data.content);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, file]);

  const dirty = useMemo(() => {
    if (load.phase !== 'ready') return false;
    return draft !== load.original;
  }, [load, draft]);

  const canClose = useCallback((): boolean => {
    if (!dirty) return true;
    return window.confirm(
      '저장하지 않은 변경 사항이 있습니다. 그래도 닫을까요?',
    );
  }, [dirty]);

  const handleSave = useCallback(async () => {
    if (!file) return;
    if (load.phase !== 'ready') return;
    if (!dirty) return;

    if (file.kind === 'json') {
      const v = validateJsonContent(draft);
      if (!v.ok) {
        setJsonError(v.reason ?? 'JSON 형식이 올바르지 않습니다.');
        return;
      }
    }
    setJsonError(null);
    setSaving(true);
    const res = await window.api.knowledge.update(file.name, draft);
    setSaving(false);
    if (!res.success || !res.data) {
      onError(`저장에 실패했습니다: ${res.error ?? '알 수 없는 오류'}`);
      return;
    }
    onSuccess(`"${file.name}" 변경 사항을 저장했습니다.`);
    onSaved(res.data);
    onClose();
  }, [file, load, dirty, draft, onClose, onError, onSuccess, onSaved]);

  // Cmd/Ctrl+S 단축키 — 저장
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleSave]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      canClose={canClose}
      maxWidthClass="max-w-3xl"
      fullHeight
      ariaLabel={file ? `${file.name} 미리보기` : '미리보기'}
    >
      {file && (
        <>
          {/* Header */}
          <div className="flex-none flex items-center gap-3 border-b border-line-soft px-5 py-3.5">
            <KindBadge kind={file.kind} />
            <h2
              className="flex-1 min-w-0 truncate mono text-sm text-ink"
              title={file.name}
            >
              {file.name}
            </h2>
            <span className="hidden sm:inline text-[11px] text-ink-faint mono">
              {formatBytes(file.size)}
            </span>
            <button
              type="button"
              onClick={() => onRequestRename(file)}
              className="rounded-md border border-line px-2.5 py-1 text-xs text-ink-soft hover:border-accent hover:text-accent kr-tight"
            >
              이름 변경
            </button>
            <button
              type="button"
              onClick={() => {
                if (canClose()) onClose();
              }}
              className="rounded-md border border-transparent px-2 py-1 text-base leading-none text-ink-faint hover:text-ink"
              aria-label="닫기"
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 flex flex-col">
            {load.phase === 'loading' && (
              <div className="flex-1 flex items-center justify-center">
                <p className="text-sm text-ink-faint kr-tight">
                  본문을 불러오는 중입니다…
                </p>
              </div>
            )}
            {load.phase === 'error' && (
              <div className="flex-1 flex items-center justify-center p-6">
                <div className="rounded-md border border-danger/40 bg-danger-soft/30 px-4 py-3 text-sm text-danger kr-body">
                  {load.message}
                </div>
              </div>
            )}
            {load.phase === 'ready' && (
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                spellCheck={false}
                className="flex-1 min-h-0 w-full resize-none bg-canvas-sunk px-5 py-4 mono text-sm text-ink leading-relaxed focus:outline-none border-0"
                aria-label={`${file.name} 본문`}
              />
            )}
          </div>

          {/* Footer */}
          <div className="flex-none border-t border-line-soft px-5 py-3 flex items-center gap-3">
            {jsonError && (
              <p className="flex-1 min-w-0 truncate text-xs text-danger kr-body">
                {jsonError}
              </p>
            )}
            {!jsonError && (
              <p className="flex-1 min-w-0 text-xs text-ink-faint kr-tight">
                {dirty ? '변경 사항이 있습니다.' : '변경 사항이 없습니다.'}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                if (canClose()) onClose();
              }}
              disabled={saving}
              className="px-4 py-2 rounded-md border border-line hover:border-line-hot text-sm text-ink-soft kr-tight disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!dirty || saving || load.phase !== 'ready'}
              className="px-4 py-2 rounded-md text-canvas font-semibold text-sm kr-tight disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background:
                  !dirty || saving || load.phase !== 'ready'
                    ? 'var(--color-line)'
                    : 'linear-gradient(180deg, var(--color-accent-hot), var(--color-accent))',
              }}
            >
              {saving ? '저장 중…' : '저장'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
