import { analyzeVideo } from '../src/main/services/gemini';

const MINIMAL_PROMPT = `당신은 영상 편집 전문가입니다.
이 영상에서 가장 흥미로운 1~2개 구간을 골라 짧은 숏츠 편집안을 JSON으로 출력하세요.

반드시 다음 형식의 JSON만 출력 (다른 설명 금지):
{
  "title": "(15자 이내)",
  "hook": "(후크 한 문장)",
  "segments": [
    { "start": 0.0, "end": 5.0, "reason": "(30자 이내)" }
  ],
  "subtitles": [
    { "start": 0.0, "end": 2.0, "text": "(12자 이내)", "position": "bottom" }
  ],
  "music_mood": "upbeat"
}

- segments는 원본 영상 기준 시간 (초, 소수점 1자리)
- subtitles는 출력 영상 기준 시간 (segments를 합친 새 타임라인)
- 모든 시간은 number 타입`;

async function main(): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('GEMINI_API_KEY 환경변수가 필요합니다.');
    console.error('사용법: GEMINI_API_KEY=AIza... npx tsx scripts/verify-gemini.ts <video.mp4>');
    process.exit(1);
  }

  const videoPath = process.argv[2];
  if (!videoPath) {
    console.error('영상 파일 경로가 필요합니다.');
    console.error('사용법: GEMINI_API_KEY=AIza... npx tsx scripts/verify-gemini.ts <video.mp4>');
    process.exit(1);
  }

  console.log(`입력 영상: ${videoPath}`);
  console.log('Gemini 호출 (분석 완료까지 영상 길이에 따라 1~10분 소요)...\n');

  const startedAt = Date.now();
  try {
    const result = await analyzeVideo(apiKey, videoPath, MINIMAL_PROMPT, {
      onProgress: (p) => console.log(`  [${p.stage}] ${p.message ?? ''}`),
    });
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`\n=== 분석 완료 (${elapsed}s) ===\n`);
    console.log(JSON.stringify(result, null, 2));
    console.log(`\n검증: zod 통과, segments=${result.segments.length}, subtitles=${result.subtitles.length}`);
  } catch (err) {
    console.error('\n분석 실패:', err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();
