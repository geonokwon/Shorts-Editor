import { useEffect, useState, type KeyboardEvent } from 'react';
import {
  formatShortTimecode,
  parseTimecode,
  snapToDecisecond,
} from '../../lib/time-axis';

interface TimeInputProps {
  /** 현재 값 (초) */
  value: number;
  /** 변경 시 호출. 검증된 초 단위 숫자. */
  onChange: (next: number) => void;
  /** 허용 최솟값 (초). 기본 0. */
  min?: number;
  /** 허용 최댓값 (초). 미지정 시 무제한. */
  max?: number;
  /** ◄ ► 한 번 클릭 시 이동량 (초). 기본 0.1초. */
  step?: number;
  /** 접근성 라벨 (예: "구간 시작 시간") */
  ariaLabel: string;
  /** 추가 스타일 클래스 */
  className?: string;
  /** 비활성화 */
  disabled?: boolean;
}

const STEP_DEFAULT = 0.1;

/**
 * MM:SS.s 형태로 입력/표시되는 시간 입력 컴포넌트.
 * 좌측 ◄ / 우측 ► 버튼으로 0.1초 단위 미세 조정.
 * 직접 입력은 blur 또는 Enter 시점에 검증되고, 실패 시 빨간 보더 + 즉시 복구.
 */
export default function TimeInput({
  value,
  onChange,
  min = 0,
  max,
  step = STEP_DEFAULT,
  ariaLabel,
  className = '',
  disabled = false,
}: TimeInputProps) {
  const [draft, setDraft] = useState<string>(() => formatShortTimecode(value));
  const [invalid, setInvalid] = useState(false);

  // 외부에서 value가 바뀌면 draft 동기화 (포커스 안 받았을 때만 자연스러움)
  useEffect(() => {
    setDraft(formatShortTimecode(value));
    setInvalid(false);
  }, [value]);

  const commit = (raw: string): void => {
    const parsed = parseTimecode(raw);
    if (parsed === null) {
      setInvalid(true);
      // 0.6초 후 자동 복구
      window.setTimeout(() => {
        setDraft(formatShortTimecode(value));
        setInvalid(false);
      }, 600);
      return;
    }
    const clamped =
      max !== undefined ? Math.min(max, Math.max(min, parsed)) : Math.max(min, parsed);
    const snapped = snapToDecisecond(clamped);
    setInvalid(false);
    setDraft(formatShortTimecode(snapped));
    if (snapped !== value) onChange(snapped);
  };

  const adjust = (delta: number): void => {
    const nextRaw = value + delta;
    const clamped =
      max !== undefined ? Math.min(max, Math.max(min, nextRaw)) : Math.max(min, nextRaw);
    onChange(snapToDecisecond(clamped));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setDraft(formatShortTimecode(value));
      setInvalid(false);
      e.currentTarget.blur();
    }
  };

  return (
    <div
      className={`inline-flex items-stretch rounded-md border ${
        invalid ? 'border-danger/70' : 'border-line-soft'
      } bg-canvas overflow-hidden ${className}`}
    >
      <button
        type="button"
        onClick={() => adjust(-step)}
        disabled={disabled || value <= min}
        className="px-2 text-ink-soft hover:text-accent hover:bg-canvas-soft disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        aria-label={`${ariaLabel} ${step}초 감소`}
        title={`-${step}s`}
      >
        ◄
      </button>
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={onKeyDown}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        className={`mono w-20 bg-transparent text-center text-sm tabular-nums focus:outline-none ${
          invalid ? 'text-danger' : 'text-ink'
        }`}
      />
      <button
        type="button"
        onClick={() => adjust(step)}
        disabled={disabled || (max !== undefined && value >= max)}
        className="px-2 text-ink-soft hover:text-accent hover:bg-canvas-soft disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        aria-label={`${ariaLabel} ${step}초 증가`}
        title={`+${step}s`}
      >
        ►
      </button>
    </div>
  );
}
