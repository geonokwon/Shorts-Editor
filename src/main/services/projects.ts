import { mkdir, readdir, readFile, rename, rm, stat, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  AnalysisResultSchema,
  EditDecisionSchema,
  ProjectSchema,
  ShortsOptionsSchema,
  type AnalysisResult,
  type EditDecision,
  type HistorySnapshot,
  type Project,
  type ProjectBundle,
  type ProjectStatus,
  type ShortsOptions,
} from '@shared/types';

// ============================================================================
// 경로 헬퍼
// ============================================================================

/**
 * 프로젝트 루트 경로. 평소엔 `app.getPath('userData')/projects`.
 * `SHORTS_PROJECTS_ROOT` 환경변수가 있으면 그걸 사용 (검증 스크립트 / 테스트용).
 * `app.whenReady()` 이후에만 호출되어야 함 — IPC 핸들러는 ready 이후 등록되므로 안전.
 */
function projectsRoot(): string {
  const override = process.env.SHORTS_PROJECTS_ROOT;
  if (override && override.trim()) return override;
  // electron은 lazy require — 검증 스크립트가 Electron 외부에서 import할 때
  // SHORTS_PROJECTS_ROOT 환경변수가 있으면 electron 모듈을 건드리지 않음.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { app } = require('electron') as typeof import('electron');
  return join(app.getPath('userData'), 'projects');
}

function projectDir(id: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new Error(`잘못된 프로젝트 ID 형식입니다: ${id}`);
  }
  return join(projectsRoot(), id);
}

function projectJsonPath(id: string): string {
  return join(projectDir(id), 'project.json');
}

function analysisJsonPath(id: string): string {
  return join(projectDir(id), 'analysis.json');
}

function editJsonPath(id: string): string {
  return join(projectDir(id), 'edit.json');
}

function usageJsonPath(id: string): string {
  return join(projectDir(id), 'analysis.usage.json');
}

function historyDir(id: string): string {
  return join(projectDir(id), 'history');
}

function tempDir(id: string): string {
  return join(projectDir(id), 'temp');
}

// ============================================================================
// 파일 I/O — 원자적 쓰기
// ============================================================================

async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * 원자적 JSON 쓰기: 같은 디렉터리에 .tmp 파일로 쓴 뒤 rename.
 * 같은 파일시스템 내 rename은 POSIX atomic이라 부분 쓰기 방지.
 */
async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  await ensureDir(join(filePath, '..'));
  const tmpPath = `${filePath}.${randomUUID()}.tmp`;
  const json = JSON.stringify(data, null, 2);
  await writeFile(tmpPath, json, 'utf8');
  await rename(tmpPath, filePath);
}

async function readJson<T>(filePath: string): Promise<T> {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

// ============================================================================
// 시간 / ID 헬퍼
// ============================================================================

function nowIso(): string {
  return new Date().toISOString();
}

/** ISO timestamp을 파일명 안전한 형태로 (콜론/마침표 → 하이픈). */
function isoForFilename(iso: string): string {
  return iso.replace(/[:.]/g, '-');
}

/** 파일명에서 ISO timestamp 복원 시도 (역변환 best-effort). */
function filenameToIso(filename: string): string {
  // edit-2026-05-06T10-30-15-123Z.json → 2026-05-06T10:30:15.123Z
  const m = filename.match(/^edit-(.+)\.json$/);
  if (!m) return filename;
  const stamp = m[1];
  // 날짜 부분 (YYYY-MM-DD)은 유지, T 이후의 첫 두 하이픈은 콜론으로, 마지막 하이픈 앞이 ms.
  const tIdx = stamp.indexOf('T');
  if (tIdx < 0) return stamp;
  const datePart = stamp.slice(0, tIdx);
  const timePart = stamp.slice(tIdx + 1);
  // timePart 예: 10-30-15-123Z
  const segs = timePart.split('-');
  if (segs.length >= 4) {
    const [hh, mm, ss, ms] = segs;
    return `${datePart}T${hh}:${mm}:${ss}.${ms}`;
  }
  return stamp;
}

// ============================================================================
// 공개 API
// ============================================================================

export interface CreateProjectInput {
  name: string;
  sourceVideo: string;
  sourceDuration: number;
  options: ShortsOptions;
}

export async function createProject(input: CreateProjectInput): Promise<Project> {
  // 옵션은 zod로 한 번 검증 (렌더러에서 잘못 보낼 가능성 차단).
  const options = ShortsOptionsSchema.parse(input.options);

  if (!input.name.trim()) {
    throw new Error('프로젝트 이름이 비어 있습니다.');
  }
  if (!input.sourceVideo.trim()) {
    throw new Error('원본 영상 경로가 비어 있습니다.');
  }

  const id = randomUUID();
  const now = nowIso();
  const project: Project = {
    id,
    name: input.name.trim(),
    sourceVideo: input.sourceVideo,
    sourceDuration: input.sourceDuration,
    options,
    status: 'created',
    createdAt: now,
    updatedAt: now,
  };

  // 폴더 구조 생성
  await ensureDir(projectDir(id));
  await ensureDir(historyDir(id));
  await ensureDir(tempDir(id));

  await writeJsonAtomic(projectJsonPath(id), project);
  return project;
}

export async function listProjects(): Promise<Project[]> {
  const root = projectsRoot();
  if (!(await pathExists(root))) return [];

  const entries = await readdir(root, { withFileTypes: true });
  const results: Project[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const metaPath = join(root, entry.name, 'project.json');
    if (!(await pathExists(metaPath))) continue;
    try {
      const raw = await readJson<unknown>(metaPath);
      const parsed = ProjectSchema.safeParse(raw);
      if (parsed.success) {
        results.push(parsed.data);
      } else {
        // 스키마 어긋난 폴더는 로그만 남기고 스킵 (사용자 데이터 손상 방지).
        console.warn(`프로젝트 메타 스키마 불일치: ${entry.name}`, parsed.error.message);
      }
    } catch (err) {
      console.warn(`프로젝트 메타 로드 실패: ${entry.name}`, err);
    }
  }

  // 최신순 정렬
  results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return results;
}

export async function getProject(id: string): Promise<ProjectBundle> {
  const metaPath = projectJsonPath(id);
  if (!(await pathExists(metaPath))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }
  const project = ProjectSchema.parse(await readJson<unknown>(metaPath));

  const bundle: ProjectBundle = { project };

  if (await pathExists(analysisJsonPath(id))) {
    const raw = await readJson<unknown>(analysisJsonPath(id));
    bundle.analysis = AnalysisResultSchema.parse(raw);
  }
  if (await pathExists(editJsonPath(id))) {
    const raw = await readJson<unknown>(editJsonPath(id));
    bundle.edit = EditDecisionSchema.parse(raw);
  }
  if (await pathExists(usageJsonPath(id))) {
    try {
      bundle.usage = await readJson<import('@shared/types').AnalysisUsage>(usageJsonPath(id));
    } catch {
      // usage 파일 손상은 치명적이지 않음 — 그냥 빈 채로
    }
  }
  return bundle;
}

export interface UpdateStatusPatch {
  status: ProjectStatus;
  errorMessage?: string;
  outputPath?: string;
  analysisCost?: number;
}

export async function updateProjectStatus(
  id: string,
  patch: UpdateStatusPatch,
): Promise<Project> {
  const metaPath = projectJsonPath(id);
  if (!(await pathExists(metaPath))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }
  const current = ProjectSchema.parse(await readJson<unknown>(metaPath));
  const next: Project = {
    ...current,
    status: patch.status,
    errorMessage: patch.errorMessage ?? current.errorMessage,
    outputPath: patch.outputPath ?? current.outputPath,
    analysisCost: patch.analysisCost ?? current.analysisCost,
    updatedAt: nowIso(),
  };
  await writeJsonAtomic(metaPath, next);
  return next;
}

/**
 * 프로젝트 이름 변경. `project.json` 한 파일만 갱신 (다른 파일/디렉터리에 영향 X).
 * 이름은 trim 후 1~100자로 정규화된 값을 반환.
 */
export async function renameProject(
  id: string,
  name: string,
): Promise<{ name: string }> {
  // projectJsonPath 내부에서 projectDir이 id 형식 검증.
  const metaPath = projectJsonPath(id);
  if (!(await pathExists(metaPath))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }

  // IPC 레이어 zod에서도 검증하지만 서비스도 방어.
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new Error('프로젝트 이름이 비어 있습니다.');
  }
  if (trimmed.length > 100) {
    throw new Error('프로젝트 이름은 100자 이하여야 합니다.');
  }

  const current = ProjectSchema.parse(await readJson<unknown>(metaPath));
  const next: Project = {
    ...current,
    name: trimmed,
    updatedAt: nowIso(),
  };
  await writeJsonAtomic(metaPath, next);
  return { name: trimmed };
}

export async function saveAnalysis(
  id: string,
  analysis: AnalysisResult,
): Promise<{ id: string }> {
  const metaPath = projectJsonPath(id);
  if (!(await pathExists(metaPath))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }
  // 검증 후 저장 (불변)
  const validated = AnalysisResultSchema.parse(analysis);

  // analysis.json은 한 번만 쓰는 게 원칙(불변). 이미 있으면 덮어쓰기 대신 거부.
  if (await pathExists(analysisJsonPath(id))) {
    throw new Error('이미 분석 결과가 저장되어 있습니다. 재분석이 필요하면 프로젝트를 다시 생성하세요.');
  }

  await writeJsonAtomic(analysisJsonPath(id), validated);

  // edit.json이 없으면 같은 내용으로 초기화 (작업본은 분석본 사본에서 시작).
  if (!(await pathExists(editJsonPath(id)))) {
    await writeJsonAtomic(editJsonPath(id), validated);
  }

  // 상태 갱신
  await updateProjectStatus(id, { status: 'analyzed' });
  return { id };
}

/**
 * Gemini 원본 응답(파싱 전 텍스트)을 프로젝트 폴더에 저장.
 * 사용자 감사용 — `analysis.raw.txt`로 저장. projectDir이 id 형식 검증.
 */
export async function saveAnalysisRaw(
  id: string,
  rawText: string,
): Promise<{ id: string }> {
  const dir = projectDir(id); // id 형식 검증 + 경로 반환
  if (!(await pathExists(projectJsonPath(id)))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }
  await ensureDir(dir);
  const target = join(dir, 'analysis.raw.txt');
  // 단순 plain text 쓰기 (한 번만 호출되므로 atomic 불필요)
  await writeFile(target, rawText, 'utf8');
  return { id };
}

/**
 * Gemini 토큰 사용량을 프로젝트 폴더에 저장 (`analysis.usage.json`).
 * 비용 추적/감사용. 분석 1회당 한 번 호출.
 */
export async function saveAnalysisUsage(
  id: string,
  usage: import('@shared/types').AnalysisUsage,
): Promise<{ id: string }> {
  const dir = projectDir(id);
  if (!(await pathExists(projectJsonPath(id)))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }
  await ensureDir(dir);
  await writeJsonAtomic(usageJsonPath(id), usage);
  return { id };
}

/**
 * 프로젝트 폴더 절대 경로 반환 (UI에서 shell.openPath용).
 */
export async function getProjectFolder(id: string): Promise<{ path: string }> {
  const dir = projectDir(id);
  if (!(await pathExists(projectJsonPath(id)))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }
  return { path: dir };
}

export async function saveEdit(
  id: string,
  edit: EditDecision,
  note?: string,
): Promise<{ id: string; snapshotCreated: boolean }> {
  const metaPath = projectJsonPath(id);
  if (!(await pathExists(metaPath))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }
  const validated = EditDecisionSchema.parse(edit);

  // 기존 edit.json이 있으면 직렬화 비교로 변경 여부 판단.
  let snapshotCreated = false;
  const editPath = editJsonPath(id);
  if (await pathExists(editPath)) {
    const previous = await readJson<unknown>(editPath);
    const prevJson = JSON.stringify(previous);
    const nextJson = JSON.stringify(validated);
    if (prevJson !== nextJson) {
      // 변경되었으니 이전 내용을 history에 스냅샷으로 보존.
      await ensureDir(historyDir(id));
      const stamp = isoForFilename(nowIso());
      const snapshotName = `edit-${stamp}.json`;
      await writeJsonAtomic(join(historyDir(id), snapshotName), {
        timestamp: nowIso(),
        note,
        snapshot: previous,
      });
      snapshotCreated = true;
    }
  }

  await writeJsonAtomic(editPath, validated);

  // updatedAt 갱신만 (status는 호출자가 별도로 관리).
  const current = ProjectSchema.parse(await readJson<unknown>(metaPath));
  await writeJsonAtomic(metaPath, { ...current, updatedAt: nowIso() });
  return { id, snapshotCreated };
}

export async function deleteProject(id: string, confirm: true): Promise<{ id: string }> {
  if (confirm !== true) {
    throw new Error('삭제 확인이 필요합니다.');
  }
  const dir = projectDir(id);
  if (!(await pathExists(dir))) {
    throw new Error('프로젝트를 찾을 수 없습니다.');
  }
  await rm(dir, { recursive: true, force: true });
  return { id };
}

export async function getHistory(id: string): Promise<HistorySnapshot[]> {
  const dir = historyDir(id);
  if (!(await pathExists(dir))) return [];
  const files = await readdir(dir);
  const snaps: HistorySnapshot[] = [];

  for (const filename of files) {
    if (!filename.startsWith('edit-') || !filename.endsWith('.json')) continue;
    let timestamp = filenameToIso(filename);
    let note: string | undefined;
    try {
      const raw = await readJson<{ timestamp?: string; note?: string }>(
        join(dir, filename),
      );
      if (typeof raw.timestamp === 'string') timestamp = raw.timestamp;
      if (typeof raw.note === 'string') note = raw.note;
    } catch {
      // 손상된 스냅샷이라도 파일명으로 진입은 가능하게 둠.
    }
    snaps.push({ filename, timestamp, note });
  }

  snaps.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return snaps;
}

export async function restoreFromHistory(
  id: string,
  filename: string,
): Promise<{ id: string; restoredFrom: string }> {
  if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    throw new Error('잘못된 스냅샷 파일명입니다.');
  }
  const snapshotPath = join(historyDir(id), filename);
  if (!(await pathExists(snapshotPath))) {
    throw new Error('해당 스냅샷을 찾을 수 없습니다.');
  }
  const raw = await readJson<{ snapshot?: unknown }>(snapshotPath);
  if (raw.snapshot === undefined) {
    throw new Error('스냅샷 형식이 올바르지 않습니다.');
  }
  // 검증 후 edit.json으로 복원. 직접 saveEdit 호출하면 또 history 스냅샷이
  // 생기므로(현재 edit이 보존됨) 그게 정상 동작.
  const decision = EditDecisionSchema.parse(raw.snapshot);
  await saveEdit(id, decision, `복원: ${filename}`);
  return { id, restoredFrom: filename };
}

// ============================================================================
// 테스트/검증용 헬퍼 (export)
// ============================================================================

/** 검증 스크립트에서 사용. 일반 코드에서는 부르지 말 것. */
export const __testing = {
  projectsRoot,
  projectDir,
  historyDir,
  tempDir,
  writeJsonAtomic,
  readJson,
  ensureDir,
  pathExists,
  copyFile, // 향후 자산 이동 시 사용
};
