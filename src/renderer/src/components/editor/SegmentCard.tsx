import { useCallback, useMemo, useState } from 'react';
import type { Segment } from '@shared/analysis';
import TimeInput from './TimeInput';
import { formatShortTimecode } from '../../lib/time-axis';

interface SegmentCardProps {
  index: number;
  total: number;
  segment: Segment;
  /** 원본 영상 길이 (초). TimeInput max 클램프용 */
  sourceDuration: number;
  /** 현재 영상 currentTime이 이 segment 안에 있는지 (시각 강조) */
  isPlaying: boolean;
  selected: boolean;
  onSelect: () => void;
  onUpdate: (patch: Partial<Segment>) => void;
  onPlayPreview: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  /** 마지막 남은 1개를 삭제 막기 위함 */
  canDelete: boolean;
}

/** 한 구간을 카드로 표시하고 편집. */
export default function SegmentCard({
  index,
  total,
  segment,
  sourceDuration,
  isPlaying,
  selected,
  onSelect,
  onUpdate,
  onPlayPreview,
  onMoveUp,
  onMoveDown,
  onDelete,
  canDelete,
}: SegmentCardProps) {
  const [reasonDraft, setReasonDraft] = useState(segment.reason);
  const [isEditingReason, setIsEditingReason] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const duration = Math.max(0, segment.end - segment.start);

  const commitReason = useCallback((): void => {
    setIsEditingReason(false);
    if (reasonDraft !== segment.reason) {
      onUpdate({ reason: reasonDraft });
    }
  }, [reasonDraft, segment.reason, onUpdate]);

  const handleStartChange = useCallback(
    (next: number): void => {
      // start가 end를 넘으면 end를 같이 밀기
      if (next >= segment.end) {
        onUpdate({ start: next, end: Math.min(sourceDuration, next + 0.1) });
      } else {
        onUpdate({ start: next });
      }
    },
    [segment.end, sourceDuration, onUpdate],
  );

  const handleEndChange = useCallback(
    (next: number): void => {
      if (next <= segment.start) {
        onUpdate({ end: Math.max(0.1, segment.start + 0.1) });
      } else {
        onUpdate({ end: next });
      }
    },
    [segment.start, onUpdate],
  );

  const cardClass = useMemo(() => {
    const base =
      'rounded-[var(--radius-card)] border bg-canvas-soft p-4 space-y-3 transition-colors';
    if (selected) return `${base} border-accent/60 shadow-[0_0_0_1px_var(--color-accent)]`;
    if (isPlaying) return `${base} border-cool/60`;
    return `${base} border-line-soft hover:border-line`;
  }, [selected, isPlaying]);

  return (
    <article
      className={cardClass}
      onClick={onSelect}
      role="group"
      aria-label={`구간 ${index + 1}`}
    >
      {/* 헤더 */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold ${
              selected || isPlaying
                ? 'bg-accent text-canvas'
                : 'bg-canvas-raised text-ink-soft'
            }`}
            aria-hidden
          >
            {index + 1}
          </span>
          <span className="text-sm font-semibold text-ink truncate">
            구간 {index + 1}
          </span>
          <span className="mono text-xs text-ink-faint tabular-nums whitespace-nowrap">
            {formatShortTimecode(duration)} 길이
          </span>
        </div>

        <div className="flex items-center gap-1 flex-none">
          <IconBtn
            label="구간 재생"
            onClick={(e) => {
              e.stopPropagation();
              onPlayPreview();
            }}
            tone="accent"
          >
            ▶
          </IconBtn>
          <IconBtn
            label="위로 이동"
            onClick={(e) => {
              e.stopPropagation();
              onMoveUp();
            }}
            disabled={index === 0}
          >
            ↑
          </IconBtn>
          <IconBtn
            label="아래로 이동"
            onClick={(e) => {
              e.stopPropagation();
              onMoveDown();
            }}
            disabled={index === total - 1}
          >
            ↓
          </IconBtn>
          <IconBtn
            label="삭제"
            onClick={(e) => {
              e.stopPropagation();
              if (!canDelete) return;
              setConfirmDelete(true);
            }}
            disabled={!canDelete}
            tone="danger"
          >
            ✕
          </IconBtn>
        </div>
      </header>

      {/* 시간 입력 */}
      <div
        className="grid grid-cols-2 gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <label className="space-y-1 block">
          <span className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
            시작 (원본 기준)
          </span>
          <TimeInput
            value={segment.start}
            onChange={handleStartChange}
            min={0}
            max={sourceDuration}
            ariaLabel={`구간 ${index + 1} 시작 시간`}
          />
        </label>
        <label className="space-y-1 block">
          <span className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
            종료 (원본 기준)
          </span>
          <TimeInput
            value={segment.end}
            onChange={handleEndChange}
            min={0}
            max={sourceDuration}
            ariaLabel={`구간 ${index + 1} 종료 시간`}
          />
        </label>
      </div>

      {/* AI 이유 */}
      <div
        className="rounded-md border border-line-soft bg-canvas px-3 py-2"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-[11px] uppercase tracking-wider text-ink-faint font-mono mb-1">
          선택 이유
        </p>
        {isEditingReason ? (
          <textarea
            value={reasonDraft}
            onChange={(e) => setReasonDraft(e.target.value)}
            onBlur={commitReason}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setReasonDraft(segment.reason);
                setIsEditingReason(false);
              }
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                commitReason();
              }
            }}
            autoFocus
            rows={2}
            className="w-full resize-none rounded-md bg-canvas border border-line-soft px-2 py-1 text-sm text-ink kr-body focus:border-accent/60 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsEditingReason(true);
            }}
            className="block w-full text-left text-sm text-ink-soft kr-body hover:text-ink"
            title="클릭해서 수정"
          >
            {segment.reason || (
              <span className="italic text-ink-faint">이유가 비어 있습니다 (클릭해 추가)</span>
            )}
          </button>
        )}
      </div>

      {/* 삭제 확인 인라인 */}
      {confirmDelete && (
        <div
          className="flex items-center justify-between gap-2 rounded-md border border-danger/40 bg-danger-soft/30 px-3 py-2"
          onClick={(e) => e.stopPropagation()}
          role="alertdialog"
          aria-label={`구간 ${index + 1} 삭제 확인`}
        >
          <p className="text-xs text-danger kr-body">정말 이 구간을 삭제할까요?</p>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-md border border-line-soft px-2.5 py-1 text-xs text-ink-soft hover:text-ink"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                onDelete();
              }}
              className="rounded-md bg-danger px-2.5 py-1 text-xs font-semibold text-canvas hover:bg-danger/90"
            >
              삭제
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

interface IconBtnProps {
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  tone?: 'accent' | 'danger' | 'default';
  children: React.ReactNode;
}

function IconBtn({ label, onClick, disabled, tone = 'default', children }: IconBtnProps) {
  const toneClass =
    tone === 'accent'
      ? 'text-accent hover:bg-accent/10'
      : tone === 'danger'
        ? 'text-ink-faint hover:text-danger hover:bg-danger/10'
        : 'text-ink-soft hover:text-ink hover:bg-canvas-raised';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-7 w-7 items-center justify-center rounded-md text-xs disabled:opacity-30 disabled:cursor-not-allowed transition-colors ${toneClass}`}
    >
      {children}
    </button>
  );
}
