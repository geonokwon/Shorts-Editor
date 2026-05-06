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
});

export const AnalysisResultSchema = z.object({
  title: z.string().min(1).max(30),
  hook: z.string(),
  segments: z.array(SegmentSchema).min(1).max(10),
  subtitles: z.array(SubtitleSchema),
  music_mood: z.enum(['upbeat', 'calm', 'dramatic', 'none']),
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
