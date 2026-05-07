import type { Segment } from '@shared/analysis';

/**
 * 렌더러용 시간축 유틸. `src/main/utils/time.ts` 와 동일한 의미를 유지.
 * 메인의 fs/Node API는 import 못 하므로 별도 모듈로 복제.
 *
 * G-601: segments는 원본 영상 기준, subtitles는 출력 영상 기준 시간.
 */

/** 초 → "MM:SS.s" 짧은 표시용 (편집기 라벨에 사용) */
export function formatShortTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const totalSec = Math.max(0, sec);
  const m = Math.floor(totalSec / 60);
  const s = totalSec - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

/** 초 → "HH:MM:SS.s" 긴 표시용 (헤더 등) */
export function formatLongTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00:00.0';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

/**
 * "MM:SS.s" 또는 "HH:MM:SS.s" 또는 "12.5" 같은 문자열을 초로 파싱.
 * 잘못된 형식이면 null. (예외 throw 대신 검증 친화적으로 null 반환)
 */
export function parseTimecode(input: string): number | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;

  // 단순 숫자 ("12.5", "0")
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const n = Number.parseFloat(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  // MM:SS(.s) 또는 HH:MM:SS(.s)
  const parts = trimmed.split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  const nums = parts.map((p) => Number.parseFloat(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  if (parts.length === 2) {
    const [m, s] = nums;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

/** segments들의 출력 영상 총 길이 (초) */
export function totalOutputDuration(segments: Segment[]): number {
  return segments.reduce((sum, s) => sum + Math.max(0, s.end - s.start), 0);
}

/**
 * 원본 영상 시간 → 출력 영상 시간.
 * 어떤 segment에도 속하지 않으면 null. (UI에서는 throw 대신 null로 표시 처리)
 */
export function originalToOutputTime(
  originalTime: number,
  segments: Segment[],
): number | null {
  let outputOffset = 0;
  for (const seg of segments) {
    if (originalTime >= seg.start && originalTime <= seg.end) {
      return outputOffset + (originalTime - seg.start);
    }
    if (originalTime > seg.end) {
      outputOffset += Math.max(0, seg.end - seg.start);
    }
  }
  return null;
}

/**
 * 출력 영상 시간 → 원본 영상 시간.
 * 출력 길이를 초과하면 null.
 */
export function outputToOriginalTime(
  outputTime: number,
  segments: Segment[],
): number | null {
  let consumed = 0;
  for (const seg of segments) {
    const segDuration = Math.max(0, seg.end - seg.start);
    if (outputTime <= consumed + segDuration) {
      return seg.start + (outputTime - consumed);
    }
    consumed += segDuration;
  }
  return null;
}

/** 0.1초 단위로 반올림 (시간 입력 클램프용) */
export function snapToDecisecond(sec: number): number {
  return Math.round(sec * 10) / 10;
}

/** 두 시간값을 [min, max] 범위로 클램프 후 0.1초 단위 반올림 */
export function clampTime(sec: number, min: number, max: number): number {
  return snapToDecisecond(Math.max(min, Math.min(max, sec)));
}
