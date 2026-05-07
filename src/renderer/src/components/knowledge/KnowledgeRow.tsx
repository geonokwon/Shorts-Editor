import type { KnowledgeFile } from '@shared/knowledge';
import { formatBytes, humanizeRelative } from '../../lib/time';
import KindBadge from './KindBadge';

interface KnowledgeRowProps {
  file: KnowledgeFile;
  selected: boolean;
  busy: boolean;
  staggerIndex: number;
  onToggleSelect: (name: string) => void;
  onOpen: (file: KnowledgeFile) => void;
  onRename: (file: KnowledgeFile) => void;
  onDelete: (file: KnowledgeFile) => void;
}

/**
 * 파일 한 줄. 체크박스 + 종류 뱃지 + 파일명 + 크기 + 수정 시각 + 액션 버튼.
 * 행 자체 클릭 시 미리보기 모달 오픈. 액션 버튼은 stopPropagation으로 분리.
 */
export default function KnowledgeRow({
  file,
  selected,
  busy,
  staggerIndex,
  onToggleSelect,
  onOpen,
  onRename,
  onDelete,
}: KnowledgeRowProps) {
  const delayClass =
    staggerIndex === 0
      ? ''
      : staggerIndex === 1
        ? 'delay-1'
        : staggerIndex === 2
          ? 'delay-2'
          : staggerIndex === 3
            ? 'delay-3'
            : staggerIndex === 4
              ? 'delay-4'
              : 'delay-5';

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget) return; // 자식 요소 키 입력은 무시
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen(file);
    }
  };

  return (
    <li className={`card-rise ${delayClass}`}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(file)}
        onKeyDown={handleRowKeyDown}
        className={`group flex items-center gap-4 rounded-lg border bg-canvas-soft px-4 py-3 transition-colors cursor-pointer ${
          selected
            ? 'border-accent/60 bg-accent/5'
            : 'border-line-soft hover:border-line hover:bg-canvas-raised'
        }`}
      >
        {/* 체크박스 — 행 클릭 이벤트와 분리 */}
        <label
          className="flex-none flex h-5 w-5 items-center justify-center cursor-pointer"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(file.name)}
            className="h-4 w-4 accent-amber-500 cursor-pointer"
            aria-label={`${file.name} 선택`}
          />
        </label>

        {/* 본문 (시각용, click은 부모가 처리) */}
        <div className="flex flex-1 items-center gap-3 min-w-0 pointer-events-none">
          <KindBadge kind={file.kind} />
          <span
            className="truncate font-mono text-sm text-ink group-hover:text-accent transition-colors"
            title={file.name}
          >
            {file.name}
          </span>
          <span className="hidden sm:inline text-[11px] text-ink-faint mono">
            {formatBytes(file.size)}
          </span>
          <span className="ml-auto hidden md:inline text-[11px] text-ink-faint kr-tight">
            {humanizeRelative(file.modifiedAt)}
          </span>
        </div>

        {/* 액션 — stopPropagation */}
        <div
          className="flex-none flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onRename(file)}
            disabled={busy}
            className="rounded-md border border-transparent px-2 py-1 text-xs text-ink-faint hover:border-line hover:text-ink kr-tight disabled:opacity-40 transition-colors"
            aria-label={`${file.name} 이름 변경`}
          >
            이름 변경
          </button>
          <button
            type="button"
            onClick={() => onDelete(file)}
            disabled={busy}
            className="rounded-md border border-transparent px-2 py-1 text-xs text-ink-faint hover:border-danger/40 hover:text-danger disabled:opacity-40 transition-colors"
            aria-label={`${file.name} 삭제`}
          >
            ✕
          </button>
        </div>
      </div>
    </li>
  );
}
