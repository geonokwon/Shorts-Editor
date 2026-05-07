import { useCallback, useMemo } from 'react';
import type { Segment, Subtitle } from '@shared/analysis';
import TimeInput from './TimeInput';
import EmphasisChips from './EmphasisChips';
import PositionSelector from './PositionSelector';
import {
  formatShortTimecode,
  outputToOriginalTime,
} from '../../lib/time-axis';
import { usePreferencesStore } from '../../store/preferences';

interface SubtitleCardProps {
  index: number;
  total: number;
  subtitle: Subtitle;
  segments: Segment[];
  /** 출력 영상 총 길이 (초). TimeInput max 클램프용 */
  outputDuration: number;
  /** 활성 자막 표시 (현재 출력 시각이 자막 범위 안) */
  isActive: boolean;
  selected: boolean;
  onSelect: () => void;
  onUpdate: (patch: Partial<Subtitle>) => void;
  onPlayPreview: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}

const TEXT_RECOMMENDED_LIMIT = 12;
const TEXT_HARD_LIMIT = 50;

export default function SubtitleCard({
  index,
  total,
  subtitle,
  segments,
  outputDuration,
  isActive,
  selected,
  onSelect,
  onUpdate,
  onPlayPreview,
  onMoveUp,
  onMoveDown,
  onDelete,
}: SubtitleCardProps) {
  const duration = Math.max(0, subtitle.end - subtitle.start);
  const charCount = subtitle.text.length;
  const defaultFontSize = usePreferencesStore(
    (s) => s.defaultSubtitleFontSize,
  );

  // 보조 표기: 출력 시간 → 원본 시간 매핑
  const originalStart = useMemo(
    () => outputToOriginalTime(subtitle.start, segments),
    [subtitle.start, segments],
  );

  const handleStartChange = useCallback(
    (next: number): void => {
      if (next >= subtitle.end) {
        onUpdate({ start: next, end: Math.min(outputDuration, next + 0.1) });
      } else {
        onUpdate({ start: next });
      }
    },
    [subtitle.end, outputDuration, onUpdate],
  );

  const handleEndChange = useCallback(
    (next: number): void => {
      if (next <= subtitle.start) {
        onUpdate({ end: Math.max(0.1, subtitle.start + 0.1) });
      } else {
        onUpdate({ end: next });
      }
    },
    [subtitle.start, onUpdate],
  );

  const handleTextChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
      onUpdate({ text: e.target.value.slice(0, TEXT_HARD_LIMIT) });
    },
    [onUpdate],
  );

  const cardClass = useMemo(() => {
    const base =
      'rounded-[var(--radius-card)] border bg-canvas-soft p-4 space-y-3 transition-colors';
    if (selected) return `${base} border-accent/60 shadow-[0_0_0_1px_var(--color-accent)]`;
    if (isActive) return `${base} border-cool/60`;
    return `${base} border-line-soft hover:border-line`;
  }, [selected, isActive]);

  return (
    <article
      className={cardClass}
      onClick={onSelect}
      role="group"
      aria-label={`자막 ${index + 1}`}
    >
      {/* 헤더 */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold ${
              selected || isActive
                ? 'bg-accent text-canvas'
                : 'bg-canvas-raised text-ink-soft'
            }`}
            aria-hidden
          >
            {index + 1}
          </span>
          <span className="text-sm font-semibold text-ink truncate">
            자막 {index + 1}
          </span>
          <span className="mono text-xs text-ink-faint tabular-nums whitespace-nowrap">
            {formatShortTimecode(duration)} 길이
          </span>
        </div>

        <div className="flex items-center gap-1 flex-none">
          <IconBtn
            label="자막 위치로 재생"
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
              onDelete();
            }}
            tone="danger"
          >
            ✕
          </IconBtn>
        </div>
      </header>

      {/* 텍스트 */}
      <div onClick={(e) => e.stopPropagation()}>
        <label className="block space-y-1">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
              자막 텍스트
            </span>
            <span
              className={`mono text-[11px] tabular-nums ${
                charCount > TEXT_RECOMMENDED_LIMIT
                  ? 'text-warn'
                  : 'text-ink-faint'
              }`}
              title={`권장 ${TEXT_RECOMMENDED_LIMIT}자 / 최대 ${TEXT_HARD_LIMIT}자`}
            >
              {charCount} / {TEXT_RECOMMENDED_LIMIT}
            </span>
          </div>
          <textarea
            value={subtitle.text}
            onChange={handleTextChange}
            rows={2}
            placeholder="자막 텍스트를 입력해주세요"
            className="w-full resize-none rounded-md bg-canvas border border-line-soft px-2.5 py-1.5 text-sm text-ink kr-body focus:border-accent/60 focus:outline-none"
          />
        </label>
      </div>

      {/* 시간 */}
      <div className="grid grid-cols-2 gap-3" onClick={(e) => e.stopPropagation()}>
        <label className="space-y-1 block">
          <span className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
            시작 (출력 기준)
          </span>
          <TimeInput
            value={subtitle.start}
            onChange={handleStartChange}
            min={0}
            max={outputDuration > 0 ? outputDuration : undefined}
            ariaLabel={`자막 ${index + 1} 시작 시간`}
          />
          {originalStart !== null && (
            <span className="block text-[10px] text-ink-faint mono">
              원본 ≈ {formatShortTimecode(originalStart)}
            </span>
          )}
        </label>
        <label className="space-y-1 block">
          <span className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
            종료 (출력 기준)
          </span>
          <TimeInput
            value={subtitle.end}
            onChange={handleEndChange}
            min={0}
            max={outputDuration > 0 ? outputDuration : undefined}
            ariaLabel={`자막 ${index + 1} 종료 시간`}
          />
        </label>
      </div>

      {/* 강조 / 위치 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-1.5">
          <p className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
            강조 단어
          </p>
          <EmphasisChips
            value={subtitle.emphasis ?? []}
            onChange={(next) =>
              onUpdate({ emphasis: next.length > 0 ? next : undefined })
            }
            subtitleText={subtitle.text}
          />
        </div>
        <div className="space-y-1.5">
          <p className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
            위치 폴백 (X/Y 미설정 시)
          </p>
          <PositionSelector
            value={subtitle.position}
            onChange={(next) => onUpdate({ position: next })}
          />
        </div>
      </div>

      {/* 폰트 / 줄간격 / 좌표 (px) */}
      <div
        className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1"
        onClick={(e) => e.stopPropagation()}
      >
        <NumInput
          label="폰트 (px)"
          value={subtitle.fontSize}
          placeholder={`기본 ${defaultFontSize}`}
          min={8}
          max={200}
          step={1}
          onChange={(v) => onUpdate({ fontSize: v })}
        />
        <NumInput
          label="줄간격 (px)"
          value={subtitle.lineGap}
          placeholder="자동"
          min={0}
          max={200}
          step={1}
          onChange={(v) => onUpdate({ lineGap: v })}
        />
        <NumInput
          label="X (px)"
          value={subtitle.x}
          placeholder="가운데"
          min={0}
          max={4000}
          step={1}
          onChange={(v) => onUpdate({ x: v })}
        />
        <NumInput
          label="Y (px)"
          value={subtitle.y}
          placeholder="자동"
          min={0}
          max={4000}
          step={1}
          onChange={(v) => onUpdate({ y: v })}
        />
      </div>
      {(typeof subtitle.x === 'number' || typeof subtitle.y === 'number') && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onUpdate({ x: undefined, y: undefined });
          }}
          className="text-[11px] text-ink-faint hover:text-accent underline-offset-2 hover:underline"
        >
          좌표 초기화 → 위치 폴백 사용
        </button>
      )}
    </article>
  );
}

interface NumInputProps {
  label: string;
  value: number | undefined;
  placeholder: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (next: number | undefined) => void;
}

function NumInput({ label, value, placeholder, min, max, step, onChange }: NumInputProps) {
  return (
    <label className="space-y-1 block">
      <span className="text-[11px] uppercase tracking-wider text-ink-faint font-mono">
        {label}
      </span>
      <input
        type="number"
        value={value ?? ''}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') {
            onChange(undefined);
            return;
          }
          const n = Number.parseFloat(raw);
          if (!Number.isFinite(n)) return;
          let clamped = n;
          if (typeof min === 'number') clamped = Math.max(min, clamped);
          if (typeof max === 'number') clamped = Math.min(max, clamped);
          onChange(Math.round(clamped));
        }}
        className="w-full rounded-md bg-canvas border border-line-soft px-2 py-1 text-sm text-ink mono tabular-nums focus:border-accent/60 focus:outline-none"
      />
    </label>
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
