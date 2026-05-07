/**
 * 시스템 폰트 목록 + family→파일 경로 매핑 서비스.
 *
 * - family 이름 목록은 `font-list`(cross-platform) 사용.
 * - family→파일 매핑은 OS별 폰트 디렉터리를 직접 스캔해서 파일명 기반으로 추론.
 *   font-list가 파일 경로를 주지 않기 때문에 직접 매칭이 필요.
 * - 매칭은 정규화된 키(소문자/공백/하이픈/언더스코어 제거) 비교.
 * - .ttc(컬렉션)는 family와 1:N이지만 v1은 첫 매칭만 사용.
 * - 매칭 실패한 family는 byFamily에서 누락 — UI에선 선택 가능하지만
 *   ffmpeg burn-in 시 fontfile= 대신 fontsdir= 폴백에 의존하게 됨.
 */

import { readdir, stat } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';
import { homedir } from 'node:os';
import fontList from 'font-list';
import type { SystemFontsResult } from '@shared/system';

// ============================================================================
// OS별 폰트 디렉터리
// ============================================================================

function getFontDirs(): string[] {
  const home = homedir();
  switch (process.platform) {
    case 'darwin':
      return [
        join(home, 'Library/Fonts'),
        '/Library/Fonts',
        '/System/Library/Fonts',
        '/System/Library/Fonts/Supplemental',
      ];
    case 'win32': {
      const winDir = process.env.WINDIR ?? 'C:\\Windows';
      return [
        join(winDir, 'Fonts'),
        // 사용자별 폰트 (Windows 10+)
        join(home, 'AppData/Local/Microsoft/Windows/Fonts'),
      ];
    }
    case 'linux':
    default:
      return [
        '/usr/share/fonts',
        '/usr/local/share/fonts',
        join(home, '.fonts'),
        join(home, '.local/share/fonts'),
      ];
  }
}

const FONT_EXTS = new Set(['.otf', '.ttf', '.ttc']);

// ============================================================================
// 디렉터리 재귀 스캔 (Linux는 서브폴더가 깊게 중첩됨)
// ============================================================================

async function scanFontDir(dir: string, out: string[], depth = 0): Promise<void> {
  if (depth > 6) return; // 폭주 방지
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      await scanFontDir(full, out, depth + 1);
    } else if (ent.isFile()) {
      const ext = extname(ent.name).toLowerCase();
      if (FONT_EXTS.has(ext)) {
        out.push(full);
      }
    }
  }
}

async function collectFontFiles(): Promise<string[]> {
  const dirs = getFontDirs();
  const files: string[] = [];
  await Promise.all(
    dirs.map(async (d) => {
      try {
        await stat(d);
      } catch {
        return;
      }
      await scanFontDir(d, files);
    }),
  );
  return files;
}

// ============================================================================
// family ↔ 파일명 매칭
// ============================================================================

/** 비교용 정규화: 소문자, 영숫자만 남김. "Apple SD Gothic Neo" ↔ "AppleSDGothicNeo" 매칭 위해. */
function normalizeKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
}

/** 파일명에서 후행 weight/style 토큰을 제거하고 family 추정. 예: "Pretendard-Bold.otf" → "Pretendard". */
function deriveFamilyFromFilename(file: string): string {
  return basename(file, extname(file));
}

/** Bold 가중치 우선 (자막 가독성). 그 외엔 Regular > 첫 매칭 순. */
function fontFileScore(file: string): number {
  const lower = basename(file).toLowerCase();
  // 작을수록 우선. Bold > SemiBold > Medium > Regular > 기타.
  if (/(^|[-_ ])bold([-_. ]|$)/.test(lower)) return 0;
  if (/semibold|demibold/.test(lower)) return 1;
  if (/medium/.test(lower)) return 2;
  if (/regular|^[^-_]+\.(otf|ttf|ttc)$/.test(lower)) return 3;
  if (/light|thin|extralight/.test(lower)) return 5;
  return 4;
}

/** family 이름 목록과 파일 목록을 받아 byFamily 맵 생성. */
function buildByFamily(
  families: string[],
  files: string[],
): Record<string, string> {
  // 정규화 키 → 후보 파일들
  const candidates = new Map<string, string[]>();
  for (const f of files) {
    const fileFamily = deriveFamilyFromFilename(f);
    // 파일명 전체와 하이픈/언더스코어 앞 부분 둘 다 후보 키로 등록
    const fullKey = normalizeKey(fileFamily);
    const baseKey = normalizeKey(fileFamily.split(/[-_]/)[0] ?? fileFamily);
    for (const k of new Set([fullKey, baseKey])) {
      if (!k) continue;
      const arr = candidates.get(k) ?? [];
      arr.push(f);
      candidates.set(k, arr);
    }
  }

  const byFamily: Record<string, string> = {};
  for (const family of families) {
    const key = normalizeKey(family);
    if (!key) continue;
    const matched = candidates.get(key);
    if (!matched || matched.length === 0) continue;
    // 점수 낮은 순 정렬, 첫 번째 사용
    const best = [...matched].sort((a, b) => fontFileScore(a) - fontFileScore(b))[0];
    byFamily[family] = best;
  }
  return byFamily;
}

// ============================================================================
// 정렬 (한국어 가나다 + 영문 알파벳, Pretendard 우선)
// ============================================================================

function sortFamilies(families: string[]): string[] {
  const dedup = Array.from(new Set(families.filter((f) => f.trim().length > 0)));
  // ko 로케일이 한글/영문 혼합 정렬을 가나다 → 알파벳 순으로 처리
  dedup.sort((a, b) => a.localeCompare(b, 'ko'));

  // Pretendard 우선 노출 (있을 경우)
  const PRETENDARD = 'Pretendard';
  const hasPretendard = dedup.some((f) => f === PRETENDARD);
  const filtered = dedup.filter((f) => f !== PRETENDARD);
  return hasPretendard ? [PRETENDARD, ...filtered] : filtered;
}

// ============================================================================
// 공개 API
// ============================================================================

export async function getSystemFonts(): Promise<SystemFontsResult> {
  const [rawFamilies, files] = await Promise.all([
    fontList.getFonts({ disableQuoting: true }).catch(() => [] as string[]),
    collectFontFiles().catch(() => [] as string[]),
  ]);

  // font-list는 OS에 따라 따옴표("Family Name")로 감싸서 반환할 수 있음.
  // disableQuoting:true여도 일부 백엔드에서 따옴표가 남을 수 있어 안전하게 strip.
  const cleaned = rawFamilies.map((name) =>
    name.replace(/^"+|"+$/g, '').trim(),
  );

  const families = sortFamilies(cleaned);
  const byFamily = buildByFamily(families, files);

  return { families, byFamily };
}
