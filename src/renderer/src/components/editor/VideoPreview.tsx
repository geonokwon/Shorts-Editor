import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { formatLongTimecode } from '../../lib/time-axis';
import { useEditorStore } from '../../store/editor';

interface VideoPreviewProps {
  /** 원본 영상 절대 경로 (file://로 변환해서 src에 사용) */
  sourcePath: string;
  /** 영상 총 길이 (초). 메타데이터 로드 전 표시용 fallback. */
  sourceDuration: number;
}

/**
 * 외부에서 호출 가능한 명령형 핸들.
 * - seek: 특정 원본 시간으로 이동
 * - playRange: [start, end] 사이만 재생하고 자동 일시정지
 * - play / pause
 */
export interface VideoPreviewHandle {
  seek: (originalTime: number) => void;
  playRange: (start: number, end: number) => void;
  play: () => void;
  pause: () => void;
}

/** 윈도우 path → file:// URL. 한글/공백 안전. */
function toFileUrl(absPath: string): string {
  // 이미 file:// 면 그대로
  if (absPath.startsWith('file://')) return absPath;
  // POSIX 절대 경로
  if (absPath.startsWith('/')) {
    return `file://${encodeURI(absPath).replace(/#/g, '%23')}`;
  }
  // 윈도우 절대 경로 (C:\... 또는 C:/...)
  const normalized = absPath.replace(/\\/g, '/');
  return `file:///${encodeURI(normalized).replace(/#/g, '%23')}`;
}

const VideoPreview = forwardRef<VideoPreviewHandle, VideoPreviewProps>(
  function VideoPreview({ sourcePath, sourceDuration }, externalRef) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
    const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
    const isPlaying = useEditorStore((s) => s.isPlaying);
    const currentTime = useEditorStore((s) => s.currentTime);

    const [duration, setDuration] = useState<number>(sourceDuration);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isReady, setIsReady] = useState(false);

    // 구간 재생 모드: 도달 시 자동 정지할 종료 시각
    const stopAtRef = useRef<number | null>(null);

    /* ─── 외부 명령형 API ─── */
    useImperativeHandle(
      externalRef,
      () => ({
        seek: (originalTime: number): void => {
          const v = videoRef.current;
          if (!v) return;
          stopAtRef.current = null;
          const t = Math.max(0, Math.min(originalTime, v.duration || originalTime));
          v.currentTime = t;
        },
        playRange: (start: number, end: number): void => {
          const v = videoRef.current;
          if (!v) return;
          stopAtRef.current = end;
          const t = Math.max(0, Math.min(start, v.duration || start));
          v.currentTime = t;
          void v.play().catch(() => undefined);
        },
        play: (): void => {
          const v = videoRef.current;
          if (!v) return;
          stopAtRef.current = null;
          void v.play().catch(() => undefined);
        },
        pause: (): void => {
          const v = videoRef.current;
          if (!v) return;
          stopAtRef.current = null;
          v.pause();
        },
      }),
      [],
    );

    /* ─── 비디오 이벤트 → 스토어 동기화 ─── */
    const onTimeUpdate = useCallback((): void => {
      const v = videoRef.current;
      if (!v) return;
      const t = v.currentTime;
      setCurrentTime(t);
      // 구간 재생 종료 도달 시 자동 정지
      const stopAt = stopAtRef.current;
      if (stopAt !== null && t >= stopAt) {
        stopAtRef.current = null;
        v.pause();
      }
    }, [setCurrentTime]);

    const onPlay = useCallback((): void => setIsPlaying(true), [setIsPlaying]);
    const onPause = useCallback((): void => setIsPlaying(false), [setIsPlaying]);
    const onLoadedMetadata = useCallback((): void => {
      const v = videoRef.current;
      if (!v) return;
      if (Number.isFinite(v.duration)) setDuration(v.duration);
      setIsReady(true);
      setLoadError(null);
    }, []);
    const onError = useCallback((): void => {
      setLoadError(
        '영상 파일을 불러올 수 없습니다. 파일 경로가 올바른지 확인해주세요.',
      );
      setIsReady(false);
    }, []);

    /* ─── 컴포넌트 unmount 시 안전하게 정지 ─── */
    useEffect(() => {
      return () => {
        const v = videoRef.current;
        if (v && !v.paused) v.pause();
      };
    }, []);

    const togglePlay = useCallback((): void => {
      const v = videoRef.current;
      if (!v) return;
      stopAtRef.current = null;
      if (v.paused) {
        void v.play().catch(() => undefined);
      } else {
        v.pause();
      }
    }, []);

    const handleSeekBar = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>): void => {
        const v = videoRef.current;
        if (!v) return;
        stopAtRef.current = null;
        const next = Number.parseFloat(e.target.value);
        if (Number.isFinite(next)) {
          v.currentTime = next;
        }
      },
      [],
    );

    const fileUrl = toFileUrl(sourcePath);

    return (
      <section className="rounded-[var(--radius-card)] border border-line-soft bg-canvas-soft overflow-hidden">
        {/* 비디오 영역 */}
        <div className="relative aspect-video bg-canvas-sunk">
          {loadError ? (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="max-w-sm space-y-2 text-center">
                <p className="text-2xl" aria-hidden>
                  ⚠
                </p>
                <p className="kr-body text-sm text-danger">{loadError}</p>
                <p className="font-mono text-[11px] text-ink-faint break-all">
                  {sourcePath}
                </p>
              </div>
            </div>
          ) : (
            <video
              ref={videoRef}
              src={fileUrl}
              preload="metadata"
              playsInline
              onTimeUpdate={onTimeUpdate}
              onPlay={onPlay}
              onPause={onPause}
              onLoadedMetadata={onLoadedMetadata}
              onError={onError}
              className="h-full w-full"
            />
          )}

          {!isReady && !loadError && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <p className="text-xs text-ink-faint font-mono">영상 로딩 중…</p>
            </div>
          )}
        </div>

        {/* 컨트롤 */}
        <div className="border-t border-line-soft bg-canvas-soft/70 px-3 py-2.5 space-y-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              disabled={!isReady}
              className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-accent text-canvas hover:bg-accent-hot disabled:opacity-40 transition-colors"
              aria-label={isPlaying ? '일시정지' : '재생'}
              title={isPlaying ? '일시정지' : '재생'}
            >
              {isPlaying ? (
                <span className="text-xs leading-none" aria-hidden>
                  ❙❙
                </span>
              ) : (
                <span className="text-xs leading-none" aria-hidden>
                  ▶
                </span>
              )}
            </button>

            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.1}
              value={Math.min(currentTime, duration || currentTime)}
              onChange={handleSeekBar}
              disabled={!isReady}
              aria-label="재생 위치"
              className="flex-1 accent-accent"
            />

            <span className="mono text-xs text-ink-soft tabular-nums whitespace-nowrap">
              {formatLongTimecode(currentTime)} / {formatLongTimecode(duration)}
            </span>
          </div>

          <p className="text-[11px] text-ink-faint">
            구간/자막을 누르면 영상이 해당 시점으로 이동합니다.
          </p>
        </div>
      </section>
    );
  },
);

export default VideoPreview;
