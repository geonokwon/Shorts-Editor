import { useState } from 'react';
import Modal from '../Modal';

interface RestoreOriginalButtonProps {
  /** analysis.json이 있는지 (없으면 비활성) */
  hasAnalysis: boolean;
  /** 복원 동작. async/throws — 호출자가 토스트 처리. */
  onConfirm: () => Promise<void>;
}

/** "원본 복원" — analysis.json을 edit.json으로 다시 적용. 확인 모달 동반. */
export default function RestoreOriginalButton({
  hasAnalysis,
  onConfirm,
}: RestoreOriginalButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async (): Promise<void> => {
    setBusy(true);
    try {
      await onConfirm();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!hasAnalysis}
        className="rounded-md border border-line-soft px-3 py-1.5 text-sm text-ink-soft hover:text-ink hover:border-line disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        title={hasAnalysis ? 'AI 원본 분석으로 되돌리기' : '복원할 원본이 없습니다'}
      >
        원본 복원
      </button>

      <Modal
        open={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        ariaLabel="원본 복원 확인"
        maxWidthClass="max-w-md"
      >
        <div className="p-6 space-y-4">
          <h2 className="text-lg font-bold tracking-tight">
            원본 분석으로 되돌리시겠습니까?
          </h2>
          <p className="kr-body text-sm text-ink-soft">
            지금까지의 편집 내용이 사라지고 AI 원본 분석 결과로 되돌아갑니다.
            현재 작업본은 변경 이력(history)에 자동으로 보존되므로 나중에 다시
            불러올 수 있습니다.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={busy}
              className="rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:text-ink hover:border-line disabled:opacity-40 transition-colors"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={busy}
              className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-canvas hover:bg-accent-hot disabled:opacity-60 transition-colors"
            >
              {busy ? '복원 중…' : '원본으로 되돌리기'}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
