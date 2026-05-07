import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * 사용자 전역 환경설정 (프로젝트 무관, localStorage 영속).
 * - defaultSubtitleFontSize: 새 자막 / 폰트 미설정 자막 미리보기에서 사용할 기본 px.
 *   8~200 px 범위로 클램프. 자막마다 개별 fontSize override는 그대로 우선.
 *
 * 별도 스토어로 분리한 이유:
 * - editor.ts는 프로젝트 단위 휘발성 상태. preferences는 그와 라이프사이클이 다름.
 * - persist 미들웨어로 인한 초기 로드 비동기성을 editor 스토어와 분리해 단순화.
 */

const DEFAULT_FONT_SIZE = 32;
const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 200;

function clampFontSize(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_FONT_SIZE;
  return Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, Math.round(n)));
}

interface PreferencesState {
  defaultSubtitleFontSize: number;
  setDefaultSubtitleFontSize: (px: number) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      defaultSubtitleFontSize: DEFAULT_FONT_SIZE,
      setDefaultSubtitleFontSize: (px) =>
        set({ defaultSubtitleFontSize: clampFontSize(px) }),
    }),
    {
      name: 'shorts-editor:preferences',
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
);

export const SUBTITLE_FONT_SIZE_BOUNDS = {
  min: MIN_FONT_SIZE,
  max: MAX_FONT_SIZE,
  default: DEFAULT_FONT_SIZE,
} as const;
