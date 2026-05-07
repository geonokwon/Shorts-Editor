import { useState, type KeyboardEvent } from 'react';

interface EmphasisChipsProps {
  value: string[];
  onChange: (next: string[]) => void;
  /** 자막 텍스트 (입력 자동완성 보조용. 미사용 OK) */
  subtitleText?: string;
}

/**
 * 자막 강조 단어 칩. 추가/제거 가능.
 * Enter 또는 "추가" 버튼으로 추가. 빈 문자열/중복은 무시.
 */
export default function EmphasisChips({
  value,
  onChange,
  subtitleText,
}: EmphasisChipsProps) {
  const [draft, setDraft] = useState('');

  const add = (): void => {
    const word = draft.trim();
    if (!word) return;
    if (value.includes(word)) {
      setDraft('');
      return;
    }
    onChange([...value, word]);
    setDraft('');
  };

  const remove = (word: string): void => {
    onChange(value.filter((w) => w !== word));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  };

  // 자막 텍스트 안에 들어있는 단어인지 시각 표시 (들어있으면 brass, 없으면 tone-down)
  const isInText = (word: string): boolean => {
    if (!subtitleText) return true;
    return subtitleText.includes(word);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {value.length === 0 && (
          <span className="text-xs text-ink-faint italic">강조할 단어가 없습니다</span>
        )}
        {value.map((word) => {
          const inText = isInText(word);
          return (
            <span
              key={word}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs ${
                inText
                  ? 'border-accent/40 bg-accent/10 text-accent'
                  : 'border-line bg-canvas-soft text-ink-soft'
              }`}
              title={inText ? '자막 텍스트에 포함됨' : '자막 텍스트에서 찾을 수 없음'}
            >
              <span className="font-medium">{word}</span>
              <button
                type="button"
                onClick={() => remove(word)}
                className="text-ink-faint hover:text-danger leading-none"
                aria-label={`${word} 강조 제거`}
              >
                ×
              </button>
            </span>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="강조할 단어 입력 후 Enter"
          className="flex-1 min-w-0 rounded-md border border-line-soft bg-canvas px-2.5 py-1 text-xs text-ink placeholder:text-ink-faint focus:border-accent/60 focus:outline-none"
          maxLength={20}
        />
        <button
          type="button"
          onClick={add}
          disabled={!draft.trim()}
          className="rounded-md border border-line-soft bg-canvas-soft px-2.5 py-1 text-xs text-ink-soft hover:text-ink hover:border-line disabled:opacity-40 transition-colors"
        >
          추가
        </button>
      </div>
    </div>
  );
}
