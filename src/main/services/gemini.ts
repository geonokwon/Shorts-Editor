import { GoogleGenAI, Type, createUserContent, createPartFromUri } from '@google/genai';
import { AnalysisResultSchema, type AnalysisResult } from '@shared/analysis';

// zod 스키마와 동기 유지. Gemini는 OpenAPI 서브셋만 지원.
const ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    hook: { type: Type.STRING },
    segments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          start: { type: Type.NUMBER },
          end: { type: Type.NUMBER },
          reason: { type: Type.STRING },
        },
        required: ['start', 'end', 'reason'],
      },
    },
    subtitles: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          start: { type: Type.NUMBER },
          end: { type: Type.NUMBER },
          text: { type: Type.STRING },
          emphasis: { type: Type.ARRAY, items: { type: Type.STRING } },
          position: { type: Type.STRING, enum: ['top', 'center', 'bottom'] },
        },
        required: ['start', 'end', 'text', 'position'],
      },
    },
    music_mood: { type: Type.STRING, enum: ['upbeat', 'calm', 'dramatic', 'none'] },
    videoAnalysis: { type: Type.STRING },
    transcript: { type: Type.STRING },
    translation: { type: Type.STRING },
    customSections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          content: { type: Type.STRING },
        },
        required: ['title', 'content'],
      },
    },
  },
  required: [
    'title',
    'hook',
    'segments',
    'subtitles',
    'music_mood',
    'videoAnalysis',
    'transcript',
    'translation',
  ],
};

const POLL_INTERVAL_MS = 2000;
const MAX_POLLS = 300; // 2초 × 300 = 10분 (G-201)

export interface AnalysisProgress {
  stage: 'uploading' | 'processing' | 'analyzing' | 'validating';
  message?: string;
}

export type AnalysisProgressCallback = (p: AnalysisProgress) => void;

/** Gemini API가 응답마다 같이 주는 토큰 사용량 메타. */
export interface UsageInfo {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
  cachedTokens: number;
  /** 표시용 모델 이름 (e.g. "gemini-2.5-flash"). */
  model: string;
  /** 응답 받은 시각 ISO. */
  receivedAt: string;
}

export interface AnalyzeOptions {
  onProgress?: AnalysisProgressCallback;
  /** 다른 mimeType이 필요한 경우만 지정. 기본 video/mp4 */
  mimeType?: string;
  /**
   * 모델이 반환한 원본 텍스트(파싱 전)를 받음. 성공한 호출의 응답만 전달.
   * 검증 실패→재시도 케이스는 마지막 성공 호출의 raw만 callback.
   */
  onRawResponse?: (raw: string) => void;
  /** 토큰 사용량 콜백 (성공 호출 응답만). */
  onUsage?: (usage: UsageInfo) => void;
}

function stripMarkdownFence(text: string): string {
  // G-202: 모델이 가끔 ```json ... ``` 으로 감싸서 보냄
  return text
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
}

function postProcessJson(raw: string): string {
  // 과거 G-203은 fixKoreanSpacing(한글 사이 공백 제거)을 적용했으나,
  // 이 정규식이 정상 띄어쓰기까지 모두 제거해서("이 우산이 저 구멍에" → "이우산이저구멍에")
  // 한국어 자막을 망가뜨림. 요즘 모델은 한 글자씩 띄우는 케이스가 거의 없어 후처리 불필요.
  return raw;
}

async function waitForActive(
  ai: GoogleGenAI,
  fileName: string,
  onProgress?: AnalysisProgressCallback,
): Promise<void> {
  for (let polls = 0; polls < MAX_POLLS; polls++) {
    const file = await ai.files.get({ name: fileName });
    const state = file.state;
    if (state === 'ACTIVE') return;
    if (state === 'FAILED') {
      throw new Error('Gemini가 영상을 처리하지 못했습니다. 영상 형식을 확인하세요.');
    }
    if (onProgress && polls % 5 === 0) {
      onProgress({ stage: 'processing', message: `처리 대기 중 (${polls * 2}s)` });
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  throw new Error('영상 처리가 너무 오래 걸립니다. 영상 크기를 줄여보세요.');
}

const MODEL_NAME = 'gemini-2.5-flash';

async function callGenerateAndValidate(
  ai: GoogleGenAI,
  fileUri: string,
  fileMimeType: string,
  prompt: string,
): Promise<{ analysis: AnalysisResult; rawText: string; usage: UsageInfo }> {
  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: createUserContent([createPartFromUri(fileUri, fileMimeType), prompt]),
    config: {
      responseMimeType: 'application/json',
      responseSchema: ANALYSIS_RESPONSE_SCHEMA,
      temperature: 0.7,
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error('Gemini 응답이 비어 있습니다.');
  }

  const meta = response.usageMetadata;
  const usage: UsageInfo = {
    promptTokens: meta?.promptTokenCount ?? 0,
    candidatesTokens: meta?.candidatesTokenCount ?? 0,
    totalTokens: meta?.totalTokenCount ?? 0,
    cachedTokens: meta?.cachedContentTokenCount ?? 0,
    model: MODEL_NAME,
    receivedAt: new Date().toISOString(),
  };

  const cleaned = postProcessJson(stripMarkdownFence(rawText));
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(
      `Gemini 응답이 JSON이 아닙니다: ${err instanceof Error ? err.message : '파싱 실패'}`,
    );
  }
  return { analysis: AnalysisResultSchema.parse(parsed), rawText, usage };
}

/**
 * 영상을 Gemini로 업로드하고 분석 결과(zod 검증 완료)를 반환.
 * 임시 업로드 파일은 finally에서 정리.
 * 검증 실패 시 1회 재시도 (G-202).
 */
export async function analyzeVideo(
  apiKey: string,
  videoPath: string,
  prompt: string,
  opts: AnalyzeOptions = {},
): Promise<AnalysisResult> {
  if (!apiKey) throw new Error('API 키가 설정되지 않았습니다.');
  const ai = new GoogleGenAI({ apiKey });

  opts.onProgress?.({ stage: 'uploading', message: '영상 업로드 중' });
  const uploaded = await ai.files.upload({
    file: videoPath,
    config: { mimeType: opts.mimeType ?? 'video/mp4' },
  });
  if (!uploaded.name) {
    throw new Error('Gemini 업로드 응답에 파일 이름이 없습니다.');
  }
  const fileName = uploaded.name;

  try {
    opts.onProgress?.({ stage: 'processing', message: '영상 인덱싱 중' });
    await waitForActive(ai, fileName, opts.onProgress);
    const file = await ai.files.get({ name: fileName });
    if (!file.uri || !file.mimeType) {
      throw new Error('Gemini 파일 메타데이터가 불완전합니다.');
    }

    opts.onProgress?.({ stage: 'analyzing', message: '분석 호출 중' });
    let result: { analysis: AnalysisResult; rawText: string; usage: UsageInfo };
    try {
      result = await callGenerateAndValidate(ai, file.uri, file.mimeType, prompt);
    } catch (firstErr) {
      // 1회 재시도 (G-202: 마크다운 fence나 일시적 형식 오류 대응)
      opts.onProgress?.({ stage: 'validating', message: '응답 검증 실패, 재시도 중' });
      try {
        result = await callGenerateAndValidate(ai, file.uri, file.mimeType, prompt);
      } catch (secondErr) {
        const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        const secondMsg = secondErr instanceof Error ? secondErr.message : String(secondErr);
        throw new Error(`Gemini 응답 검증 실패 (재시도 포함): ${firstMsg} / ${secondMsg}`);
      }
    }
    opts.onRawResponse?.(result.rawText);
    opts.onUsage?.(result.usage);
    return result.analysis;
  } finally {
    // 업로드 파일은 분석 끝나면 무조건 정리. 실패해도 무시.
    try {
      await ai.files.delete({ name: fileName });
    } catch {
      // 정리 실패는 치명적이지 않음 (Gemini 측 48시간 자동 만료)
    }
  }
}
