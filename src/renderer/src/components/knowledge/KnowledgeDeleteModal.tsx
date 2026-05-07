import { useState } from 'react';
import type { KnowledgeFile } from '@shared/knowledge';
import Modal from '../Modal';

interface KnowledgeDeleteModalProps {
  open: boolean;
  /** 삭제 대상 파일들. 1개면 단일 모드, 2+ 면 다중 모드. */
  files: KnowledgeFile[];
  onClose: () => void;
  /** 삭제 결과 — 성공한 이름 / 실패한 이름. */
  onCompleted: (result: {
    deleted: string[];
    failed: { name: string; error: string }[];
  }) => void;
}

const PREVIEW_LIMIT = 3;

/**
 * 단일/다중 삭제 확인 모달.
 * 다중인 경우 순차 호출로 부분 성공 처리.
 */
export default function KnowledgeDeleteModal({
  open,
  files,
  onClose,
  onCompleted,
}: KnowledgeDeleteModalProps) {
  const [busy, setBusy] = useState(false);
  const isMultiple = files.length > 1;
  const previewFiles = files.slice(0, PREVIEW_LIMIT);
  const moreCount = Math.max(0, files.length - PREVIEW_LIMIT);

  async function handleConfirm() {
    setBusy(true);
    const deleted: string[] = [];
    const failed: { name: string; error: string }[] = [];
    for (const f of files) {
      const res = await window.api.knowledge.delete(f.name);
      if (res.success) {
        deleted.push(f.name);
      } else {
        failed.push({
          name: f.name,
          error: res.error ?? '알 수 없는 오류',
        });
      }
    }
    setBusy(false);
    onCompleted({ deleted, failed });
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      maxWidthClass="max-w-md"
      ariaLabel={isMultiple ? '여러 파일 삭제 확인' : '파일 삭제 확인'}
    >
      <div className="px-5 py-4 border-b border-line-soft">
        <h2 className="text-base font-semibold text-ink kr-tight">
          {isMultiple
            ? `선택한 ${files.length}개 파일을 삭제할까요?`
            : files[0]
              ? `"${files[0].name}" 파일을 삭제할까요?`
              : '삭제할까요?'}
        </h2>
        <p className="mt-1.5 text-xs text-ink-faint kr-body">
          삭제한 파일은 복구할 수 없습니다.
        </p>
      </div>

      {isMultiple && (
        <ul className="px-5 py-3 space-y-1 max-h-48 overflow-y-auto">
          {previewFiles.map((f) => (
            <li
              key={f.name}
              className="text-xs mono text-ink-soft truncate"
              title={f.name}
            >
              · {f.name}
            </li>
          ))}
          {moreCount > 0 && (
            <li className="text-xs text-ink-faint kr-tight">
              외 {moreCount}개
            </li>
          )}
        </ul>
      )}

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
          type="button"
          onClick={() => void handleConfirm()}
          disabled={busy || files.length === 0}
          className="px-4 py-2 rounded-md text-sm font-semibold kr-tight disabled:opacity-40 disabled:cursor-not-allowed bg-danger/15 border border-danger/40 text-danger hover:bg-danger/25"
        >
          {busy ? '삭제 중…' : isMultiple ? '모두 삭제' : '삭제'}
        </button>
      </div>
    </Modal>
  );
}
