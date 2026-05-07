import { useCallback } from 'react';
import type { Segment } from '@shared/analysis';
import SegmentCard from './SegmentCard';
import { useEditorStore } from '../../store/editor';

interface SegmentListProps {
  sourceDuration: number;
  /** 구간 ▶ 누를 때 호출. VideoPreview의 playRange로 위임. */
  onPlayPreview: (segment: Segment) => void;
  /** 카드 클릭 시 영상 seek. */
  onSeek: (originalTime: number) => void;
}

export default function SegmentList({
  sourceDuration,
  onPlayPreview,
  onSeek,
}: SegmentListProps) {
  const segments = useEditorStore((s) => s.edit?.segments ?? []);
  const currentTime = useEditorStore((s) => s.currentTime);
  const selectedIndex = useEditorStore((s) => s.selectedSegmentIndex);
  const select = useEditorStore((s) => s.selectSegment);
  const updateSegment = useEditorStore((s) => s.updateSegment);
  const moveSegment = useEditorStore((s) => s.moveSegment);
  const removeSegment = useEditorStore((s) => s.removeSegment);
  const addSegment = useEditorStore((s) => s.addSegment);

  const handleSelect = useCallback(
    (idx: number, seg: Segment): void => {
      select(idx);
      onSeek(seg.start);
    },
    [select, onSeek],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <p className="text-xs uppercase tracking-widest text-ink-faint font-mono">
          {segments.length}개 구간
        </p>
        <p className="text-[11px] text-ink-faint">
          최소 1개 · 최대 10개 (스키마 기준)
        </p>
      </div>

      {segments.length === 0 ? (
        <EmptyHint kind="segment" />
      ) : (
        <ul className="space-y-2">
          {segments.map((seg, idx) => {
            const inSegment =
              currentTime >= seg.start && currentTime <= seg.end;
            return (
              <li key={idx} className="card-rise">
                <SegmentCard
                  index={idx}
                  total={segments.length}
                  segment={seg}
                  sourceDuration={sourceDuration}
                  isPlaying={inSegment}
                  selected={selectedIndex === idx}
                  onSelect={() => handleSelect(idx, seg)}
                  onUpdate={(patch) => updateSegment(idx, patch)}
                  onPlayPreview={() => onPlayPreview(seg)}
                  onMoveUp={() => moveSegment(idx, idx - 1)}
                  onMoveDown={() => moveSegment(idx, idx + 1)}
                  onDelete={() => removeSegment(idx)}
                  canDelete={segments.length > 1}
                />
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        onClick={() => addSegment()}
        disabled={segments.length >= 10}
        className="w-full rounded-md border border-dashed border-line bg-canvas-soft/50 px-4 py-3 text-sm text-ink-soft hover:border-accent/60 hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        ＋ 새 구간 추가 (현재 재생 위치 기준)
      </button>
    </div>
  );
}

function EmptyHint({ kind }: { kind: 'segment' | 'subtitle' }) {
  return (
    <div className="rounded-lg border border-dashed border-line bg-canvas-soft/40 px-4 py-8 text-center text-sm text-ink-faint">
      {kind === 'segment'
        ? '아직 구간이 없습니다. 아래 버튼으로 추가해주세요.'
        : '아직 자막이 없습니다. 아래 버튼으로 추가해주세요.'}
    </div>
  );
}
