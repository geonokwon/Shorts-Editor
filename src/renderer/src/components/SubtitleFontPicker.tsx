import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { SystemFontsResult } from '@shared/system';
import { usePreferencesStore } from '../store/preferences';

/**
 * S7 설정의 "기본 자막 폰트" 섹션.
 * - 마운트 시 system.listFonts로 family 목록 캐시. 100+개 가능 → 검색 필터 제공.
 * - 사용자 선택 시 preferences에 family + (byFamily lookup) file 저장.
 * - family가 비면 "기본(Pretendard)" 상태로, file도 함께 undefined.
 *
 * 디자인 톤은 S7 다른 카드와 일치(brass-edge / canvas-soft / mono 라벨).
 */

type LoadState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'ready'; data: SystemFontsResult }
  | { phase: 'error'; message: string };

export default function SubtitleFontPicker(): ReactElement {
  const family = usePreferencesStore((s) => s.defaultSubtitleFontFamily);
  const setFont = usePreferencesStore((s) => s.setDefaultSubtitleFont);

  const [load, setLoad] = useState<LoadState>({ phase: 'idle' });
  const [filter, setFilter] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoad({ phase: 'loading' });
    (async () => {
      const sys = window.api?.system;
      if (!sys) {
        if (!cancelled) {
          setLoad({
            phase: 'error',
            message: '시스템 폰트 채널이 준비되지 않았습니다.',
          });
        }
        return;
      }
      const res = await sys.listFonts();
      if (cancelled) return;
      if (!res.success || !res.data) {
        setLoad({
          phase: 'error',
          message: res.error ?? '시스템 폰트를 불러올 수 없습니다.',
        });
        return;
      }
      setLoad({ phase: 'ready', data: res.data });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    if (load.phase !== 'ready') return [] as string[];
    const q = filter.trim().toLowerCase();
    if (!q) return load.data.families;
    return load.data.families.filter((f) => f.toLowerCase().includes(q));
  }, [load, filter]);

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>): void => {
    const value = e.target.value;
    if (!value) {
      setFont(undefined, undefined);
      return;
    }
    if (load.phase !== 'ready') return;
    const file = load.data.byFamily[value];
    setFont(value, file);
  };

  const isLoading = load.phase === 'loading' || load.phase === 'idle';
  const isError = load.phase === 'error';
  const isReady = load.phase === 'ready';

  // 현재 선택된 family가 목록 필터로 가려져 사라진 경우, value를 ''로 강제하면
  // "기본"으로 되돌리는 사이드이펙트가 생기므로 select value는 family 그대로 두고
  // filtered에 없을 때만 안내 옵션을 추가한다.
  const showCurrentOutsideFilter =
    isReady && family && !filtered.includes(family);

  return (
    <section className="brass-edge rounded-[var(--radius-card)] bg-canvas-soft p-6 space-y-4 card-rise delay-2">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs uppercase tracking-widest text-ink-faint mono">
          Subtitle Font
        </h2>
        <span className="text-xs mono text-ink-faint">
          {family ? '● 사용자 지정' : '○ 기본'}
        </span>
      </div>

      <p className="kr-body text-xs text-ink-faint">
        영상 처리 시 자막에 적용할 기본 폰트입니다. 비워두면 Pretendard가
        사용됩니다.
      </p>

      {/* 현재 설정 */}
      <div className="rounded-md bg-canvas-sunk border border-line-soft px-3 py-2.5 mono text-sm">
        {family ? (
          <span className="text-ink">{family}</span>
        ) : (
          <span className="text-ink-faint">기본 — Pretendard</span>
        )}
      </div>

      {/* 검색 + 드롭다운 */}
      <div className="space-y-2">
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="폰트 검색…"
          disabled={!isReady}
          className="w-full rounded-md bg-canvas-sunk border border-line px-3 py-2 mono text-xs focus:border-accent focus:outline-none disabled:opacity-50"
        />

        <select
          value={family ?? ''}
          onChange={handleChange}
          disabled={!isReady}
          className="w-full rounded-md bg-canvas-sunk border border-line px-3 py-2.5 kr-tight text-sm focus:border-accent focus:outline-none disabled:opacity-50"
        >
          <option value="">기본 — Pretendard</option>
          {showCurrentOutsideFilter && family && (
            <option value={family}>{family} (현재 설정)</option>
          )}
          {filtered.map((fam) => (
            <option key={fam} value={fam}>
              {fam}
            </option>
          ))}
        </select>

        <div className="flex items-center justify-between text-xs mono text-ink-faint min-h-[1.25em]">
          {isLoading && <span>폰트 목록 불러오는 중…</span>}
          {isError && (
            <span className="text-warn">
              {load.phase === 'error' ? load.message : ''}
            </span>
          )}
          {isReady && (
            <span>
              {filtered.length.toLocaleString()} / {load.data.families.length.toLocaleString()}개
            </span>
          )}
          {family && (
            <button
              type="button"
              onClick={() => setFont(undefined, undefined)}
              className="text-ink-soft hover:text-accent kr-tight"
            >
              기본으로
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
