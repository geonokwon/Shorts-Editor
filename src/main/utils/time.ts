import type { Segment } from '@shared/analysis';

export function secondsToTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00:00.0';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

export function timecodeToSeconds(tc: string): number {
  const parts = tc.split(':');
  if (parts.length !== 3) throw new Error(`잘못된 타임코드 형식: ${tc}`);
  const [h, m, s] = parts;
  const hours = Number.parseInt(h, 10);
  const minutes = Number.parseInt(m, 10);
  const seconds = Number.parseFloat(s);
  if (Number.isNaN(hours) || Number.isNaN(minutes) || Number.isNaN(seconds)) {
    throw new Error(`잘못된 타임코드 숫자: ${tc}`);
  }
  return hours * 3600 + minutes * 60 + seconds;
}

export function totalOutputDuration(segments: Segment[]): number {
  return segments.reduce((sum, s) => sum + (s.end - s.start), 0);
}

/**
 * 원본 영상 시간 → 출력 영상 시간으로 변환.
 * 어떤 segment에도 속하지 않으면 throw (G-601).
 */
export function originalToOutputTime(originalTime: number, segments: Segment[]): number {
  let outputOffset = 0;
  for (const seg of segments) {
    if (originalTime >= seg.start && originalTime <= seg.end) {
      return outputOffset + (originalTime - seg.start);
    }
    if (originalTime > seg.end) {
      outputOffset += seg.end - seg.start;
    }
  }
  throw new Error(`원본 시간 ${originalTime}초가 어떤 segment에도 속하지 않습니다.`);
}

/**
 * 출력 영상 시간 → 원본 영상 시간으로 변환.
 * 출력 길이를 초과하면 throw (G-601).
 */
export function outputToOriginalTime(outputTime: number, segments: Segment[]): number {
  let consumed = 0;
  for (const seg of segments) {
    const segDuration = seg.end - seg.start;
    if (outputTime <= consumed + segDuration) {
      return seg.start + (outputTime - consumed);
    }
    consumed += segDuration;
  }
  throw new Error(`출력 시간 ${outputTime}초가 총 출력 길이(${consumed}초)를 초과합니다.`);
}

/**
 * 한글 응답 후처리: 한글 글자 사이의 공백 제거 (G-203).
 * 예: "한 글 자" → "한글자"
 */
export function fixKoreanSpacing(text: string): string {
  return text.replace(/([가-힣])\s+([가-힣])/g, '$1$2');
}
