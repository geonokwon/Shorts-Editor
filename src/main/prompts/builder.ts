import type { ShortsOptions, Tone } from '@shared/analysis';

import universal from './core/universal.md?raw';
import format from './output/format.md?raw';
import { readAllKnowledgeAsPrompt } from '../services/knowledge';

const SYSTEM_HEADER = [
  '당신은 우리 채널의 영상 편집 전문가입니다.',
  '아래 모든 가이드라인을 완벽히 따라 영상을 분석하고 숏츠 편집안을 JSON으로 출력하세요.',
  '가이드라인 우선순위: 출력 형식 > 사용자 채널 지침 > 보편 규칙',
].join('\n');

const SEPARATOR = '═'.repeat(60);

const TONE_LABEL: Record<Tone, string> = {
  funny: '재미있게',
  serious: '진중하게',
  emotional: '감동적으로',
  informative: '정보전달',
};

const AUDIENCE_LABEL: Record<ShortsOptions['targetAudience'], string> = {
  teens: '10대',
  twenties: '20대',
  thirties_plus: '30대 이상',
  all: '전연령',
};

const HOOK_LABEL: Record<ShortsOptions['hookStrength'], string> = {
  strong: '매우 강하게',
  medium: '적절히',
  soft: '잔잔하게',
};

function formatOptions(opts: ShortsOptions): string {
  const lines = [
    `- 목표 길이: ${opts.targetDuration}초 (±5초 허용)`,
    `- 선호 톤: ${TONE_LABEL[opts.tone]}`,
    `- 타겟층: ${AUDIENCE_LABEL[opts.targetAudience]}`,
    `- 훅 강도: ${HOOK_LABEL[opts.hookStrength]}`,
    `- 자막 스타일: ${opts.subtitleStyle}`,
    `- 최대 구간 수: ${opts.maxSegments}`,
  ];
  if (opts.excludeKeywords && opts.excludeKeywords.length > 0) {
    lines.push(`- 제외 키워드: ${opts.excludeKeywords.join(', ')}`);
  }
  return lines.join('\n');
}

/**
 * 분석용 프롬프트 조립.
 *
 * 어셈블 순서:
 *   1. SYSTEM HEADER
 *   2. core/universal.md (시스템 레일, 코드 임베드)
 *   3. 사용자 채널 지침 — userData/knowledge/*.md를 알파벳 순으로 concat
 *   4. output/format.md (JSON 강제, 코드 임베드)
 *   5. 이번 영상 옵션 (런타임 파라미터)
 *
 * tone/targetAudience 등은 더 이상 파일 선택자가 아니라 단순 런타임 파라미터로 주입.
 *
 * `services/knowledge`를 호출하므로 async. 호출자(analysis-pipeline.ts)는 await 필요.
 *
 * @param opts ShortsOptions — 사용자가 이 영상에 대해 선택한 옵션
 * @param overrides 검증/테스트용. 실제 코드에서는 사용하지 않음.
 */
export async function buildAnalysisPrompt(
  opts: ShortsOptions,
  overrides?: { knowledgeText?: string },
): Promise<string> {
  const knowledgeText =
    overrides?.knowledgeText ?? (await readAllKnowledgeAsPrompt());

  const knowledgeSection = knowledgeText.trim().length > 0
    ? knowledgeText
    : '(사용자 지침이 비어 있습니다. 보편 규칙만 적용합니다.)';

  return [
    SYSTEM_HEADER,
    SEPARATOR,
    '## 분석 시스템 기본 지시',
    universal,
    SEPARATOR,
    '## 채널 지침 (사용자 첨부)',
    knowledgeSection,
    SEPARATOR,
    '## 출력 형식',
    format,
    SEPARATOR,
    '## 이번 영상 옵션',
    formatOptions(opts),
  ].join('\n\n');
}
