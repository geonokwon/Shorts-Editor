import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import {
  compressForAnalysis,
  cutSegment,
  concatClips,
  convertToVertical,
  burnSubtitles,
} from '../src/main/services/ffmpeg';

if (ffmpegStatic) ffmpeg.setFfmpegPath(ffmpegStatic);

async function generateDummyVideo(out: string, durationSec = 10): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    ffmpeg()
      .input(`testsrc=size=1920x1080:rate=30:duration=${durationSec}`)
      .inputOptions(['-f', 'lavfi'])
      .input(`sine=frequency=1000:duration=${durationSec}`)
      .inputOptions(['-f', 'lavfi'])
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions(['-pix_fmt', 'yuv420p', '-shortest'])
      .on('end', () => resolve())
      .on('error', reject)
      .save(out);
  });
}

async function generateAss(out: string): Promise<void> {
  const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,72,&H00FFFFFF,&H00FFFF00,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,0,2,30,30,160,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:03.00,Default,,0,0,0,,M3 verify
`;
  await fs.writeFile(out, ass, 'utf8');
}

async function fileSize(p: string): Promise<number> {
  return (await fs.stat(p)).size;
}

function progressLine(label: string) {
  return (p: { percent: number }) => process.stdout.write(`\r  ${label} ${p.percent.toFixed(0)}% `);
}

async function main(): Promise<void> {
  const argInput = process.argv[2];
  const workDir = await fs.mkdtemp(join(tmpdir(), 'm3-verify-'));
  console.log(`작업 디렉터리: ${workDir}`);

  let input: string;
  if (argInput) {
    input = argInput;
    console.log(`입력 영상: ${input}`);
  } else {
    input = join(workDir, 'dummy.mp4');
    console.log('더미 영상 생성 중 (lavfi testsrc + sine, 10초)...');
    await generateDummyVideo(input);
    console.log(`  → ${input} (${await fileSize(input)} bytes)`);
  }

  const compressed = join(workDir, 'compressed.mp4');
  console.log('\n[1/5] compressForAnalysis');
  await compressForAnalysis(input, compressed, { onProgress: progressLine('compress') });
  console.log(`\n  → ${compressed} (${await fileSize(compressed)} bytes)`);

  const cutFast = join(workDir, 'cut-fast.mp4');
  console.log('\n[2/5] cutSegment (fast, -c copy)');
  await cutSegment(input, 1, 5, cutFast);
  console.log(`  → ${cutFast} (${await fileSize(cutFast)} bytes)`);

  const cutPrecise = join(workDir, 'cut-precise.mp4');
  console.log('  cutSegment (precise, re-encode)');
  await cutSegment(input, 1, 5, cutPrecise, { precise: true });
  console.log(`  → ${cutPrecise} (${await fileSize(cutPrecise)} bytes)`);

  const clipA = join(workDir, 'clip-a.mp4');
  const clipB = join(workDir, 'clip-b.mp4');
  await cutSegment(input, 0, 3, clipA);
  await cutSegment(input, 3, 7, clipB);
  const concated = join(workDir, 'concat.mp4');
  console.log('\n[3/5] concatClips');
  await concatClips([clipA, clipB], concated);
  console.log(`  → ${concated} (${await fileSize(concated)} bytes)`);

  const vertical = join(workDir, 'vertical.mp4');
  console.log('\n[4/5] convertToVertical (9:16)');
  await convertToVertical(cutFast, vertical, { onProgress: progressLine('vertical') });
  console.log(`\n  → ${vertical} (${await fileSize(vertical)} bytes)`);

  const ass = join(workDir, 'sub.ass');
  await generateAss(ass);
  const burned = join(workDir, 'burned.mp4');
  console.log('\n[5/5] burnSubtitles');
  await burnSubtitles(vertical, ass, burned, { onProgress: progressLine('burn') });
  console.log(`\n  → ${burned} (${await fileSize(burned)} bytes)`);

  console.log('\n=== 검증 결과 ===');
  console.log('  ✓ 5개 함수 모두 통과');
  console.log(`\n임시 파일 위치: ${workDir}`);
  console.log('  (검증 후 직접 삭제하세요)');
}

main().catch((err) => {
  console.error('\n검증 실패:', err);
  process.exit(1);
});
