// Knowledge 시스템 검증 러너.
// 전략:
//   1) tsc로 verify-knowledge.ts + 의존 .ts 컴파일 (no-emit-on-error 끄기).
//   2) @shared/* alias를 상대 경로로 치환.
//   3) `?raw` import는 tsx/tsc에서 파싱 못하므로:
//      - defaults-seed.ts를 stub으로 덮어써서 시드를 직접 지정.
//      - core/universal.md, output/format.md도 stub으로 덮어쓰기.
//   4) Node 실행.
import { execSync } from 'node:child_process';
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  statSync,
  rmSync,
  mkdirSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const distDir = join(here, '.dist-knowledge');
const projectRoot = join(here, '..');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

console.log('[verify-knowledge] tsc 컴파일 중...');
try {
  execSync('npx tsc -p scripts/tsconfig.verify-knowledge.json', {
    stdio: 'pipe',
    cwd: projectRoot,
  });
} catch (e) {
  // `?raw` import 때문에 tsc는 builder.ts/defaults-seed.ts에서 타입 에러를 낼 수 있다.
  // 우리는 stub으로 덮어쓸 거라 emit만 받으면 OK.
  const expectedFile = join(
    distDir,
    'src',
    'main',
    'services',
    'knowledge.js',
  );
  try {
    statSync(expectedFile);
    console.log(
      '[verify-knowledge] tsc 타입 에러 발생했지만 emit 완료. 진행.',
    );
  } catch {
    console.error('[verify-knowledge] tsc emit 실패.');
    process.stderr.write(e.stdout?.toString() ?? '');
    process.stderr.write(e.stderr?.toString() ?? '');
    process.exit(1);
  }
}

// alias 치환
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
  let changed = false;
  if (txt.includes('@shared/')) {
    const fileDir = dirname(f);
    const relToShared = relative(fileDir, sharedDir).replace(/\\/g, '/');
    const prefix = relToShared.startsWith('.')
      ? relToShared
      : `./${relToShared}`;
    txt = txt.replace(
      /(["'])@shared\/([^"']+)\1/g,
      (_, q, sub) => `${q}${prefix}/${sub}${q}`,
    );
    changed = true;
  }
  if (changed) writeFileSync(f, txt);
}

// === ?raw import 모듈을 stub으로 덮어쓰기 ===
const promptsDir = join(distDir, 'src', 'main', 'prompts');
const coreDir = join(promptsDir, 'core');
const outputDir = join(promptsDir, 'output');
mkdirSync(promptsDir, { recursive: true });
mkdirSync(coreDir, { recursive: true });
mkdirSync(outputDir, { recursive: true });

// defaults-seed: 검증에서 사용하는 시드 (최종 production과 동일하지 않아도 됨 — 동작만 확인).
writeFileSync(
  join(promptsDir, 'defaults-seed.js'),
  `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SEEDS = [
  { name: '01-channel-guideline.md', content: '# 채널 지침서 V6\\n\\n시드 내용 1' },
  { name: '02-meme-reference.md', content: '# 유행어 / 밈 자료\\n\\n시드 내용 2' },
];
`,
);

// universal/format은 builder가 ?raw로 import → stub 모듈로 덮어쓰기.
// builder.js는 require('./core/universal.md?raw')처럼 컴파일되지 않고
// require('./core/universal.md')로 컴파일되었을 것이므로 그 경로에 .md.js를 둘 순 없다.
// 대신 builder.js 안의 require(...)를 .md.stub 텍스트 import로 리라이트.
// builder.js는 esModuleInterop CJS emit으로:
//   const universal_md_raw_1 = __importDefault(require("./core/universal.md?raw"));
//   const format_md_raw_1 = __importDefault(require("./output/format.md?raw"));
// 형태. 이 라인 전체를 stub 객체로 교체.
const builderJsPath = join(promptsDir, 'builder.js');
let builderJs = readFileSync(builderJsPath, 'utf8');
builderJs = builderJs.replace(
  /const\s+universal_md_raw_\d+\s*=\s*__importDefault\(require\(["']\.\/core\/universal\.md\?raw["']\)\);/,
  'const universal_md_raw_1 = { default: "[STUB universal.md] segments는 원본 기준, subtitles는 출력 기준." };',
);
builderJs = builderJs.replace(
  /const\s+format_md_raw_\d+\s*=\s*__importDefault\(require\(["']\.\/output\/format\.md\?raw["']\)\);/,
  'const format_md_raw_1 = { default: "[STUB format.md] JSON으로만 응답하세요." };',
);
writeFileSync(builderJsPath, builderJs);

// defaults-seed.js는 위에서 이미 통째로 덮어썼지만, tsc emit이 같은 위치에 다시 쓸 수 있으니
// 시그니처 검사 후 한 번 더 덮어쓰기 안전.
writeFileSync(
  join(promptsDir, 'defaults-seed.js'),
  `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SEEDS = [
  { name: '01-channel-guideline.md', content: '# 채널 지침서 V6\\n\\n시드 내용 1' },
  { name: '02-meme-reference.md', content: '# 유행어 / 밈 자료\\n\\n시드 내용 2' },
];
`,
);

console.log('[verify-knowledge] 실행...');
execSync('node scripts/.dist-knowledge/scripts/verify-knowledge.js', {
  stdio: 'inherit',
  cwd: projectRoot,
  env: { ...process.env },
});

rmSync(distDir, { recursive: true, force: true });
console.log('[verify-knowledge] 완료. .dist-knowledge 정리됨.');
