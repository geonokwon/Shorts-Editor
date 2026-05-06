interface PillOption<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
}

interface PillGroupProps<T extends string | number> {
  options: readonly PillOption<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}

/**
 * 가로 정렬 라디오 그룹 (pill 모양). 단일 선택만 지원.
 */
export default function PillGroup<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
}: PillGroupProps<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ${
              active
                ? 'bg-accent text-canvas border-accent'
                : 'bg-canvas-soft text-ink-soft border-line-soft hover:text-ink hover:border-line'
            }`}
            title={opt.hint}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
