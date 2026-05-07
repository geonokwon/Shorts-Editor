import { create } from 'zustand';
import type {
  AnalysisResult,
  EditDecision,
  ProjectBundle,
  Segment,
  Subtitle,
} from '@shared/types';
import { snapToDecisecond } from '../lib/time-axis';

/**
 * S3 편집기 상태.
 * - bundle: 백엔드에서 받은 메타+분석본+편집본 (분석본은 원본 복원용으로 보관)
 * - edit: 현재 작업본. 모든 mutator는 이 값을 변경하고 dirty=true로 표기.
 * - savePhase: idle / saving / saved / error — 자동 저장 인디케이터용
 *
 * 자동 저장 (debounce 1초)은 컴포넌트(useAutoSave 훅)에서 dirty/edit 변화를 관찰해
 * `window.api.projects.saveEdit`을 호출하고 결과를 markSaved/markSaveError로 반영한다.
 * 스토어 자체는 IPC를 직접 부르지 않음 (테스트/리팩터 용이).
 */

type SavePhase = 'idle' | 'saving' | 'saved' | 'error';

export type EditorTab = 'segments' | 'subtitles';

interface EditorState {
  /* ─── 식별/원본 ─── */
  projectId: string | null;
  bundle: ProjectBundle | null;

  /* ─── 작업본 ─── */
  edit: EditDecision | null;

  /* ─── UI 상태 ─── */
  currentTime: number; // 영상 currentTime (원본 영상 기준 초)
  isPlaying: boolean;
  selectedSegmentIndex: number | null;
  selectedSubtitleIndex: number | null;
  activeTab: EditorTab;

  /* ─── 저장 상태 ─── */
  dirty: boolean;
  savePhase: SavePhase;
  lastSavedAt: string | null;
  lastSaveError: string | null;

  /* ─── 라이프사이클 ─── */
  /** 새 프로젝트 번들 로드. 같은 프로젝트면 idempotent. */
  setBundle: (projectId: string, bundle: ProjectBundle) => void;
  reset: () => void;

  /* ─── 비디오 ─── */
  setCurrentTime: (t: number) => void;
  setIsPlaying: (b: boolean) => void;

  /* ─── 탭 / 선택 ─── */
  setActiveTab: (tab: EditorTab) => void;
  selectSegment: (index: number | null) => void;
  selectSubtitle: (index: number | null) => void;

  /* ─── 구간 mutator ─── */
  updateSegment: (index: number, patch: Partial<Segment>) => void;
  addSegment: (atTime?: number) => void;
  removeSegment: (index: number) => void;
  moveSegment: (from: number, to: number) => void;

  /* ─── 자막 mutator ─── */
  updateSubtitle: (index: number, patch: Partial<Subtitle>) => void;
  addSubtitle: (atOutputTime?: number) => void;
  removeSubtitle: (index: number) => void;
  moveSubtitle: (from: number, to: number) => void;

  /* ─── 원본 복원 (메모리상 즉시 반영. IPC 호출은 호출자) ─── */
  applyAnalysisAsEdit: (analysis: AnalysisResult) => void;

  /* ─── 저장 콜백 (useAutoSave에서 사용) ─── */
  markSaving: () => void;
  markSaved: (savedAt: string) => void;
  markSaveError: (message: string) => void;
}

function clone<T>(value: T): T {
  // structuredClone은 Electron 32+ 렌더러에서 사용 가능 (Chromium 130).
  return structuredClone(value);
}

function shiftItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to) return arr;
  if (from < 0 || from >= arr.length) return arr;
  if (to < 0 || to >= arr.length) return arr;
  const next = arr.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export const useEditorStore = create<EditorState>((set) => ({
  projectId: null,
  bundle: null,
  edit: null,

  currentTime: 0,
  isPlaying: false,
  selectedSegmentIndex: null,
  selectedSubtitleIndex: null,
  activeTab: 'segments',

  dirty: false,
  savePhase: 'idle',
  lastSavedAt: null,
  lastSaveError: null,

  setBundle: (projectId, bundle) => {
    // edit가 있으면 그것을 작업본으로 (이전 편집 이어서),
    // 없으면 analysis를 복사해 작업본으로 사용 (백엔드가 자동 시드해주지만 안전망).
    const seed = bundle.edit ?? bundle.analysis;
    set({
      projectId,
      bundle,
      edit: seed ? clone(seed) : null,
      currentTime: 0,
      isPlaying: false,
      selectedSegmentIndex: null,
      selectedSubtitleIndex: null,
      activeTab: 'segments',
      dirty: false,
      savePhase: 'idle',
      lastSavedAt: null,
      lastSaveError: null,
    });
  },

  reset: () =>
    set({
      projectId: null,
      bundle: null,
      edit: null,
      currentTime: 0,
      isPlaying: false,
      selectedSegmentIndex: null,
      selectedSubtitleIndex: null,
      activeTab: 'segments',
      dirty: false,
      savePhase: 'idle',
      lastSavedAt: null,
      lastSaveError: null,
    }),

  setCurrentTime: (t) =>
    set({ currentTime: Number.isFinite(t) && t >= 0 ? t : 0 }),
  setIsPlaying: (b) => set({ isPlaying: b }),

  setActiveTab: (tab) => set({ activeTab: tab }),
  selectSegment: (index) => set({ selectedSegmentIndex: index }),
  selectSubtitle: (index) => set({ selectedSubtitleIndex: index }),

  updateSegment: (index, patch) =>
    set((state) => {
      if (!state.edit) return state;
      const segments = state.edit.segments.slice();
      const current = segments[index];
      if (!current) return state;
      const next: Segment = {
        ...current,
        ...patch,
        start:
          patch.start !== undefined
            ? snapToDecisecond(Math.max(0, patch.start))
            : current.start,
        end:
          patch.end !== undefined
            ? snapToDecisecond(Math.max(0, patch.end))
            : current.end,
      };
      // start < end 보정
      if (next.end <= next.start) {
        next.end = snapToDecisecond(next.start + 0.1);
      }
      segments[index] = next;
      return {
        edit: { ...state.edit, segments },
        dirty: true,
      };
    }),

  addSegment: (atTime) =>
    set((state) => {
      if (!state.edit) return state;
      const sourceDur = state.bundle?.project.sourceDuration ?? 0;
      const start = snapToDecisecond(
        Math.max(0, Math.min(atTime ?? state.currentTime, Math.max(0, sourceDur - 1))),
      );
      const end = snapToDecisecond(
        sourceDur > 0 ? Math.min(start + 5, sourceDur) : start + 5,
      );
      const newSeg: Segment = {
        start,
        end: end > start ? end : start + 0.1,
        reason: '직접 추가한 구간',
      };
      const segments = [...state.edit.segments, newSeg];
      return {
        edit: { ...state.edit, segments },
        dirty: true,
        selectedSegmentIndex: segments.length - 1,
      };
    }),

  removeSegment: (index) =>
    set((state) => {
      if (!state.edit) return state;
      if (state.edit.segments.length <= 1) {
        // 최소 1개는 유지 (스키마 z.array().min(1))
        return state;
      }
      const segments = state.edit.segments.filter((_, i) => i !== index);
      return {
        edit: { ...state.edit, segments },
        dirty: true,
        selectedSegmentIndex: null,
      };
    }),

  moveSegment: (from, to) =>
    set((state) => {
      if (!state.edit) return state;
      const segments = shiftItem(state.edit.segments, from, to);
      if (segments === state.edit.segments) return state;
      return {
        edit: { ...state.edit, segments },
        dirty: true,
        selectedSegmentIndex: to,
      };
    }),

  updateSubtitle: (index, patch) =>
    set((state) => {
      if (!state.edit) return state;
      const subtitles = state.edit.subtitles.slice();
      const current = subtitles[index];
      if (!current) return state;
      const next: Subtitle = {
        ...current,
        ...patch,
        start:
          patch.start !== undefined
            ? snapToDecisecond(Math.max(0, patch.start))
            : current.start,
        end:
          patch.end !== undefined
            ? snapToDecisecond(Math.max(0, patch.end))
            : current.end,
      };
      if (next.end <= next.start) {
        next.end = snapToDecisecond(next.start + 0.1);
      }
      subtitles[index] = next;
      return {
        edit: { ...state.edit, subtitles },
        dirty: true,
      };
    }),

  addSubtitle: (atOutputTime) =>
    set((state) => {
      if (!state.edit) return state;
      const proposed = snapToDecisecond(Math.max(0, atOutputTime ?? 0));
      // 기존 자막과 겹치거나 경계에 닿으면 마지막 충돌 자막 종료 + 0.1초로 밀어준다.
      // (start == 다른 자막의 end 같은 모호한 경계 회피)
      const existing = state.edit.subtitles;
      let start = proposed;
      let bumped = true;
      while (bumped) {
        bumped = false;
        for (const s of existing) {
          if (start >= s.start && start <= s.end) {
            start = snapToDecisecond(s.end + 0.1);
            bumped = true;
            break;
          }
        }
      }
      const end = snapToDecisecond(start + 2);
      const newSub: Subtitle = {
        start,
        end,
        text: '새 자막',
        position: 'bottom',
      };
      const subtitles = [...existing, newSub];
      return {
        edit: { ...state.edit, subtitles },
        dirty: true,
        selectedSubtitleIndex: subtitles.length - 1,
      };
    }),

  removeSubtitle: (index) =>
    set((state) => {
      if (!state.edit) return state;
      const subtitles = state.edit.subtitles.filter((_, i) => i !== index);
      return {
        edit: { ...state.edit, subtitles },
        dirty: true,
        selectedSubtitleIndex: null,
      };
    }),

  moveSubtitle: (from, to) =>
    set((state) => {
      if (!state.edit) return state;
      const subtitles = shiftItem(state.edit.subtitles, from, to);
      if (subtitles === state.edit.subtitles) return state;
      return {
        edit: { ...state.edit, subtitles },
        dirty: true,
        selectedSubtitleIndex: to,
      };
    }),

  applyAnalysisAsEdit: (analysis) =>
    set({
      edit: clone(analysis),
      dirty: false,
      savePhase: 'saved',
      lastSavedAt: new Date().toISOString(),
      lastSaveError: null,
      selectedSegmentIndex: null,
      selectedSubtitleIndex: null,
    }),

  markSaving: () => set({ savePhase: 'saving', lastSaveError: null }),
  markSaved: (savedAt) =>
    set({
      savePhase: 'saved',
      lastSavedAt: savedAt,
      lastSaveError: null,
      dirty: false,
    }),
  markSaveError: (message) =>
    set({ savePhase: 'error', lastSaveError: message }),
}));
