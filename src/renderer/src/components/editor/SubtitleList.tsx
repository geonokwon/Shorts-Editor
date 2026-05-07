import { useCallback } from 'react';
import type { Subtitle } from '@shared/analysis';
import SubtitleCard from './SubtitleCard';
import { useEditorStore } from '../../store/editor';
import {
  originalToOutputTime,
  totalOutputDuration,
} from '../../lib/time-axis';

interface SubtitleListProps {
  /** 자막 ▶ 누를 때: 출력 시간 → 원본 시간으로 변환해서 영상 seek/playRange */
  onPlayPreview: (subtitle: Subtitle) => void;
  /** 카드 선택 시 영상도 해당 시점으로 (출력→원본 변환) */
  onSeekFromOutput: (outputTime: number) => void;
}

export default function SubtitleList({
  onPlayPreview,
  onSeekFromOutput,
}: SubtitleListProps) {
  const subtitles = useEditorStore((s) => s.edit?.subtitles ?? []);
  const segments = useEditorStore((s) => s.edit?.segments ?? []);
  const currentTime = useEditorStore((s) => s.currentTime);
  const selectedIndex = useEditorStore((s) => s.selectedSubtitleIndex);
  const select = useEditorStore((s) => s.selectSubtitle);
  const updateSubtitle = useEditorStore((s) => s.updateSubtitle);
  const moveSubtitle = useEditorStore((s) => s.moveSubtitle);
  const removeSubtitle = useEditorStore((s) => s.removeSubtitle);
  const addSubtitle = useEditorStore((s) => s.addSubtitle);

  const outputDuration = totalOutputDuration(segments);

  // 영상 currentTime(원본 기준) → 출력 시간으로 환산해서, 활성 자막 판별
  const currentOutputTime = originalToOutputTime(currentTime, segments);

  const handleSelect = useCallback(
    (idx: number, sub: Subtitle): void => {
      select(idx);
      onSeekFromOutput(sub.start);
    },
    [select, onSeekFromOutput],
  );

  // 새 자막 추가: 현재 출력 시각에서 시작
  const handleAdd = useCallback((): void => {
    const startAt =
      currentOutputTime !== null
        ? Math.min(currentOutputTime, Math.max(0, outputDuration - 2))
        : 0;
    addSubtitle(startAt);
  }, [addSubtitle, currentOutputTime, outputDuration]);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <p className="text-xs uppercase tracking-widest text-ink-faint font-mono">
          {subtitles.length}개 자막 · 출력 길이 ≈ {formatSec(outputDuration)}
        </p>
        <p className="text-[11px] text-ink-faint">
          시간은 <span className="font-semibold">출력 영상 기준</span>입니다
        </p>
      </div>

      {subtitles.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-canvas-soft/40 px-4 py-8 text-center text-sm text-ink-faint">
          아직 자막이 없습니다. 아래 버튼으로 추가해주세요.
        </div>
      ) : (
        <ul className="space-y-2">
          {subtitles.map((sub, idx) => {
            const active =
              currentOutputTime !== null &&
              currentOutputTime >= sub.start &&
              currentOutputTime <= sub.end;
            return (
              <li key={idx} className="card-rise">
                <SubtitleCard
                  index={idx}
                  total={subtitles.length}
                  subtitle={sub}
                  segments={segments}
                  outputDuration={outputDuration}
                  isActive={active}
                  selected={selectedIndex === idx}
                  onSelect={() => handleSelect(idx, sub)}
                  onUpdate={(patch) => updateSubtitle(idx, patch)}
                  onPlayPreview={() => onPlayPreview(sub)}
                  onMoveUp={() => moveSubtitle(idx, idx - 1)}
                  onMoveDown={() => moveSubtitle(idx, idx + 1)}
                  onDelete={() => removeSubtitle(idx)}
                />
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        onClick={handleAdd}
        disabled={outputDuration <= 0}
        className="w-full rounded-md border border-dashed border-line bg-canvas-soft/50 px-4 py-3 text-sm text-ink-soft hover:border-accent/60 hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        title={outputDuration <= 0 ? '구간이 있어야 자막을 추가할 수 있습니다' : undefined}
      >
        ＋ 새 자막 추가
      </button>
    </div>
  );
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0초';
  const totalSec = Math.round(sec * 10) / 10;
  const m = Math.floor(totalSec / 60);
  const s = totalSec - m * 60;
  if (m > 0) return `${m}분 ${s.toFixed(1)}초`;
  return `${s.toFixed(1)}초`;
}
