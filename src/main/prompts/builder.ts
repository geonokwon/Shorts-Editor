import universal from './core/universal.md?raw';
import format from './output/format.md?raw';
import { readAllKnowledgeAsPrompt } from '../services/knowledge';

const SYSTEM_HEADER = [
  '당신은 우리 채널의 영상 편집 전문가입니다.',
  '아래 모든 가이드라인을 완벽히 따라 영상을 분석하고 숏츠 편집안을 JSON으로 출력하세요.',
  '가이드라인 우선순위: 출력 형식 > 사용자 채널 지침 > 보편 규칙',
  '',
  '⚠️ 길이/톤/타겟/훅 강도/자막 스타일/구간 개수 등은 사용자가 선택하지 않습니다.',
  '영상의 흐름과 채널 지침을 토대로 당신이 직접 가장 적절한 값을 결정하세요.',
  '결과를 받은 사용자가 검토 단계에서 필요하면 조정합니다.',
].join('\n');

const SEPARATOR = '═'.repeat(60);

/**
 * 분석용 프롬프트 조립.
 *
 * 어셈블 순서:
 *   1. SYSTEM HEADER
 *   2. core/universal.md (시스템 레일, 코드 임베드)
 *   3. 사용자 채널 지침 — userData/knowledge/*.md를 알파벳 순으로 concat
 *   4. output/format.md (JSON 강제, 코드 임베드)
 *
 * 분석 단계에서는 사용자 옵션을 받지 않음. AI가 영상 + 지침을 보고 모든 결정.
 * `services/knowledge`를 호출하므로 async. 호출자(analysis-pipeline.ts)는 await 필요.
 *
 * @param overrides 검증/테스트용. 실제 코드에서는 사용하지 않음.
 */
export async function buildAnalysisPrompt(
  overrides?: { knowledgeText?: string },
): Promise<string> {
  const knowledgeText =
    overrides?.knowledgeText ?? (await readAllKnowledgeAsPrompt());

  const knowledgeSection =
    knowledgeText.trim().length > 0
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
  ].join('\n\n');
}
