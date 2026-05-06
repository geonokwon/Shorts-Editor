/**
 * ASS 자막 생성 검증 스크립트 (M8)
 *
 * 실행: npx tsc -p scripts/tsconfig.scripts.json && node out/scripts/verify-ass.js
 *
 * 검증 항목:
 * 1. 각 스타일(simple/highlight/karaoke)로 ASS 생성
 * 2. 각 위치(top/center/bottom)로 ASS 생성
 * 3. 한글/영어/특수문자 텍스트 처리
 * 4. 파일 비어있지 않음 확인
 * 5. 필수 섹션 포함 확인
 * 6. 이스케이프 처리 확인
 */

import * as fs from 'fs';
import * as path from 'path';
import { generateAss, writeAssFile, secondsToAssTime, escapeAssText } from '../src/main/services/ass.js';

// ─────────────────────────────────────────────
// 테스트 데이터
// ─────────────────────────────────────────────

interface Subtitle {
  start: number;
  end: number;
  text: string;
  emphasis?: string[];
  position: 'top' | 'center' | 'bottom';
}

const testSubtitles: Subtitle[] = [
  // 한글 + bottom + simple
  {
    start: 0.0,
    end: 2.5,
    text: '안녕하세요 여러분',
    position: 'bottom',
  },
  // 강조 단어 + bottom + highlight
  {
    start: 2.5,
    end: 5.0,
    text: '정말 대박 영상이에요',
    emphasis: ['대박'],
    position: 'bottom',
  },
  // top 위치
  {
    start: 5.0,
    end: 7.5,
    text: '이건 상단 자막',
    position: 'top',
  },
  // center 위치
  {
    start: 7.5,
    end: 10.0,
    text: '이건 중앙 자막',
    position: 'center',
  },
  // 영어 텍스트
  {
    start: 10.0,
    end: 12.5,
    text: 'English subtitle test',
    emphasis: ['subtitle'],
    position: 'bottom',
  },
  // 특수문자: 중괄호, 백슬래시, 실제 줄바꿈
  {
    start: 12.5,
    end: 15.0,
    text: '특수문자 {테스트}\n줄바꿈',
    position: 'bottom',
  },
  // 여러 강조 단어
  {
    start: 15.0,
    end: 18.0,
    text: '오늘 날씨 정말 좋다',
    emphasis: ['날씨', '좋다'],
    position: 'center',
  },
  // 카라오케용: 전체 길이 = 3초
  {
    start: 18.0,
    end: 21.0,
    text: '카라오케 효과 테스트',
    position: 'bottom',
  },
];

// ─────────────────────────────────────────────
// 단위 검증
// ─────────────────────────────────────────────

let passCount = 0;
let failCount = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failCount++;
  }
}

// secondsToAssTime 검증
console.log('\n[1] secondsToAssTime 변환 검증');
assert(secondsToAssTime(0) === '0:00:00.00', '0초 → 0:00:00.00');
assert(secondsToAssTime(65.5) === '0:01:05.50', '65.5초 → 0:01:05.50');
assert(secondsToAssTime(3661.99) === '1:01:01.99', '3661.99초 → 1:01:01.99');
assert(secondsToAssTime(2.507) === '0:00:02.51', '2.507초 반올림 → 0:00:02.51');
assert(secondsToAssTime(-1) === '0:00:00.00', '음수 → 0:00:00.00 (클리핑)');

// escapeAssText 검증
console.log('\n[2] escapeAssText 이스케이프 검증');
assert(escapeAssText('안녕') === '안녕', '한글 그대로 통과');
assert(escapeAssText('hello') === 'hello', '영어 그대로 통과');
assert(escapeAssText('{중괄호}') === '중괄호', '중괄호 제거');
assert(escapeAssText('줄\n바꿈') === '줄\\N바꿈', '줄바꿈 → \\N');
assert(escapeAssText('줄\r\n바꿈') === '줄\\N바꿈', 'CRLF → \\N');

// generateAss 검증 (simple)
console.log('\n[3] generateAss - simple 스타일');
const simpleAss = generateAss(testSubtitles, { style: 'simple' });
assert(simpleAss.length > 0, 'ASS 내용 비어있지 않음');
assert(simpleAss.includes('[Script Info]'), '[Script Info] 섹션 포함');
assert(simpleAss.includes('[V4+ Styles]'), '[V4+ Styles] 섹션 포함');
assert(simpleAss.includes('[Events]'), '[Events] 섹션 포함');
assert(simpleAss.includes('PlayResX: 1080'), 'PlayResX: 1080');
assert(simpleAss.includes('PlayResY: 1920'), 'PlayResY: 1920');
assert(simpleAss.includes('Default_bottom'), 'Default_bottom 스타일 정의됨');
assert(simpleAss.includes('Default_top'), 'Default_top 스타일 정의됨');
assert(simpleAss.includes('Default_center'), 'Default_center 스타일 정의됨');
assert(simpleAss.includes('Dialogue:'), 'Dialogue 라인 포함');
assert(!simpleAss.includes('{중괄호}'), '원시 중괄호 없음 (이스케이프됨)');

// generateAss 검증 (highlight)
console.log('\n[4] generateAss - highlight 스타일');
const highlightAss = generateAss(testSubtitles, { style: 'highlight' });
// "대박" 강조 단어 확인
assert(highlightAss.includes('\\c&H00FFFF&'), '강조 색상 태그 포함 (\\c&H00FFFF&)');
assert(highlightAss.includes('대박'), '강조 단어 텍스트 포함');
// "날씨", "좋다" 강조 단어 확인
assert(highlightAss.includes('날씨'), '두 번째 강조 단어 포함');
assert(highlightAss.includes('좋다'), '세 번째 강조 단어 포함');

// generateAss 검증 (karaoke)
console.log('\n[5] generateAss - karaoke 스타일');
const karaokeAss = generateAss(testSubtitles, { style: 'karaoke' });
// \k 태그 포함 확인
assert(karaokeAss.includes('\\k'), '카라오케 \\k 태그 포함');
// 마지막 자막 (18~21초, 300 centiseconds) 확인
assert(karaokeAss.includes('\\k300'), '카라오케 타이밍 300cs 포함 (3초)');

// 빈 자막 배열 처리
console.log('\n[6] 엣지 케이스');
const emptyAss = generateAss([], { style: 'simple' });
assert(emptyAss.includes('[Script Info]'), '빈 자막 배열: 헤더 포함');
assert(!emptyAss.includes('Dialogue:'), '빈 자막 배열: Dialogue 없음');

// 커스텀 옵션
const customAss = generateAss(testSubtitles, {
  style: 'simple',
  width: 720,
  height: 1280,
  fontFamily: 'Malgun Gothic',
  fontSize: 60,
});
assert(customAss.includes('PlayResX: 720'), '커스텀 width 720 적용');
assert(customAss.includes('PlayResY: 1280'), '커스텀 height 1280 적용');
assert(customAss.includes('Malgun Gothic'), '커스텀 폰트 적용');

// ─────────────────────────────────────────────
// 파일 쓰기 테스트
// ─────────────────────────────────────────────

console.log('\n[7] writeAssFile 파일 쓰기 테스트');

async function runFileTests(): Promise<void> {
  const tmpPath = '/tmp/test.ass';

  await writeAssFile(testSubtitles, { style: 'highlight' }, tmpPath);

  assert(fs.existsSync(tmpPath), '/tmp/test.ass 파일 생성됨');

  const stat = fs.statSync(tmpPath);
  assert(stat.size > 0, '파일 크기 > 0 bytes');

  const content = fs.readFileSync(tmpPath, 'utf-8');
  assert(content.includes('[Script Info]'), '파일 내용: [Script Info] 포함');
  assert(content.includes('[V4+ Styles]'), '파일 내용: [V4+ Styles] 포함');
  assert(content.includes('[Events]'), '파일 내용: [Events] 포함');
  assert(content.includes('Dialogue:'), '파일 내용: Dialogue 포함');

  console.log(`\n  생성된 ASS 파일: ${tmpPath} (${stat.size} bytes)`);

  // 파일 내용 미리보기 (첫 30줄)
  const lines = content.split('\n');
  console.log(`\n  --- /tmp/test.ass 미리보기 (첫 ${Math.min(30, lines.length)}줄) ---`);
  lines.slice(0, 30).forEach((line, i) => {
    console.log(`  ${String(i + 1).padStart(3)}: ${line}`);
  });
  console.log(`  ... (총 ${lines.length}줄)`);
}

// ─────────────────────────────────────────────
// 결과 출력
// ─────────────────────────────────────────────

runFileTests()
  .then(() => {
    console.log(`\n========================================`);
    console.log(`결과: ${passCount} PASS / ${failCount} FAIL`);
    if (failCount > 0) {
      console.error(`일부 테스트 실패!`);
      process.exit(1);
    } else {
      console.log(`모든 테스트 통과`);
      process.exit(0);
    }
  })
  .catch((err) => {
    console.error('파일 테스트 오류:', err);
    process.exit(1);
  });
