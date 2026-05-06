import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { CutOptions, FfmpegOptions, FfmpegProgress } from '@shared/ffmpeg';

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
): Promise<void> {
  return new Promise((resolve, reject) => {
    let stderr = '';
    command
      .on('stderr', (line: string) => {
        stderr += line + '\n';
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
  opts: FfmpegOptions = {},
): Promise<void> {
  // ASS 필터 경로 이스케이프: ffmpeg는 콜론·쉼표·작은따옴표·백슬래시를 해석함
  const escapedAss = ass
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/,/g, '\\,');
  const command = ffmpeg(input)
    .videoFilters(`ass='${escapedAss}'`)
    .videoCodec('libx264')
    .audioCodec('aac')
    .outputOptions(['-preset', 'fast', '-pix_fmt', 'yuv420p']);
  await runCommand(command, output, opts.onProgress);
}

export const ffmpegInternal = { resolveFfmpegPath };
