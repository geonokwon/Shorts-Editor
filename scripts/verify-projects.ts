/**
 * M5 검증 스크립트 — Electron 외부에서 서비스 함수 직접 호출.
 *
 * 사용법:
 *   1) 컴파일: tsc -p scripts/tsconfig.verify.json
 *   2) 실행:   SHORTS_PROJECTS_ROOT=/tmp/m5-verify node scripts/.dist/verify-projects.js
 *
 * 또는 한 번에:
 *   node scripts/run-verify.mjs
 *
 * 검증 항목:
 *  - 프로젝트 생성 → 폴더 구조 (history/, temp/) 자동 생성
 *  - listProjects 정렬 (최신순)
 *  - saveAnalysis 후 edit.json 자동 초기화
 *  - saveEdit 두 번 호출 시 두 번째에서 history 스냅샷 생성
 *  - getHistory 목록
 *  - restoreFromHistory가 edit.json을 이전 상태로 되돌림
 *  - deleteProject 후 폴더 사라짐
 */
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createProject,
  deleteProject,
  getHistory,
  getProject,
  listProjects,
  restoreFromHistory,
  saveAnalysis,
  saveEdit,
  updateProjectStatus,
} from '../src/main/services/projects';
import type {
  AnalysisResult,
  EditDecision,
  ShortsOptions,
} from '../src/shared/types';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    console.error(`✗ FAIL: ${msg}`);
    process.exitCode = 1;
    throw new Error(msg);
  }
  console.log(`✓ ${msg}`);
}

async function main(): Promise<void> {
  const tmpRoot = mkdtempSync(join(tmpdir(), 'm5-verify-'));
  process.env.SHORTS_PROJECTS_ROOT = tmpRoot;
  console.log(`projects root: ${tmpRoot}\n`);

  const options: ShortsOptions = {
    targetDuration: 30,
    tone: 'funny',
    targetAudience: 'twenties',
    hookStrength: 'strong',
    subtitleStyle: 'karaoke',
    maxSegments: 3,
  };

  // 1. createProject
  const p1 = await createProject({
    name: '테스트 1',
    sourceVideo: '/Users/me/videos/a.mp4',
    sourceDuration: 120.5,
    options,
  });
  assert(typeof p1.id === 'string' && p1.id.length > 0, 'createProject: id 생성됨');
  assert(p1.status === 'created', 'createProject: status=created');
  assert(existsSync(join(tmpRoot, p1.id, 'project.json')), 'createProject: project.json 존재');
  assert(existsSync(join(tmpRoot, p1.id, 'history')), 'createProject: history/ 폴더 존재');
  assert(existsSync(join(tmpRoot, p1.id, 'temp')), 'createProject: temp/ 폴더 존재');

  // 2. 두 번째 프로젝트 + listProjects 정렬
  await new Promise((r) => setTimeout(r, 20));
  const p2 = await createProject({
    name: '테스트 2',
    sourceVideo: '/Users/me/videos/b.mp4',
    sourceDuration: 60,
    options,
  });
  const list = await listProjects();
  assert(list.length === 2, 'listProjects: 2개');
  assert(list[0].id === p2.id, 'listProjects: 최신순 정렬 (p2가 먼저)');

  // 3. updateProjectStatus
  const updated = await updateProjectStatus(p1.id, { status: 'analyzing' });
  assert(updated.status === 'analyzing', 'updateProjectStatus: status 갱신');
  assert(updated.updatedAt > p1.updatedAt, 'updateProjectStatus: updatedAt 변경');

  // 4. saveAnalysis
  const analysis: AnalysisResult = {
    title: '재밌는 클립',
    hook: '이거 보세요',
    segments: [
      { start: 0, end: 5, reason: '시작' },
      { start: 10, end: 15, reason: '하이라이트' },
    ],
    subtitles: [
      { start: 0, end: 2, text: '안녕하세요', position: 'bottom' },
    ],
    music_mood: 'upbeat',
    videoAnalysis: '테스트 영상 분석',
    transcript: '안녕하세요, 시작합니다. 이게 하이라이트입니다.',
    translation: '안녕하세요, 시작합니다. 이게 하이라이트입니다.',
    customSections: [],
  };
  await saveAnalysis(p1.id, analysis);
  assert(existsSync(join(tmpRoot, p1.id, 'analysis.json')), 'saveAnalysis: analysis.json 존재');
  assert(existsSync(join(tmpRoot, p1.id, 'edit.json')), 'saveAnalysis: edit.json 자동 초기화');

  const bundle = await getProject(p1.id);
  assert(bundle.project.status === 'analyzed', 'saveAnalysis: status=analyzed로 갱신됨');
  assert(bundle.analysis !== undefined, 'getProject: analysis 로드됨');
  assert(bundle.edit !== undefined, 'getProject: edit 로드됨');
  assert(bundle.analysis?.title === '재밌는 클립', 'getProject: analysis 내용 일치');

  // 5. saveAnalysis 중복 호출은 거부
  let dupRejected = false;
  try {
    await saveAnalysis(p1.id, analysis);
  } catch (err) {
    dupRejected = err instanceof Error && err.message.includes('이미');
  }
  assert(dupRejected, 'saveAnalysis: 중복 저장 거부됨');

  // 6. 첫 saveEdit (변경 없음) — 스냅샷 생성 X
  const editV1: EditDecision = analysis;
  const r1 = await saveEdit(p1.id, editV1);
  assert(r1.snapshotCreated === false, 'saveEdit (변경 없음): 스냅샷 미생성');

  // 7. 두 번째 saveEdit (실제 변경) — 스냅샷 생성 O
  const editV2: EditDecision = {
    ...editV1,
    title: '수정된 클립',
    segments: [
      { start: 0, end: 6, reason: '수정' },
      { start: 10, end: 15, reason: '하이라이트' },
    ],
  };
  await new Promise((r) => setTimeout(r, 10));
  const r2 = await saveEdit(p1.id, editV2, '제목 수정');
  assert(r2.snapshotCreated === true, 'saveEdit (변경): 스냅샷 생성됨');

  const history1 = await getHistory(p1.id);
  assert(history1.length === 1, 'getHistory: 1개 스냅샷');
  assert(typeof history1[0].filename === 'string', 'getHistory: filename 존재');
  assert(history1[0].note === '제목 수정', 'getHistory: note 보존');

  // 8. 또 한 번 변경
  const editV3: EditDecision = { ...editV2, hook: '대박 후크' };
  await new Promise((r) => setTimeout(r, 10));
  const r3 = await saveEdit(p1.id, editV3);
  assert(r3.snapshotCreated === true, 'saveEdit (또 변경): 스냅샷 생성됨');
  const history2 = await getHistory(p1.id);
  assert(history2.length === 2, 'getHistory: 2개 스냅샷');
  assert(
    history2[0].timestamp >= history2[1].timestamp,
    'getHistory: 최신순 정렬',
  );

  // 9. restoreFromHistory — 가장 오래된 스냅샷(=editV1)로 복원
  const oldest = history2[history2.length - 1];
  await restoreFromHistory(p1.id, oldest.filename);
  const restored = await getProject(p1.id);
  assert(
    restored.edit?.title === editV1.title,
    `restoreFromHistory: editV1로 복원됨 (현재 title=${restored.edit?.title})`,
  );
  // 복원도 saveEdit을 거치므로 또 스냅샷이 하나 추가됨
  const history3 = await getHistory(p1.id);
  assert(history3.length >= 3, 'restoreFromHistory: 복원 시 새 스냅샷 추가');

  // 10. deleteProject
  await deleteProject(p1.id, true);
  assert(!existsSync(join(tmpRoot, p1.id)), 'deleteProject: 폴더 제거됨');
  const listAfter = await listProjects();
  assert(listAfter.length === 1, 'deleteProject: list에서 제외됨');
  assert(listAfter[0].id === p2.id, 'deleteProject: p2만 남음');

  // 11. delete confirm=false 거부 — 타입상 true만 받지만 런타임에서도 방어
  let deleteWithoutConfirm = false;
  try {
    await deleteProject(p2.id, false as unknown as true);
  } catch {
    deleteWithoutConfirm = true;
  }
  assert(deleteWithoutConfirm, 'deleteProject: confirm=false 거부됨');

  // 12. 잘못된 id 형식
  let badId = false;
  try {
    await getProject('../etc');
  } catch {
    badId = true;
  }
  assert(badId, 'getProject: 잘못된 id 형식 거부');

  // 정리
  rmSync(tmpRoot, { recursive: true, force: true });
  console.log('\n✓ 모든 검증 통과');
}

main().catch((err) => {
  console.error('\n검증 실패:', err);
  process.exit(1);
});
