import { Link } from 'react-router-dom';
import { humanizeRelative } from '../../lib/time';

/**
 * S3Editor 하위 chrome 모음:
 * - TabSwitcher: 구간/자막 탭 전환
 * - SaveIndicator: 우상단 자동 저장 상태 칩
 * - ActionBar: 하단 sticky 액션 바 (← 목록 / 처리 시작)
 *
 * 한 컴포넌트가 큰 화면이라 chrome만 분리. 비즈니스 로직 없음.
 */

type EditorTab = 'segments' | 'subtitles';

interface TabSwitcherProps {
  active: EditorTab;
  onChange: (tab: EditorTab) => void;
  segmentsCount: number;
  subtitlesCount: number;
}

export function TabSwitcher({
  active,
  onChange,
  segmentsCount,
  subtitlesCount,
}: TabSwitcherProps) {
  return (
    <div
      role="tablist"
      aria-label="편집 영역"
      className="inline-flex items-center gap-1 rounded-lg border border-line-soft bg-canvas-soft p-1"
    >
      <TabBtn
        active={active === 'segments'}
        onClick={() => onChange('segments')}
        label="구간"
        count={segmentsCount}
      />
      <TabBtn
        active={active === 'subtitles'}
        onClick={() => onChange('subtitles')}
        label="자막"
        count={subtitlesCount}
      />
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
        active
          ? 'bg-accent text-canvas'
          : 'text-ink-soft hover:text-ink hover:bg-canvas-raised'
      }`}
    >
      {label}{' '}
      <span
        className={`ml-1 mono tabular-nums ${
          active ? 'text-canvas/70' : 'text-ink-faint'
        }`}
      >
        {count}
      </span>
    </button>
  );
}

interface SaveIndicatorProps {
  savePhase: 'idle' | 'saving' | 'saved' | 'error';
  dirty: boolean;
  lastSavedAt: string | null;
  lastSaveError: string | null;
}

export function SaveIndicator({
  savePhase,
  dirty,
  lastSavedAt,
  lastSaveError,
}: SaveIndicatorProps) {
  let label: string;
  let tone: 'idle' | 'pending' | 'ok' | 'err' = 'idle';

  if (savePhase === 'saving') {
    label = '저장 중…';
    tone = 'pending';
  } else if (savePhase === 'error') {
    label = lastSaveError ? `저장 실패: ${lastSaveError}` : '저장 실패';
    tone = 'err';
  } else if (dirty) {
    label = '변경됨 (곧 자동 저장)';
    tone = 'pending';
  } else if (lastSavedAt) {
    label = `자동 저장 · ${humanizeRelative(lastSavedAt)}`;
    tone = 'ok';
  } else {
    label = '변경 없음';
    tone = 'idle';
  }

  const dotClass =
    tone === 'pending'
      ? 'bg-cool animate-pulse'
      : tone === 'ok'
        ? 'bg-accent'
        : tone === 'err'
          ? 'bg-danger'
          : 'bg-line';

  return (
    <div
      className="flex flex-none items-center gap-2 rounded-full border border-line-soft bg-canvas-soft px-3 py-1.5 text-xs text-ink-soft"
      title={lastSaveError ?? undefined}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden />
      <span className="kr-tight max-w-[28ch] truncate">{label}</span>
    </div>
  );
}

interface ActionBarProps {
  dirty: boolean;
  navigating: boolean;
  onStartProcess: () => void;
}

export function ActionBar({ dirty, navigating, onStartProcess }: ActionBarProps) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-line-soft bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-6 py-3">
        <Link
          to="/projects"
          className="rounded-md border border-line-soft px-3 py-1.5 text-sm text-ink-soft hover:text-ink hover:border-line transition-colors"
        >
          ← 목록
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onStartProcess}
            disabled={navigating}
            className="inline-flex items-center gap-2 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-canvas hover:bg-accent-hot disabled:opacity-60 transition-colors"
          >
            <span aria-hidden>🚀</span>
            {navigating
              ? '저장 후 이동 중…'
              : dirty
                ? '저장하고 처리 시작'
                : '처리 시작'}
          </button>
        </div>
      </div>
    </div>
  );
}
