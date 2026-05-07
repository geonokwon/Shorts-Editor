import { useEffect, type ReactNode } from 'react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** "이 모달 닫아도 될지" 검사. 반환 false면 닫지 않음. dirty 가드용. */
  canClose?: () => boolean;
  /** Tailwind max-w 클래스 (예: max-w-md, max-w-3xl). 기본 max-w-lg. */
  maxWidthClass?: string;
  /** 본문 전체 높이 채우기 (편집기처럼). */
  fullHeight?: boolean;
  children: ReactNode;
  /** 접근성 — 모달 식별용. */
  ariaLabel: string;
}

/**
 * 단순 backdrop + 카드. ESC / backdrop 클릭으로 닫힘.
 * canClose로 dirty 상태 가드. 라이브러리 X.
 */
export default function Modal({
  open,
  onClose,
  canClose,
  maxWidthClass = 'max-w-lg',
  fullHeight = false,
  children,
  ariaLabel,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        if (canClose && !canClose()) return;
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, canClose]);

  // 모달 열려 있을 때 배경 스크롤 잠금
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="배경을 눌러 닫기"
        onClick={() => {
          if (canClose && !canClose()) return;
          onClose();
        }}
        className="absolute inset-0 bg-black/65 backdrop-blur-sm cursor-default"
      />
      {/* Card */}
      <div
        className={`relative z-50 w-full ${maxWidthClass} ${fullHeight ? 'h-[80vh]' : ''} card-rise brass-edge rounded-[var(--radius-card)] bg-canvas-soft flex flex-col overflow-hidden`}
      >
        {children}
      </div>
    </div>
  );
}
