import { app } from 'electron';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import type { CutOptions, FfmpegOptions, FfmpegProgress } from '@shared/ffmpeg';

/**
 * 번들된 폰트 디렉터리 경로 — libass에 fontsdir로 전달.
 * - dev: 프로젝트 루트의 resources/fonts
 * - prod: process.resourcesPath/resources/fonts (asarUnpack: resources/**)
 *
 * libass 자동 폰트 검색이 ffmpeg-static 빌드 옵션에 따라 시스템 폰트를 못 찾을 수도
 * 있어, 명시적으로 fontsdir을 주는 게 가장 확실. 폴더에 폰트가 없거나 경로 자체가
 * 없으면 그냥 시스템 폴백.
 */
function resolveFontsDir(): string | null {
  const candidates = [
    // dev: __dirname = out/main, 프로젝트 루트로 두 단계 위
    resolve(__dirname, '../../resources/fonts'),
    // prod (packaged): process.resourcesPath/resources/fonts
    app.isPackaged ? resolve(process.resourcesPath, 'resources/fonts') : null,
  ].filter((p): p is string => p !== null);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return null;
}

function resolveFfmpegPath(): string {
  if (!ffmpegStatic) {
    throw new Error('ffmpeg-static 바이너리를 찾을 수 없습니다.');
  }
  // 패키징된 앱: app.asar 안의 바이너리는 실행 불가 → app.asar.unpacked 경로로 치환 (G-003/G-006)
  return ffmpegStatic.replace('app.asar', 'app.asar.unpacked');
}

ffmpeg.setFfmpegPath(resolveFfmpegPath());

function normalizeProgress(raw: { percent?: number; timemark?: string }): FfmpegProgress {
  const pct = typeof raw.percent === 'number' && Number.isFinite(raw.percent) ? raw.percent : 0;
  return {
    percent: Math.max(0, Math.min(100, pct)),
    timemark: raw.timemark,
  };
}

function toUserError(err: Error, stderr: string): Error {
  const msg = err.message || '';
  if (msg.includes('ENOENT') || stderr.includes('No such file')) {
    return new Error('영상 파일을 찾을 수 없습니다.');
  }
  if (msg.includes('ENOSPC') || stderr.includes('No space left')) {
    return new Error('디스크 공간이 부족합니다.');
  }
  if (stderr.includes('Invalid data') || stderr.includes('Invalid argument')) {
    return new Error('영상 파일이 손상되었거나 지원하지 않는 형식입니다.');
  }
  if (stderr.includes('Permission denied')) {
    return new Error('파일 접근 권한이 없습니다.');
  }
  return new Error(`영상 처리 실패: ${msg || '알 수 없는 오류'}`);
}

function runCommand(
  command: ffmpeg.FfmpegCommand,
  output: string,
  onProgress?: FfmpegOptions['onProgress'],
  onStderr?: (line: string) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let stderr = '';
    command
      .on('stderr', (line: string) => {
        stderr += line + '\n';
        onStderr?.(line);
      })
      .on('progress', (raw: { percent?: number; timemark?: string }) => {
        if (onProgress) onProgress(normalizeProgress(raw));
      })
      .on('end', () => {
        if (onProgress) onProgress({ percent: 100 });
        resolve();
      })
      .on('error', (err: Error) => {
        reject(toUserError(err, stderr));
      })
      .save(output);
  });
}

export async function compressForAnalysis(
  input: string,
  output: string,
  opts: FfmpegOptions = {},
): Promise<void> {
  const command = ffmpeg(input)
    .videoCodec('libx264')
    .videoBitrate('500k')
    .size('1280x?')
    .fps(24)
    .audioCodec('aac')
    .audioBitrate('64k')
    .audioChannels(1)
    .outputOptions(['-preset', 'fast', '-movflags', '+faststart', '-pix_fmt', 'yuv420p']);
  await runCommand(command, output, opts.onProgress);
}

export async function cutSegment(
  input: string,
  start: number,
  end: number,
  output: string,
  opts: CutOptions = {},
): Promise<void> {
  if (end <= start) throw new Error('종료 시간은 시작 시간보다 커야 합니다.');
  const duration = end - start;
  const command = ffmpeg(input);
  if (opts.precise) {
    // 정확한 프레임 컷: -ss를 입력 뒤로 → 디코딩 후 컷 (G-301)
    command.seek(start).duration(duration);
    command
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions(['-preset', 'fast', '-pix_fmt', 'yuv420p']);
  } else {
    // 빠른 컷: -ss를 입력 앞으로 → 키프레임 단위 (G-301)
    command.seekInput(start).duration(duration);
    command.outputOptions(['-c', 'copy', '-avoid_negative_ts', 'make_zero']);
  }
  await runCommand(command, output, opts.onProgress);
}

export async function concatClips(
  clips: string[],
  output: string,
  opts: FfmpegOptions = {},
): Promise<void> {
  if (clips.length === 0) throw new Error('합칠 클립이 없습니다.');
  // concat demuxer는 동일 코덱·해상도·fps 가정 (G-303). 같은 소스에서 잘라낸 클립이면 OK.
  const listPath = join(tmpdir(), `m3-concat-${Date.now()}-${process.pid}.txt`);
  const listContent = clips.map((c) => `file '${c.replace(/'/g, "'\\''")}'`).join('\n') + '\n';
  await fs.writeFile(listPath, listContent, 'utf8');
  try {
    const command = ffmpeg()
      .input(listPath)
      .inputOptions(['-f', 'concat', '-safe', '0'])
      .outputOptions(['-c', 'copy']);
    await runCommand(command, output, opts.onProgress);
  } finally {
    await fs.unlink(listPath).catch(() => undefined);
  }
}

export async function convertToVertical(
  input: string,
  output: string,
  opts: FfmpegOptions = {},
): Promise<void> {
  // 9:16: 가운데 크롭 후 1080x1920로 스케일.
  // 가로/세로 영상 모두 안전하게 처리되도록 min() 사용.
  const filter = "crop='min(iw\\,ih*9/16)':'min(ih\\,iw*16/9)',scale=1080:1920:flags=lanczos";
  const command = ffmpeg(input)
    .videoFilters(filter)
    .videoCodec('libx264')
    .audioCodec('aac')
    .outputOptions(['-preset', 'fast', '-movflags', '+faststart', '-pix_fmt', 'yuv420p']);
  await runCommand(command, output, opts.onProgress);
}

export async function burnSubtitles(
  input: string,
  ass: string,
  output: string,
  opts: FfmpegOptions & { fontFile?: string } = {},
): Promise<void> {
  // ASS 필터 경로 이스케이프: ffmpeg는 콜론·쉼표·작은따옴표·백슬래시를 해석함
  const escape = (s: string): string =>
    s.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/,/g, '\\,');
  const escapedAss = escape(ass);

  // fontsdir 결정:
  // - opts.fontFile 있음 → 그 파일의 부모 디렉터리를 fontsdir로 사용 (사용자 폰트 우선)
  // - opts.fontFile 없음 → 번들된 resources/fonts 사용 (Pretendard 폴백)
  // 두 경로를 동시에 넘기면 libass 빌드에 따라 콜론 구분 지원 여부가 달라져 불안정.
  // 단일 디렉터리를 우선순위에 따라 하나만 선택하는 게 가장 안전.
  let fontsDir: string | null = null;
  if (opts.fontFile && existsSync(opts.fontFile)) {
    fontsDir = dirname(opts.fontFile);
  } else {
    fontsDir = resolveFontsDir();
  }

  // [진단] 폰트 경로 & 필터 구성 확인용 로그. 처리 결과 이상 시 여기를 먼저 체크.
  console.log('[burnSubtitles] ass file :', ass);
  console.log('[burnSubtitles] fontFile  :', opts.fontFile ?? '(none)');
  console.log('[burnSubtitles] fontsDir  :', fontsDir ?? '(not found — system fallback)');

  const filterParts = [`filename='${escapedAss}'`];
  if (fontsDir) {
    filterParts.push(`fontsdir='${escape(fontsDir)}'`);
  }
  // force_style은 \, 이스케이프가 fluent-ffmpeg 거치며 깨져서 ffmpeg가 필터 파싱
  // 단계에서 즉시 죽음. Bold=1은 이미 ass-styles.ts의 Style 라인에 직접 박혀있어
  // 별도 force_style 없이도 Bold 매칭. 폰트 매칭은 fontsdir로만 처리.
  const filter = `ass=${filterParts.join(':')}`;
  console.log('[burnSubtitles] vf filter :', filter);

  const command = ffmpeg(input)
    .videoFilters(filter)
    .videoCodec('libx264')
    .audioCodec('aac')
    .outputOptions(['-preset', 'fast', '-pix_fmt', 'yuv420p', '-loglevel', 'verbose']);

  // stderr 캡처 — error/warning/font 관련 라인 모두 통과시켜 진단 폭 넓힘.
  await runCommand(command, output, opts.onProgress, (line) => {
    if (/error|warning|fontselect|Using font|fallback|Pretendard|Cannot|Failed/i.test(line)) {
      console.log('[burnSubtitles][stderr]', line);
    }
  });
}

export const ffmpegInternal = { resolveFfmpegPath };
