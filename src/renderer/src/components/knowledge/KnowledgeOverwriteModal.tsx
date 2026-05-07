import Modal from '../Modal';

interface KnowledgeOverwriteModalProps {
  open: boolean;
  fileName: string | null;
  remainingCount: number;
  onCancel: () => void;
  onSkip: () => void;
  onOverwrite: () => void;
}

/**
 * 같은 이름의 파일이 이미 있을 때 덮어쓸지 확인.
 * 다중 업로드 중일 때 "이번 파일만 건너뛰기" 옵션 제공.
 */
export default function KnowledgeOverwriteModal({
  open,
  fileName,
  remainingCount,
  onCancel,
  onSkip,
  onOverwrite,
}: KnowledgeOverwriteModalProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      maxWidthClass="max-w-md"
      ariaLabel="파일 덮어쓰기 확인"
    >
      <div className="px-5 py-4 border-b border-line-soft">
        <h2 className="text-base font-semibold text-ink kr-tight">
          이미 같은 이름의 파일이 있어요
        </h2>
        <p className="mt-1.5 text-xs text-ink-faint mono truncate">
          {fileName ?? ''}
        </p>
        <p className="mt-2 text-sm text-ink-soft kr-body">
          덮어쓰면 기존 내용이 사라집니다. 어떻게 할까요?
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:justify-end gap-2 px-5 py-3 border-t border-line-soft">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-md border border-line hover:border-line-hot text-sm text-ink-soft kr-tight"
        >
          {remainingCount > 0 ? '모두 취소' : '취소'}
        </button>
        {remainingCount > 0 && (
          <button
            type="button"
            onClick={onSkip}
            className="px-4 py-2 rounded-md border border-line hover:border-accent hover:text-accent text-sm text-ink-soft kr-tight"
          >
            이 파일은 건너뛰기
          </button>
        )}
        <button
          type="button"
          onClick={onOverwrite}
          className="px-4 py-2 rounded-md text-canvas font-semibold text-sm kr-tight"
          style={{
            background:
              'linear-gradient(180deg, var(--color-accent-hot), var(--color-accent))',
          }}
        >
          덮어쓰기
        </button>
      </div>
    </Modal>
  );
}
