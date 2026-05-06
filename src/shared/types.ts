import { z } from 'zod';

export interface IpcResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface PingResult {
  message: string;
  timestamp: number;
}

export interface AppApi {
  ping: () => Promise<IpcResponse<PingResult>>;
}

/**
 * 렌더러의 window.api 형태. 도메인별로 모듈에서 확장된 합성 타입을
 * `src/preload/index.ts`가 만들어 노출함. 개별 도메인 타입(ProjectsApi 등)은
 * 자체 모듈(`@shared/projects`)에서 정의.
 */
export interface ElectronApi {
  app: AppApi;
}

// ============================================================================
// 도메인 타입 + zod 스키마 — 03_데이터스키마.md 기반
// ============================================================================

/** 사용자 옵션 */
export const ShortsOptionsSchema = z.object({
  targetDuration: z.union([z.literal(15), z.literal(30), z.literal(60)]),
  tone: z.enum(['funny', 'serious', 'emotional', 'informative']),
  targetAudience: z.enum(['teens', 'twenties', 'thirties_plus', 'all']),
  hookStrength: z.enum(['strong', 'medium', 'soft']),
  subtitleStyle: z.enum(['karaoke', 'simple', 'highlight']),
  maxSegments: z.number().int().min(1).max(5),
  excludeKeywords: z.array(z.string()).optional(),
});
export type ShortsOptions = z.infer<typeof ShortsOptionsSchema>;

/** AI 분석 결과 — segments는 원본 영상 기준, subtitles는 출력 영상 기준 시간 (G-601) */
export const SegmentSchema = z
  .object({
    start: z.number().min(0),
    end: z.number().min(0),
    reason: z.string(),
  })
  .refine((s) => s.end > s.start, '종료 시간이 시작보다 커야 합니다.');
export type Segment = z.infer<typeof SegmentSchema>;

export const SubtitleSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string().min(1).max(50),
  emphasis: z.array(z.string()).optional(),
  position: z.enum(['top', 'center', 'bottom']),
});
export type Subtitle = z.infer<typeof SubtitleSchema>;

export const AnalysisResultSchema = z.object({
  title: z.string().min(1).max(30),
  hook: z.string(),
  segments: z.array(SegmentSchema).min(1).max(10),
  subtitles: z.array(SubtitleSchema),
  music_mood: z.enum(['upbeat', 'calm', 'dramatic', 'none']),
});
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

/** 사용자 편집본은 분석 결과와 동일 형태 (불변 analysis.json + mutable edit.json) */
export const EditDecisionSchema = AnalysisResultSchema;
export type EditDecision = AnalysisResult;

/** 프로젝트 메타 */
export const ProjectStatusSchema = z.enum([
  'created',
  'analyzing',
  'analyzed',
  'editing',
  'processing',
  'completed',
  'failed',
]);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const ProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sourceVideo: z.string().min(1),
  sourceDuration: z.number().min(0),
  options: ShortsOptionsSchema,
  status: ProjectStatusSchema,
  analysisCost: z.number().optional(),
  outputPath: z.string().optional(),
  errorMessage: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Project = z.infer<typeof ProjectSchema>;

/** History 스냅샷 — `history/edit-{ISO}.json` */
export interface HistorySnapshot {
  /** 파일명 (확장자 포함, 예: `edit-2026-05-06T10-30-15-123Z.json`) */
  filename: string;
  /** 저장 시각 ISO string (파일명에서 파싱) */
  timestamp: string;
  /** 사용자 메모 (선택) */
  note?: string;
}

/** 프로젝트 번들: 메타 + (있으면) 분석본/편집본 */
export interface ProjectBundle {
  project: Project;
  analysis?: AnalysisResult;
  edit?: EditDecision;
}
