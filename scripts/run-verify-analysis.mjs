// 분석 파이프라인 검증 러너.
// 전략:
//   1) tsc로 verify-analysis.ts + 의존 .ts 컴파일.
//      외부 의존(ffmpeg-static, electron 등)을 끌어오는 모듈은 컴파일에서 빼고,
//      tsc가 transitive로 거기 들어가지 않도록 스텁 .ts 파일을 우선 시켜 컴파일.
//   2) @shared/* alias를 상대 경로로 치환.
//   3) 컴파일된 .js에서 ./ffmpeg, ./gemini, ./settings, ../prompts/builder 의 require를
//      스텁 모듈로 리라이팅.
//   4) 스텁 모듈은 .dist-analysis 안에 직접 .js로 작성.
//   5) Node 실행.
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
const distDir = join(here, '.dist-analysis');
const projectRoot = join(here, '..');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

console.log('[verify-analysis] tsc 컴파일 중...');
try {
  execSync(
    'npx tsc -p scripts/tsconfig.verify-analysis.json --noEmitOnError false',
    {
      stdio: 'pipe',
      cwd: projectRoot,
    },
  );
} catch (e) {
  // tsc는 transitive resolution으로 builder/settings 모듈에 대해 타입 에러를 낼 수 있다.
  // 우리는 그 .js 출력은 어차피 스텁으로 덮어쓸 거라 emit만 받으면 OK.
  // tsc가 emit은 했는지 확인.
  const expectedFile = join(
    distDir,
    'src',
    'main',
    'services',
    'analysis-pipeline.js',
  );
  try {
    statSync(expectedFile);
    console.log('[verify-analysis] tsc는 타입 에러를 보고했지만 emit은 완료. 진행.');
  } catch {
    console.error('[verify-analysis] tsc emit 실패.');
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

// === 외부 의존 모듈 스텁 ===
// analysis-pipeline.js가 require하는 모듈들을 deps 오버라이드 가능한 빈 export로 대체.
// 실 코드에서는 deps 오버라이드 없이 호출되면 throw하지만, verify는 항상 deps로 오버라이드함.
const pipelineDir = join(distDir, 'src', 'main', 'services');
const promptsDir = join(distDir, 'src', 'main', 'prompts');
mkdirSync(promptsDir, { recursive: true });
mkdirSync(pipelineDir, { recursive: true });

writeFileSync(
  join(promptsDir, 'builder.js'),
  '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\nexports.buildAnalysisPrompt = function buildAnalysisPrompt() { return "STUB-PROMPT"; };\n',
);
writeFileSync(
  join(pipelineDir, 'ffmpeg.js'),
  '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\nexports.compressForAnalysis = function() { throw new Error("ffmpeg stub — overridden via deps"); };\n',
);
writeFileSync(
  join(pipelineDir, 'gemini.js'),
  '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\nexports.analyzeVideo = function() { throw new Error("gemini stub — overridden via deps"); };\n',
);
writeFileSync(
  join(pipelineDir, 'settings.js'),
  '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\nexports.getApiKeyPlain = function() { throw new Error("settings stub — overridden via deps"); };\n',
);

console.log('[verify-analysis] 실행...');
execSync('node scripts/.dist-analysis/scripts/verify-analysis.js', {
  stdio: 'inherit',
  cwd: projectRoot,
  env: { ...process.env },
});

rmSync(distDir, { recursive: true, force: true });
console.log('[verify-analysis] 완료. .dist-analysis 정리됨.');
