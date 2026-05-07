import { useEffect, useMemo, useState } from 'react';
import type { KnowledgeFile } from '@shared/knowledge';
import Modal from '../Modal';
import { detectKind, validateKnowledgeName } from '../../lib/knowledge';

interface KnowledgeRenameModalProps {
  open: boolean;
  file: KnowledgeFile | null;
  onClose: () => void;
  onRenamed: (next: KnowledgeFile) => void;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

/**
 * 파일명 변경 prompt 모달. 확장자 유지를 권장(필수는 아님 — 백엔드가 .md/.json만 허용).
 */
export default function KnowledgeRenameModal({
  open,
  file,
  onClose,
  onRenamed,
  onError,
  onSuccess,
}: KnowledgeRenameModalProps) {
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && file) {
      setNext(file.name);
      setError(null);
    } else {
      setNext('');
      setError(null);
    }
  }, [open, file]);

  const validation = useMemo(() => validateKnowledgeName(next), [next]);
  const sameAsBefore = file ? next.trim() === file.name : false;
  const extChanged =
    file && validation.ok ? detectKind(next.trim()) !== file.kind : false;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    if (sameAsBefore) {
      onClose();
      return;
    }
    if (!validation.ok) {
      setError(validation.reason ?? '파일명이 올바르지 않습니다.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await window.api.knowledge.rename(file.name, next.trim());
    setBusy(false);
    if (!res.success || !res.data) {
      onError(`이름 변경에 실패했습니다: ${res.error ?? '알 수 없는 오류'}`);
      return;
    }
    onSuccess(`"${file.name}" → "${res.data.name}" 으로 변경했습니다.`);
    onRenamed(res.data);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-md"
      ariaLabel="이름 변경"
    >
      {file && (
        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="px-5 py-4 border-b border-line-soft">
            <h2 className="text-base font-semibold text-ink kr-tight">
              파일 이름 변경
            </h2>
            <p className="mt-1 text-xs text-ink-faint mono truncate">
              {file.name}
            </p>
          </div>

          <div className="px-5 py-4 space-y-3">
            <label
              htmlFor="rename-input"
              className="block text-xs uppercase tracking-widest text-ink-faint mono"
            >
              New name
            </label>
            <input
              id="rename-input"
              type="text"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoFocus
              spellCheck={false}
              disabled={busy}
              className="w-full rounded-md bg-canvas-sunk border border-line px-3 py-2.5 mono text-sm text-ink focus:border-accent focus:outline-none disabled:opacity-50"
            />
            {extChanged && validation.ok && (
              <p className="text-xs text-warn kr-body">
                확장자가 바뀌어요. .md / .json 사이만 변경 가능합니다.
              </p>
            )}
            {error && (
              <p className="text-xs text-danger kr-body">{error}</p>
            )}
            {!error && !validation.ok && next.trim().length > 0 && (
              <p className="text-xs text-danger kr-body">{validation.reason}</p>
            )}
          </div>

          <div className="flex justify-end gap-2 px-5 py-3 border-t border-line-soft">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-md border border-line hover:border-line-hot text-sm text-ink-soft kr-tight disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={busy || !validation.ok || sameAsBefore}
              className="px-4 py-2 rounded-md text-canvas font-semibold text-sm kr-tight disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background:
                  busy || !validation.ok || sameAsBefore
                    ? 'var(--color-line)'
                    : 'linear-gradient(180deg, var(--color-accent-hot), var(--color-accent))',
              }}
            >
              {busy ? '변경 중…' : '변경'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
