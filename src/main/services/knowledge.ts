import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  KNOWLEDGE_FORBIDDEN_SUBSTRINGS,
  KNOWLEDGE_MAX_FILE_BYTES,
  KNOWLEDGE_NAME_PATTERN,
  type KnowledgeFile,
  type RestoreDefaultsMode,
} from '@shared/knowledge';
import { DEFAULT_SEEDS } from '../prompts/defaults-seed';

// ============================================================================
// 경로 / 이름 헬퍼
// ============================================================================

/**
 * Knowledge 루트 경로. 평소엔 `app.getPath('userData')/knowledge`.
 * `SHORTS_KNOWLEDGE_ROOT` 환경변수가 있으면 그걸 사용 (검증 스크립트 / 테스트용).
 * `app.whenReady()` 이후에만 호출되어야 함 — IPC 핸들러는 ready 이후 등록되므로 안전.
 */
export function knowledgeRoot(): string {
  const override = process.env.SHORTS_KNOWLEDGE_ROOT;
  if (override && override.trim()) return override;
  // electron은 lazy require — 검증 스크립트가 Electron 외부에서 import할 때
  // SHORTS_KNOWLEDGE_ROOT 환경변수가 있으면 electron 모듈을 건드리지 않음.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { app } = require('electron') as typeof import('electron');
  return join(app.getPath('userData'), 'knowledge');
}

function assertSafeName(name: string): void {
  if (!name || typeof name !== 'string') {
    throw new Error('파일명이 비어 있습니다.');
  }
  if (name.length > 200) {
    throw new Error('파일명이 너무 깁니다. (200자 이내)');
  }
  for (const sub of KNOWLEDGE_FORBIDDEN_SUBSTRINGS) {
    if (name.includes(sub)) {
      throw new Error('파일명에 사용할 수 없는 문자가 포함되어 있습니다.');
    }
  }
  if (!KNOWLEDGE_NAME_PATTERN.test(name)) {
    throw new Error(
      '파일명 형식이 올바르지 않습니다. (한글/영문/숫자/공백/_/-/. 만 허용, 확장자 .md 또는 .json)',
    );
  }
}

function kindFromName(name: string): 'md' | 'json' {
  return name.toLowerCase().endsWith('.json') ? 'json' : 'md';
}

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
 * 원자적 파일 쓰기: 같은 디렉터리에 .tmp 파일로 쓴 뒤 rename.
 * 같은 파일시스템 내 rename은 POSIX atomic이라 부분 쓰기 방지 (G-701).
 */
async function writeFileAtomic(filePath: string, data: string): Promise<void> {
  await ensureDir(join(filePath, '..'));
  const tmpPath = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(tmpPath, data, 'utf8');
  await rename(tmpPath, filePath);
}

function assertContentSize(content: string): void {
  // utf-8 byte length 측정. JS string은 UTF-16이라 byteLength 직접 측정 필요.
  const byteLength = Buffer.byteLength(content, 'utf8');
  if (byteLength > KNOWLEDGE_MAX_FILE_BYTES) {
    throw new Error(
      `파일 크기가 너무 큽니다. (${byteLength} bytes, 최대 ${KNOWLEDGE_MAX_FILE_BYTES} bytes)`,
    );
  }
}

async function fileMeta(name: string): Promise<KnowledgeFile> {
  const full = join(knowledgeRoot(), name);
  const s = await stat(full);
  return {
    name,
    size: s.size,
    modifiedAt: s.mtime.toISOString(),
    kind: kindFromName(name),
  };
}

// ============================================================================
// 시드 복사
// ============================================================================

/**
 * userData/knowledge가 없거나 비어있으면 시드 파일 복사.
 * 메인 프로세스 부팅 시 호출. 이미 파일이 있으면 무시.
 *
 * 반환값: 새로 복사된 파일 수.
 */
export async function ensureSeededOnFirstRun(): Promise<number> {
  const root = knowledgeRoot();
  await ensureDir(root);
  const entries = await readdir(root);
  // 사용자 파일이 하나라도 있으면 건드리지 않음 (md/json만 카운트).
  const meaningful = entries.filter((n) => /\.(md|json)$/i.test(n));
  if (meaningful.length > 0) return 0;

  const now = new Date();
  let copied = 0;
  for (const seed of DEFAULT_SEEDS) {
    const target = join(root, seed.name);
    await writeFileAtomic(target, seed.content);
    // mtime을 현재 시각으로 (사용자가 처음 본 시점)
    // writeFile은 자동으로 현재 시각 mtime을 설정하므로 추가 작업 불필요.
    void now;
    copied++;
  }
  return copied;
}

/**
 * 사용자 트리거 — 시드 복원.
 * - replace: 폴더 안 모든 *.md/*.json 제거 후 시드만 다시 복사.
 * - merge: 시드 파일 중 같은 이름이 없는 것만 추가 (기존 보존).
 */
export async function restoreDefaults(
  mode: RestoreDefaultsMode,
): Promise<{ copied: number }> {
  if (mode !== 'replace' && mode !== 'merge') {
    throw new Error('잘못된 복원 모드입니다.');
  }
  const root = knowledgeRoot();
  await ensureDir(root);

  if (mode === 'replace') {
    const entries = await readdir(root);
    for (const name of entries) {
      if (/\.(md|json)$/i.test(name)) {
        // 안전: 파일명을 검증해서 root 밖으로 빠질 수 없게.
        if (KNOWLEDGE_FORBIDDEN_SUBSTRINGS.some((s) => name.includes(s))) {
          continue;
        }
        await rm(join(root, name), { force: true });
      }
    }
  }

  let copied = 0;
  for (const seed of DEFAULT_SEEDS) {
    const target = join(root, seed.name);
    if (mode === 'merge' && (await pathExists(target))) continue;
    await writeFileAtomic(target, seed.content);
    copied++;
  }
  return { copied };
}

// ============================================================================
// CRUD
// ============================================================================

export async function listKnowledge(): Promise<KnowledgeFile[]> {
  const root = knowledgeRoot();
  if (!(await pathExists(root))) return [];

  const entries = await readdir(root, { withFileTypes: true });
  const out: KnowledgeFile[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!KNOWLEDGE_NAME_PATTERN.test(entry.name)) continue;
    try {
      out.push(await fileMeta(entry.name));
    } catch {
      // stat 실패한 항목은 스킵
    }
  }

  // 알파벳 순 (대소문자 구분 X)
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export async function readKnowledge(
  name: string,
): Promise<{ name: string; content: string }> {
  assertSafeName(name);
  const full = join(knowledgeRoot(), name);
  if (!(await pathExists(full))) {
    throw new Error('해당 지침 파일을 찾을 수 없습니다.');
  }
  const content = await readFile(full, 'utf8');
  return { name, content };
}

export async function uploadKnowledge(
  name: string,
  content: string,
): Promise<KnowledgeFile> {
  assertSafeName(name);
  if (typeof content !== 'string') {
    throw new Error('파일 내용이 올바르지 않습니다.');
  }
  assertContentSize(content);
  await ensureDir(knowledgeRoot());
  const full = join(knowledgeRoot(), name);
  await writeFileAtomic(full, content);
  return fileMeta(name);
}

export async function updateKnowledge(
  name: string,
  content: string,
): Promise<KnowledgeFile> {
  assertSafeName(name);
  if (typeof content !== 'string') {
    throw new Error('파일 내용이 올바르지 않습니다.');
  }
  assertContentSize(content);
  const full = join(knowledgeRoot(), name);
  if (!(await pathExists(full))) {
    throw new Error('해당 지침 파일을 찾을 수 없습니다.');
  }
  await writeFileAtomic(full, content);
  return fileMeta(name);
}

export async function renameKnowledge(
  oldName: string,
  newName: string,
): Promise<KnowledgeFile> {
  assertSafeName(oldName);
  assertSafeName(newName);
  if (oldName === newName) {
    return fileMeta(oldName);
  }
  const root = knowledgeRoot();
  const oldPath = join(root, oldName);
  const newPath = join(root, newName);
  if (!(await pathExists(oldPath))) {
    throw new Error('원본 파일을 찾을 수 없습니다.');
  }
  if (await pathExists(newPath)) {
    throw new Error('이미 같은 이름의 파일이 있습니다.');
  }
  await rename(oldPath, newPath);
  return fileMeta(newName);
}

export async function deleteKnowledge(
  name: string,
): Promise<{ name: string }> {
  assertSafeName(name);
  const full = join(knowledgeRoot(), name);
  if (!(await pathExists(full))) {
    throw new Error('해당 지침 파일을 찾을 수 없습니다.');
  }
  await rm(full, { force: true });
  return { name };
}

/**
 * 빌더가 호출하는 핵심 API: 모든 .md/.json을 알파벳 순으로 읽어
 * `### {filename}` 헤더와 함께 concat.
 *
 * 빈 폴더면 빈 문자열 반환 (호출자가 처리).
 */
export async function readAllKnowledgeAsPrompt(): Promise<string> {
  const files = await listKnowledge();
  if (files.length === 0) return '';
  const sections: string[] = [];
  for (const f of files) {
    try {
      const { content } = await readKnowledge(f.name);
      sections.push(`### ${f.name}\n\n${content.trim()}`);
    } catch {
      // 손상된 파일은 스킵하고 진행
    }
  }
  return sections.join('\n\n');
}

// ============================================================================
// 테스트/검증용
// ============================================================================

export const __testing = {
  knowledgeRoot,
  assertSafeName,
  assertContentSize,
  fileMeta,
  ensureDir,
  pathExists,
  DEFAULT_SEEDS,
};
