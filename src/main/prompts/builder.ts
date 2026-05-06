import type { ShortsOptions, Tone } from '@shared/analysis';

import universal from './core/universal.md?raw';
import format from './output/format.md?raw';
import identity from './brand/identity.md?raw';
import tone from './brand/tone.md?raw';
import hook from './brand/hook.md?raw';
import structure from './brand/structure.md?raw';
import visual from './brand/visual.md?raw';
import examples from './brand/examples.md?raw';
import toneFunny from './brand/tone-funny.md?raw';
import toneSerious from './brand/tone-serious.md?raw';
import toneEmotional from './brand/tone-emotional.md?raw';
import toneInformative from './brand/tone-informative.md?raw';

const TONE_MAP: Record<Tone, string> = {
  funny: toneFunny,
  serious: toneSerious,
  emotional: toneEmotional,
  informative: toneInformative,
};

const SYSTEM_HEADER = [
  '당신은 우리 채널의 영상 편집 전문가입니다.',
  '아래 모든 가이드라인을 완벽히 따라 영상을 분석하고 숏츠 편집안을 JSON으로 출력하세요.',
  '가이드라인 우선순위: 출력 형식 > 브랜드 가이드 > 보편 규칙',
].join('\n');

const SEPARATOR = '═'.repeat(60);

function formatOptions(opts: ShortsOptions): string {
  const toneLabel: Record<Tone, string> = {
    funny: '재미있게',
    serious: '진중하게',
    emotional: '감동적으로',
    informative: '정보전달',
  };
  const audienceLabel = {
    teens: '10대',
    twenties: '20대',
    thirties_plus: '30대 이상',
    all: '전연령',
  }[opts.targetAudience];
  const hookLabel = {
    strong: '매우 강하게',
    medium: '적절히',
    soft: '잔잔하게',
  }[opts.hookStrength];

  const lines = [
    `- 목표 길이: ${opts.targetDuration}초 (±5초 허용)`,
    `- 톤: ${toneLabel[opts.tone]}`,
    `- 타겟: ${audienceLabel}`,
    `- 후크 강도: ${hookLabel}`,
    `- 자막 스타일: ${opts.subtitleStyle}`,
    `- 클립 개수: 최대 ${opts.maxSegments}개`,
  ];
  if (opts.excludeKeywords?.length) {
    lines.push(`- 제외 키워드: ${opts.excludeKeywords.join(', ')}`);
  }
  return lines.join('\n');
}

export function buildAnalysisPrompt(opts: ShortsOptions): string {
  const toneSpecific = TONE_MAP[opts.tone];
  return [
    SYSTEM_HEADER,
    SEPARATOR,
    '## 보편 규칙',
    universal,
    SEPARATOR,
    '## 우리 채널 브랜드 가이드',
    identity,
    tone,
    hook,
    structure,
    visual,
    examples,
    SEPARATOR,
    '## 이번 영상 톤 (선택됨)',
    toneSpecific,
    SEPARATOR,
    '## 이번 작업 옵션',
    formatOptions(opts),
    SEPARATOR,
    '## 출력 형식',
    format,
  ].join('\n\n');
}
