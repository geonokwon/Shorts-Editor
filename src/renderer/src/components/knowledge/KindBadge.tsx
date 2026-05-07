interface KindBadgeProps {
  kind: 'md' | 'json';
  size?: 'sm' | 'md';
}

/**
 * .md 는 brass accent, .json 은 cool blue. 작은 사각형 뱃지.
 */
export default function KindBadge({ kind, size = 'sm' }: KindBadgeProps) {
  const palette =
    kind === 'md'
      ? 'bg-accent/15 text-accent border-accent/30'
      : 'bg-cool/15 text-cool border-cool/30';
  const dim = size === 'sm' ? 'h-5 px-1.5 text-[10px]' : 'h-6 px-2 text-xs';
  return (
    <span
      className={`inline-flex items-center justify-center rounded border font-mono uppercase tracking-widest ${palette} ${dim}`}
      aria-label={`파일 종류 ${kind}`}
    >
      {kind}
    </span>
  );
}
