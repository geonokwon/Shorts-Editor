import { useState, type ReactNode } from 'react';

/**
 * 접었다 펼 수 있는 카드형 패널.
 * - 헤더 자체가 토글 버튼 (좌측 title + 우측 chevron).
 * - preview 가 주어지면 닫혔을 때 헤더 우측(chevron 직전)에 미리보기 한 줄을 truncate 노출.
 * - 본문은 펼친 상태에서만 DOM에 들어감 (메모리/접근성 이점).
 *
 * S3Editor 좌측 컬럼에서 AI 영상 분석 / 사용자 지침 섹션 / 음성 전사·번역 등에 공통으로 사용.
 */
export interface CollapsiblePanelProps {
  title: string;
  defaultOpen?: boolean;
  /** 접힌 상태에서 헤더 옆에 미리보기 텍스트 (optional). max 60자 권장. */
  preview?: string;
  children: ReactNode;
}

export default function CollapsiblePanel({
  title,
  defaultOpen = false,
  preview,
  children,
}: CollapsiblePanelProps) {
  const [open, setOpen] = useState(defaultOpen);

  const truncatedPreview =
    preview && preview.length > 60 ? preview.slice(0, 60) + '…' : preview;

  return (
    <section className="rounded-[var(--radius-card)] border border-line-soft bg-canvas-soft overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-3 py-2 bg-canvas-soft/70 text-left hover:bg-canvas-raised/40 transition-colors"
      >
        <p className="flex-none text-[11px] uppercase tracking-widest text-ink-faint font-mono">
          {title}
        </p>
        {!open && truncatedPreview ? (
          <p className="min-w-0 flex-1 truncate text-xs text-ink-soft kr-tight text-right">
            {truncatedPreview}
          </p>
        ) : (
          <span className="flex-1" aria-hidden />
        )}
        <span
          aria-hidden
          className={`flex-none text-ink-faint transition-transform duration-150 ${
            open ? 'rotate-90' : ''
          }`}
        >
          ▶
        </span>
      </button>
      {open ? (
        <div className="border-t border-line-soft p-3 space-y-3 text-sm">
          {children}
        </div>
      ) : null}
    </section>
  );
}
