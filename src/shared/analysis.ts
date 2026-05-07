import { z } from 'zod';

const numberFromAny = z.preprocess((v) => (typeof v === 'string' ? Number(v) : v), z.number());

export const SegmentSchema = z
  .object({
    start: numberFromAny.pipe(z.number().min(0)),
    end: numberFromAny.pipe(z.number().min(0)),
    reason: z.string(),
  })
  .refine((s) => s.end > s.start, { message: '종료 시간이 시작 시간보다 커야 합니다.' });

export const SubtitleSchema = z.object({
  start: numberFromAny.pipe(z.number().min(0)),
  end: numberFromAny.pipe(z.number().min(0)),
  text: z.string().min(1).max(50),
  emphasis: z.array(z.string()).optional(),
  position: z.enum(['top', 'center', 'bottom']),
  // 사용자 커스텀 스타일 — AI 분석 시엔 비어있고 편집기에서 채워짐.
  // 좌표는 미리보기 영역의 좌상단 기준 px. drag/numeric input 모두 같은 좌표계.
  fontSize: z.number().int().min(8).max(200).optional(),
  /** 자막 박스 좌상단 X 좌표 (px). undefined면 가운데 정렬 폴백. */
  x: z.number().optional(),
  /** 자막 박스 좌상단 Y 좌표 (px). undefined면 position enum 폴백. */
  y: z.number().optional(),
  /** 줄 간격 (px). undefined면 1.1em. */
  lineGap: z.number().min(0).max(200).optional(),
});

export const AnalysisResultSchema = z.object({
  title: z.string().min(1).max(30),
  hook: z.string(),
  // 길이 제한은 사용자 지침/모델 판단에 맡긴다. zod에서 hard cap을 너무 낮게 두면
  // 응답 전체가 검증 실패로 거부되어 분석 결과가 통째로 사라짐 (G-202).
  // 50개는 넉넉한 상한 — 그 이상은 거의 노이즈 수준이라 잘라도 무방.
  segments: z.array(SegmentSchema).min(1).max(50),
  subtitles: z.array(SubtitleSchema),
  music_mood: z.enum(['upbeat', 'calm', 'dramatic', 'none']),
  /**
   * AI가 영상 콘텐츠를 본 종합 분석 — 주제/장르/톤/타겟 추정 등 자유 문장.
   * 사용자가 검토 단계에서 모델 이해도 점검용. 빈 문자열도 허용 (모델이 판단 보류 시).
   */
  videoAnalysis: z.string(),
  /**
   * 사용자 지침에서 정의한 추가 분석 섹션들. 모델이 지침 항목별로 title/content를 채움.
   * 지침에 추가 분석 요구가 없으면 빈 배열. UI는 항목마다 접기/펼치기 패널로 노출.
   */
  customSections: z
    .array(
      z.object({
        title: z.string().min(1).max(60),
        content: z.string(),
      }),
    )
    .default([]),
  /**
   * 원본 음성 전체 받아쓰기 (원어 그대로, 한국어든 영어든).
   * 영상 전체의 음성을 시간 순서대로 한 덩어리 텍스트로 정리.
   * 음성이 전혀 없으면 빈 문자열도 허용 (스키마는 required지만 내용은 비울 수 있음).
   */
  transcript: z.string(),
  /**
   * 원본을 한국어로 번역한 전체 텍스트.
   * 원본이 한국어면 transcript와 동일하게 채움.
   * 원본이 외국어면 자연스러운 한국어 의역.
   */
  translation: z.string(),
});

export type Segment = z.infer<typeof SegmentSchema>;
export type Subtitle = z.infer<typeof SubtitleSchema>;
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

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
export type Tone = ShortsOptions['tone'];
export type TargetAudience = ShortsOptions['targetAudience'];
export type HookStrength = ShortsOptions['hookStrength'];
export type SubtitleStyle = ShortsOptions['subtitleStyle'];

// Gemini responseSchema는 SDK 사용 시점에 `Type` enum과 결합해서 빌드한다.
// `@google/genai`가 메인 프로세스(electron) 의존성이라 shared에서는 import하지 않음.
// 대신 빌드 함수 시그니처만 제공하고 실제 객체는 services/gemini.ts에서 조립.
