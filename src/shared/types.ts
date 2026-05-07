import { z } from 'zod';
import {
  AnalysisResultSchema,
  ShortsOptionsSchema,
  type AnalysisResult,
} from './analysis';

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

// 분석/자막/옵션 스키마는 `@shared/analysis`가 단일 진실 소스 (G-204 preprocess 포함).
// 여기서는 편집본(analysis.json과 동일 형태)만 별칭으로 export.
export const EditDecisionSchema = AnalysisResultSchema;
export type EditDecision = AnalysisResult;
export type {
  AnalysisResult,
  Segment,
  Subtitle,
  ShortsOptions,
} from './analysis';
export { AnalysisResultSchema, SegmentSchema, SubtitleSchema, ShortsOptionsSchema } from './analysis';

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

/** Gemini 호출 1회의 토큰 사용량 메타. analysis.usage.json에 저장. */
export interface AnalysisUsage {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
  cachedTokens: number;
  model: string;
  receivedAt: string;
}

/** 프로젝트 번들: 메타 + (있으면) 분석본/편집본/토큰사용량 */
export interface ProjectBundle {
  project: Project;
  analysis?: AnalysisResult;
  edit?: EditDecision;
  usage?: AnalysisUsage;
}
