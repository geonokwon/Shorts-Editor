import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * 사용자 전역 환경설정 (프로젝트 무관, localStorage 영속).
 * - defaultSubtitleFontSize: 새 자막 / 폰트 미설정 자막 미리보기에서 사용할 기본 px.
 *   8~200 px 범위로 클램프. 자막마다 개별 fontSize override는 그대로 우선.
 * - defaultSubtitleFontFamily/File: 처리 시 ASS burn-in에 쓰일 기본 폰트.
 *   미지정이면 Pretendard 폴백. family/file은 항상 함께 갱신(불일치 방지).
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
  defaultSubtitleFontFamily?: string;
  defaultSubtitleFontFile?: string;
  setDefaultSubtitleFontSize: (px: number) => void;
  /**
   * family/file을 항상 한 쌍으로 설정. family를 비우면 file도 함께 비움 —
   * "기본(Pretendard)" 상태가 되어 main 측에서 폴백.
   */
  setDefaultSubtitleFont: (
    family: string | undefined,
    file: string | undefined,
  ) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      defaultSubtitleFontSize: DEFAULT_FONT_SIZE,
      defaultSubtitleFontFamily: undefined,
      defaultSubtitleFontFile: undefined,
      setDefaultSubtitleFontSize: (px) =>
        set({ defaultSubtitleFontSize: clampFontSize(px) }),
      setDefaultSubtitleFont: (family, file) => {
        const fam = family && family.trim() ? family : undefined;
        // family가 비면 file도 강제로 비움
        set({
          defaultSubtitleFontFamily: fam,
          defaultSubtitleFontFile: fam ? file : undefined,
        });
      },
    }),
    {
      name: 'shorts-editor:preferences',
      storage: createJSONStorage(() => localStorage),
      version: 2,
      migrate: (persisted, version) => {
        // v1 -> v2: 폰트 family/file 필드 추가 (undefined 기본). 기존 폰트크기 유지.
        if (version < 2) {
          const prev = (persisted ?? {}) as Partial<PreferencesState>;
          return {
            ...prev,
            defaultSubtitleFontFamily: undefined,
            defaultSubtitleFontFile: undefined,
          };
        }
        return persisted as PreferencesState;
      },
    },
  ),
);

export const SUBTITLE_FONT_SIZE_BOUNDS = {
  min: MIN_FONT_SIZE,
  max: MAX_FONT_SIZE,
  default: DEFAULT_FONT_SIZE,
} as const;
