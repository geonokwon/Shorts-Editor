// M5 검증 러너: scripts/verify-projects.ts를 컴파일 + alias 치환 + 실행.
// 외부 dep 없이 동작 (Node 22 기준).
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, statSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const distDir = join(here, '.dist');

// 1. clean + build
rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });
console.log('[verify] tsc 컴파일 중...');
execSync('npx tsc -p scripts/tsconfig.verify.json', {
  stdio: 'inherit',
  cwd: join(here, '..'),
});

// 2. 컴파일된 .js 파일들에서 @shared/* 경로를 상대 경로로 치환
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

const sharedDir = join(distDir, 'src', 'shared');
const files = walk(distDir);
for (const f of files) {
  let txt = readFileSync(f, 'utf8');
  if (txt.includes('@shared/')) {
    const fileDir = dirname(f);
    const relToShared = relative(fileDir, sharedDir).replace(/\\/g, '/');
    const prefix = relToShared.startsWith('.') ? relToShared : `./${relToShared}`;
    txt = txt.replace(/(["'])@shared\/([^"']+)\1/g, (_, q, sub) => `${q}${prefix}/${sub}${q}`);
    writeFileSync(f, txt);
  }
}

// 3. 실행
console.log('[verify] 실행...');
execSync('node scripts/.dist/scripts/verify-projects.js', {
  stdio: 'inherit',
  cwd: join(here, '..'),
  env: { ...process.env },
});

// 4. 정리
rmSync(distDir, { recursive: true, force: true });
console.log('[verify] 완료. .dist 정리됨.');
