import PillGroup from '../PillGroup';
import type { Subtitle } from '@shared/analysis';

type Position = Subtitle['position'];

interface PositionSelectorProps {
  value: Position;
  onChange: (next: Position) => void;
}

const OPTIONS: ReadonlyArray<{ value: Position; label: string; hint: string }> = [
  { value: 'top', label: '상단', hint: '화면 위쪽' },
  { value: 'center', label: '중앙', hint: '화면 가운데' },
  { value: 'bottom', label: '하단', hint: '화면 아래쪽' },
];

/** 자막 위치 선택 (top/center/bottom) — PillGroup 래퍼 */
export default function PositionSelector({ value, onChange }: PositionSelectorProps) {
  return (
    <PillGroup<Position>
      options={OPTIONS}
      value={value}
      onChange={onChange}
      ariaLabel="자막 위치"
    />
  );
}
