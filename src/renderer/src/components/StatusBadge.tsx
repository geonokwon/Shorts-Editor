import type { ProjectStatus } from '@shared/types';
import { STATUS_META } from '../lib/status';

interface StatusBadgeProps {
  status: ProjectStatus;
  size?: 'sm' | 'md';
}

export default function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const meta = STATUS_META[status];
  const sizing = size === 'sm' ? 'text-[11px] px-2 py-0.5' : 'text-xs px-2.5 py-1';
  const showsPulse = status === 'analyzing' || status === 'processing';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${sizing} ${meta.bg} ${meta.text} ${meta.border}`}
    >
      {showsPulse && (
        <span className="relative inline-flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
        </span>
      )}
      {meta.label}
    </span>
  );
}
