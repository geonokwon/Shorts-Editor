/**
 * Knowledge 시스템 검증 스크립트.
 *
 * 사용법:
 *   node scripts/run-verify-knowledge.mjs
 *
 * 검증 항목:
 *  - 빈 폴더 list 호출 (electron 의존 X)
 *  - 시드 복사 (replace/merge)
 *  - upload (한글 파일명 + 영문 파일명)
 *  - read 내용 일치
 *  - update 후 내용 변경
 *  - rename 충돌 거부
 *  - delete 동작
 *  - 보안: ../, /, \, .txt 등 거부
 *  - 큰 파일 (1MB+1) 거부
 *  - readAllKnowledgeAsPrompt 알파벳 정렬 + 헤더
 *  - buildAnalysisPrompt 통합 (knowledge 섹션 + 옵션)
 */
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  deleteKnowledge,
  listKnowledge,
  readAllKnowledgeAsPrompt,
  readKnowledge,
  renameKnowledge,
  restoreDefaults,
  updateKnowledge,
  uploadKnowledge,
} from '../src/main/services/knowledge';
import { buildAnalysisPrompt } from '../src/main/prompts/builder';
import type { ShortsOptions } from '../src/shared/analysis';

let pass = 0;
let fail = 0;
function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    console.error(`✗ FAIL: ${msg}`);
    fail++;
    process.exitCode = 1;
    throw new Error(msg);
  }
  pass++;
  console.log(`✓ ${msg}`);
}

async function expectThrow(
  fn: () => Promise<unknown>,
  expectedMsgFragment: string | undefined,
  label: string,
): Promise<void> {
  try {
    await fn();
    assert(false, `${label}: 예외 발생해야 하는데 통과함`);
  } catch (err) {
    if (expectedMsgFragment) {
      const m = err instanceof Error ? err.message : String(err);
      assert(
        m.includes(expectedMsgFragment),
        `${label}: 메시지에 "${expectedMsgFragment}" 포함 (실제: ${m})`,
      );
    } else {
      assert(true, `${label}: 예외 발생함`);
    }
  }
}

async function main(): Promise<void> {
  const tmpRoot = mkdtempSync(join(tmpdir(), 'knowledge-verify-'));
  process.env.SHORTS_KNOWLEDGE_ROOT = tmpRoot;
  console.log(`knowledge root: ${tmpRoot}\n`);

  // ===== 1. 초기 빈 상태 =====
  let list = await listKnowledge();
  assert(list.length === 0, 'list: 초기 빈 상태');

  // ===== 2. 업로드 =====
  const m1 = await uploadKnowledge(
    'aa-first.md',
    '# First\n\n첫 번째 지침입니다.',
  );
  assert(m1.name === 'aa-first.md', 'upload: 파일명 일치');
  assert(m1.kind === 'md', 'upload: kind=md');
  assert(m1.size > 0, 'upload: size > 0');
  assert(typeof m1.modifiedAt === 'string', 'upload: modifiedAt ISO');

  const m2 = await uploadKnowledge(
    'bb-한글이름.md',
    '# 한글 지침\n\n두 번째.',
  );
  assert(m2.name === 'bb-한글이름.md', 'upload: 한글 파일명 허용');

  const m3 = await uploadKnowledge('cc-config.json', '{"key":"value"}');
  assert(m3.kind === 'json', 'upload: json kind 인식');

  // ===== 3. list 정렬 =====
  list = await listKnowledge();
  assert(list.length === 3, 'list: 3개 파일');
  assert(
    list[0].name === 'aa-first.md' &&
      list[1].name === 'bb-한글이름.md' &&
      list[2].name === 'cc-config.json',
    'list: 알파벳 순 정렬',
  );

  // ===== 4. read =====
  const r = await readKnowledge('aa-first.md');
  assert(r.content.includes('첫 번째 지침'), 'read: 내용 일치');
  assert(r.name === 'aa-first.md', 'read: name 일치');

  // ===== 5. update =====
  await updateKnowledge('aa-first.md', '# Updated\n\n수정된 내용.');
  const r2 = await readKnowledge('aa-first.md');
  assert(r2.content.includes('수정된 내용'), 'update: 내용 변경됨');

  await expectThrow(
    () => updateKnowledge('not-exists.md', 'x'),
    '찾을 수 없',
    'update: 없는 파일 거부',
  );

  // ===== 6. rename =====
  const renamed = await renameKnowledge('aa-first.md', 'aa-renamed.md');
  assert(renamed.name === 'aa-renamed.md', 'rename: 이름 변경됨');
  assert(!existsSync(join(tmpRoot, 'aa-first.md')), 'rename: 원본 사라짐');
  assert(
    existsSync(join(tmpRoot, 'aa-renamed.md')),
    'rename: 새 파일 생성됨',
  );

  await expectThrow(
    () => renameKnowledge('aa-renamed.md', 'bb-한글이름.md'),
    '같은 이름',
    'rename: 충돌 거부',
  );

  // ===== 7. delete =====
  await deleteKnowledge('cc-config.json');
  list = await listKnowledge();
  assert(list.length === 2, 'delete: 1개 줄어듦');
  assert(
    !list.find((f) => f.name === 'cc-config.json'),
    'delete: 해당 파일 사라짐',
  );

  await expectThrow(
    () => deleteKnowledge('not-exists.md'),
    '찾을 수 없',
    'delete: 없는 파일 거부',
  );

  // ===== 8. 보안: 경로 인젝션 =====
  await expectThrow(
    () => uploadKnowledge('../etc/passwd', 'x'),
    '사용할 수 없는 문자',
    '보안: ../ 거부',
  );
  await expectThrow(
    () => uploadKnowledge('..\\windows\\system32.md', 'x'),
    undefined,
    '보안: ..\\ 거부',
  );
  await expectThrow(
    () => uploadKnowledge('sub/file.md', 'x'),
    '사용할 수 없는 문자',
    '보안: / 거부',
  );
  await expectThrow(
    () => uploadKnowledge('sub\\file.md', 'x'),
    undefined,
    '보안: \\ 거부',
  );
  await expectThrow(
    () => uploadKnowledge('script.exe', 'x'),
    '형식이 올바르지',
    '보안: .exe 확장자 거부',
  );
  await expectThrow(
    () => uploadKnowledge('plain.txt', 'x'),
    '형식이 올바르지',
    '보안: .txt 확장자 거부',
  );
  await expectThrow(
    () => uploadKnowledge('', 'x'),
    undefined,
    '보안: 빈 이름 거부',
  );
  await expectThrow(
    () => readKnowledge('../../etc/passwd'),
    '사용할 수 없는 문자',
    '보안: read도 동일 검증',
  );

  // 디스크에 정말 root 밖으로 나가지 않았는지 한 번 더
  const rootEntries = readdirSync(tmpRoot);
  for (const e of rootEntries) {
    assert(!e.includes('..'), `보안: root에 ".." 들어간 항목 없음 (${e})`);
  }

  // ===== 9. 큰 파일 =====
  const big = 'a'.repeat(1_048_577); // 1MB + 1
  await expectThrow(
    () => uploadKnowledge('huge.md', big),
    '너무 큽',
    '크기 제한: 1MB 초과 거부',
  );
  // 정확히 1MB는 허용
  const exact = 'b'.repeat(1_048_576);
  const okBig = await uploadKnowledge('exact.md', exact);
  assert(okBig.size === 1_048_576, '크기 제한: 1MB 정확히 허용');
  await deleteKnowledge('exact.md');

  // ===== 10. readAllKnowledgeAsPrompt =====
  const promptText = await readAllKnowledgeAsPrompt();
  assert(promptText.includes('### aa-renamed.md'), 'concat: 헤더 1');
  assert(promptText.includes('### bb-한글이름.md'), 'concat: 헤더 2');
  // 알파벳 정렬: aa가 bb보다 앞
  assert(
    promptText.indexOf('aa-renamed.md') < promptText.indexOf('bb-한글이름.md'),
    'concat: 알파벳 순서',
  );

  // ===== 11. restoreDefaults — replace =====
  const replaceResult = await restoreDefaults('replace');
  assert(replaceResult.copied === 2, 'restoreDefaults replace: 시드 2개 복사');
  list = await listKnowledge();
  assert(list.length === 2, 'restoreDefaults replace: 시드만 남음');
  assert(
    list[0].name === '01-channel-guideline.md' &&
      list[1].name === '02-meme-reference.md',
    'restoreDefaults replace: 시드 파일명 일치',
  );
  const seed1 = await readKnowledge('01-channel-guideline.md');
  assert(
    seed1.content.includes('채널 지침서 V6'),
    'restoreDefaults replace: 시드 내용 V6 헤더',
  );

  // ===== 12. restoreDefaults — merge (시드만 그대로) =====
  await uploadKnowledge('99-custom.md', '# Custom\n\n사용자 추가');
  const mergeResult = await restoreDefaults('merge');
  assert(
    mergeResult.copied === 0,
    'restoreDefaults merge: 시드 이미 존재 → 0개 복사',
  );
  list = await listKnowledge();
  assert(
    list.length === 3 && !!list.find((f) => f.name === '99-custom.md'),
    'restoreDefaults merge: 사용자 파일 보존',
  );

  // 시드 하나 지운 뒤 merge — 1개만 복사
  await deleteKnowledge('01-channel-guideline.md');
  const mergeResult2 = await restoreDefaults('merge');
  assert(
    mergeResult2.copied === 1,
    'restoreDefaults merge: 빠진 시드 1개 복사',
  );
  list = await listKnowledge();
  assert(
    list.find((f) => f.name === '01-channel-guideline.md') !== undefined,
    'restoreDefaults merge: 빠진 시드 복원됨',
  );
  assert(
    list.find((f) => f.name === '99-custom.md') !== undefined,
    'restoreDefaults merge: 사용자 파일 그대로',
  );

  // 잘못된 모드
  await expectThrow(
    () => restoreDefaults('bad' as 'replace'),
    '잘못된 복원 모드',
    'restoreDefaults: 잘못된 mode 거부',
  );

  // ===== 13. buildAnalysisPrompt 통합 =====
  const opts: ShortsOptions = {
    targetDuration: 30,
    tone: 'funny',
    targetAudience: 'twenties',
    hookStrength: 'strong',
    subtitleStyle: 'highlight',
    maxSegments: 3,
    excludeKeywords: ['정치', '종교'],
  };
  const fullPrompt = await buildAnalysisPrompt(opts);
  assert(typeof fullPrompt === 'string', 'builder: string 반환');
  assert(
    fullPrompt.includes('## 분석 시스템 기본 지시'),
    'builder: universal 섹션',
  );
  assert(
    fullPrompt.includes('## 채널 지침 (사용자 첨부)'),
    'builder: knowledge 섹션 헤더',
  );
  assert(
    fullPrompt.includes('### 01-channel-guideline.md') ||
      fullPrompt.includes('### 02-meme-reference.md'),
    'builder: 시드 파일이 knowledge 섹션에 포함됨',
  );
  assert(fullPrompt.includes('## 출력 형식'), 'builder: format 섹션');
  assert(fullPrompt.includes('## 이번 영상 옵션'), 'builder: 옵션 섹션');
  assert(fullPrompt.includes('30초'), 'builder: 옵션 — 길이');
  assert(fullPrompt.includes('재미있게'), 'builder: 옵션 — tone funny');
  assert(fullPrompt.includes('20대'), 'builder: 옵션 — 타겟 twenties');
  assert(fullPrompt.includes('매우 강하게'), 'builder: 옵션 — hook strong');
  assert(fullPrompt.includes('정치, 종교'), 'builder: 옵션 — 제외 키워드');

  // 빈 knowledge일 때
  const emptyPrompt = await buildAnalysisPrompt(opts, {
    knowledgeText: '',
  });
  assert(
    emptyPrompt.includes('사용자 지침이 비어 있습니다'),
    'builder: 빈 knowledge fallback',
  );

  // 정리
  rmSync(tmpRoot, { recursive: true, force: true });
  console.log(`\n✓ 모든 검증 통과 (${pass}개 assertion, ${fail}개 실패)`);
}

main().catch((err) => {
  console.error('\n검증 실패:', err);
  console.error(`최종 결과: ${pass}개 통과, ${fail}개 실패`);
  process.exit(1);
});
