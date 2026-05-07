import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnalysisUsage } from '@shared/types';
import { humanizeRelative } from '../../lib/time';
import {
  SUBTITLE_FONT_SIZE_BOUNDS,
  usePreferencesStore,
} from '../../store/preferences';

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

/**
 * 글로벌 자막 폰트 디폴트 입력. localStorage 영속.
 * 자막마다 개별 fontSize 가 설정돼 있으면 그것이 우선 (이 값은 폴백).
 */
export function DefaultSubtitleFontControl() {
  const value = usePreferencesStore((s) => s.defaultSubtitleFontSize);
  const setValue = usePreferencesStore((s) => s.setDefaultSubtitleFontSize);
  // 입력 중에는 자유 편집 → blur/Enter 시 store 반영 (클램프 즉시 반영 방지)
  const [draft, setDraft] = useState<string>(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = (raw: string): void => {
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n)) {
      setValue(n);
    } else {
      setDraft(String(value));
    }
  };

  return (
    <label
      className="flex flex-none items-center gap-2 rounded-full border border-line-soft bg-canvas-soft px-3 py-1 text-xs text-ink-soft"
      title="새 자막과 폰트 미설정 자막에 적용되는 기본 크기. 자막마다 개별로 덮어쓸 수 있어요."
    >
      <span className="kr-tight">기본 자막 크기</span>
      <input
        type="number"
        inputMode="numeric"
        min={SUBTITLE_FONT_SIZE_BOUNDS.min}
        max={SUBTITLE_FONT_SIZE_BOUNDS.max}
        step={1}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          }
        }}
        className="w-14 rounded-md border border-line-soft bg-canvas px-2 py-0.5 text-right font-mono tabular-nums text-ink focus:border-accent focus:outline-none"
        aria-label="기본 자막 폰트 크기 (px)"
      />
      <span className="font-mono text-[10px] text-ink-faint">px</span>
    </label>
  );
}

interface UsageBadgeProps {
  usage: AnalysisUsage | undefined;
}

/**
 * Gemini 토큰 사용량 배지. usage가 없으면 렌더하지 않음.
 * 형식: gemini-2.5-flash · 12,345 토큰 (prompt 11,000 / output 1,345 · cached 500)
 */
export function UsageBadge({ usage }: UsageBadgeProps) {
  if (!usage) return null;
  const fmt = (n: number): string => n.toLocaleString('ko-KR');
  const cachedPart =
    usage.cachedTokens > 0 ? ` · cached ${fmt(usage.cachedTokens)}` : '';
  return (
    <div
      className="flex flex-none items-center gap-2 rounded-full border border-line-soft bg-canvas-soft px-3 py-1.5 text-[11px] text-ink-soft"
      title={`수신 시각: ${usage.receivedAt}`}
    >
      <span className="font-mono text-ink-faint">{usage.model}</span>
      <span className="text-ink-faint" aria-hidden>
        ·
      </span>
      <span className="font-mono tabular-nums text-ink">
        {fmt(usage.totalTokens)} 토큰
      </span>
      <span className="font-mono tabular-nums text-ink-faint">
        (prompt {fmt(usage.promptTokens)} / output {fmt(usage.candidatesTokens)}
        {cachedPart})
      </span>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
 * EditableProjectName
 *  - 평소: <h1>처럼 보이는 버튼 (호버 시 ✎ 힌트)
 *  - 클릭/포커스: 인라인 input 으로 전환 → Enter/blur 저장, Esc 취소
 *  - 백엔드: window.api.projects.rename 호출
 *  - 글자 수 100 제한 (서버 zod와 일치)
 * ───────────────────────────────────────────────────────────────── */

const PROJECT_NAME_MAX = 100;

interface EditableProjectNameProps {
  projectId: string;
  initialName: string;
  /** 저장 성공 시 부모에 알림 — 부모는 store/bundle 갱신 */
  onRenamed: (newName: string) => void;
  /** 토스트용 */
  onError: (msg: string) => void;
}

export function EditableProjectName({
  projectId,
  initialName,
  onRenamed,
  onError,
}: EditableProjectNameProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  // blur 핸들러가 저장 후 setEditing(false) 콜한 결과 다시 blur 트리거되는 걸 방지
  const skipBlurRef = useRef(false);

  // initialName 외부 변경(예: 다른 화면에서 갱신) 동기화 — 편집 중엔 건드리지 않음
  useEffect(() => {
    if (!editing) setDraft(initialName);
  }, [initialName, editing]);

  // 편집 모드 진입 시 포커스 + 전체 선택
  useLayoutEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const enterEdit = (): void => {
    if (saving) return;
    setDraft(initialName);
    setEditing(true);
  };

  const cancel = (): void => {
    skipBlurRef.current = true;
    setDraft(initialName);
    setEditing(false);
  };

  const commit = async (): Promise<void> => {
    const next = draft.trim();
    // 빈 문자열: 저장하지 않고 input 유지 (사용자에게 다시 입력 기회)
    if (next.length === 0) {
      inputRef.current?.focus();
      return;
    }
    // 변경 없음: 그냥 닫기
    if (next === initialName) {
      skipBlurRef.current = true;
      setEditing(false);
      return;
    }
    if (next.length > PROJECT_NAME_MAX) {
      onError(`프로젝트 이름은 ${PROJECT_NAME_MAX}자 이하여야 합니다.`);
      inputRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const res = await window.api.projects.rename(projectId, next);
      if (!res.success || !res.data) {
        onError(res.error ?? '프로젝트 이름을 변경할 수 없습니다.');
        // 편집 모드 유지
        return;
      }
      onRenamed(res.data.name);
      skipBlurRef.current = true;
      setEditing(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '알 수 없는 오류';
      onError(`프로젝트 이름 변경에 실패했습니다: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <div className="mt-0.5 flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          maxLength={PROJECT_NAME_MAX}
          disabled={saving}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void commit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
          onBlur={() => {
            if (skipBlurRef.current) {
              skipBlurRef.current = false;
              return;
            }
            void commit();
          }}
          aria-label="프로젝트 이름 편집"
          className="min-w-0 flex-1 rounded-md border border-accent bg-canvas px-2 py-0.5 text-2xl font-bold tracking-tight leading-tight text-ink focus:outline-none disabled:opacity-60"
        />
        {saving && (
          <span className="text-xs text-ink-faint kr-tight">저장 중…</span>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={enterEdit}
      title="클릭하여 프로젝트 이름 변경"
      className="group mt-0.5 flex items-center gap-2 max-w-full text-left rounded-md hover:bg-canvas-soft/60 px-1 -mx-1 py-0 transition-colors"
    >
      <h1 className="text-2xl font-bold tracking-tight truncate leading-tight">
        {initialName}
      </h1>
      <span
        aria-hidden
        className="text-sm text-ink-faint opacity-0 group-hover:opacity-100 transition-opacity"
      >
        ✎
      </span>
    </button>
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
