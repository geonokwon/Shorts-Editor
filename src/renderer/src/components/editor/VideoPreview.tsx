import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  forwardRef,
} from 'react';
import type { Subtitle } from '@shared/analysis';
import {
  formatLongTimecode,
  originalToOutputTime,
} from '../../lib/time-axis';
import { useEditorStore } from '../../store/editor';
import { usePreferencesStore } from '../../store/preferences';

interface VideoPreviewProps {
  /** 원본 영상 절대 경로 (app-media://로 변환해서 src에 사용) */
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

/**
 * 디스크 절대 경로 → app-media:// URL.
 * dev 서버(http://localhost) origin에선 <video src="file://..."> 가
 * Chromium 정책으로 차단되므로, main 프로세스에 등록한 커스텀 프로토콜로 라우팅.
 */
function toFileUrl(absPath: string): string {
  if (absPath.startsWith('app-media://')) return absPath;
  // POSIX: "/Users/.../foo.mp4" → "app-media://local/Users/.../foo.mp4"
  if (absPath.startsWith('/')) {
    return `app-media://local${encodeURI(absPath).replace(/#/g, '%23')}`;
  }
  // Windows: "C:\foo\bar.mp4" → "app-media://local/C:/foo/bar.mp4"
  const normalized = absPath.replace(/\\/g, '/');
  return `app-media://local/${encodeURI(normalized).replace(/#/g, '%23')}`;
}

const VideoPreview = forwardRef<VideoPreviewHandle, VideoPreviewProps>(
  function VideoPreview({ sourcePath, sourceDuration }, externalRef) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
    const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
    const isPlaying = useEditorStore((s) => s.isPlaying);
    const currentTime = useEditorStore((s) => s.currentTime);
    const subtitles = useEditorStore((s) => s.edit?.subtitles ?? []);
    const segments = useEditorStore((s) => s.edit?.segments ?? []);
    const updateSubtitle = useEditorStore((s) => s.updateSubtitle);

    const previewAreaRef = useRef<HTMLDivElement | null>(null);

    const [duration, setDuration] = useState<number>(sourceDuration);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isReady, setIsReady] = useState(false);

    // 구간 재생 모드: 도달 시 자동 정지할 종료 시각 (원본 영상 기준)
    const stopAtRef = useRef<number | null>(null);
    // rAF 폴링 핸들 — timeupdate 이벤트(~250ms)는 누락 가능성 있어 rAF로 보완
    const rafIdRef = useRef<number | null>(null);
    // setTimeout 백업 — rAF가 어떤 이유로 멈춰도 예상 종료 시각엔 반드시 정지
    const stopTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const cancelStopWatcher = useCallback((): void => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (stopTimeoutRef.current !== null) {
        clearTimeout(stopTimeoutRef.current);
        stopTimeoutRef.current = null;
      }
      stopAtRef.current = null;
    }, []);

    const startStopWatcher = useCallback((): void => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      const tick = (): void => {
        const v = videoRef.current;
        const stopAt = stopAtRef.current;
        if (!v || stopAt === null) {
          rafIdRef.current = null;
          return;
        }
        if (v.currentTime >= stopAt) {
          stopAtRef.current = null;
          rafIdRef.current = null;
          if (stopTimeoutRef.current !== null) {
            clearTimeout(stopTimeoutRef.current);
            stopTimeoutRef.current = null;
          }
          v.pause();
          return;
        }
        rafIdRef.current = requestAnimationFrame(tick);
      };
      rafIdRef.current = requestAnimationFrame(tick);
    }, []);

    /* ─── 외부 명령형 API ─── */
    useImperativeHandle(
      externalRef,
      () => ({
        seek: (originalTime: number): void => {
          const v = videoRef.current;
          if (!v) return;
          cancelStopWatcher();
          const t = Math.max(0, Math.min(originalTime, v.duration || originalTime));
          v.currentTime = t;
        },
        playRange: (start: number, end: number): void => {
          const v = videoRef.current;
          if (!v) return;
          // 새 구간 진입 — 기존 watcher 모두 정리하고 다시 셋업
          if (rafIdRef.current !== null) {
            cancelAnimationFrame(rafIdRef.current);
            rafIdRef.current = null;
          }
          if (stopTimeoutRef.current !== null) {
            clearTimeout(stopTimeoutRef.current);
            stopTimeoutRef.current = null;
          }
          stopAtRef.current = end;
          const t = Math.max(0, Math.min(start, v.duration || start));

          const beginPlayback = (): void => {
            void v.play().catch(() => undefined);
            startStopWatcher();
            // setTimeout 하드 백업 — rAF가 멈춰도 예상 종료 시각엔 반드시 정지.
            // 약간의 마진(+150ms) 둬서 rAF가 먼저 정지시키게 양보.
            const remainingSec = Math.max(0, end - v.currentTime);
            const playbackRate = v.playbackRate || 1;
            const ms = (remainingSec / playbackRate) * 1000 + 150;
            stopTimeoutRef.current = setTimeout(() => {
              stopTimeoutRef.current = null;
              if (rafIdRef.current !== null) {
                cancelAnimationFrame(rafIdRef.current);
                rafIdRef.current = null;
              }
              if (stopAtRef.current !== null) {
                stopAtRef.current = null;
                v.pause();
              }
            }, ms);
          };

          v.currentTime = t;
          // seek가 비동기일 수 있어 seeked 후 play 시작
          const onSeeked = (): void => {
            v.removeEventListener('seeked', onSeeked);
            beginPlayback();
          };
          if (Math.abs(v.currentTime - t) < 0.05) {
            // 거의 같은 위치 — 즉시 시작
            beginPlayback();
          } else {
            v.addEventListener('seeked', onSeeked);
          }
        },
        play: (): void => {
          const v = videoRef.current;
          if (!v) return;
          cancelStopWatcher();
          void v.play().catch(() => undefined);
        },
        pause: (): void => {
          const v = videoRef.current;
          if (!v) return;
          cancelStopWatcher();
          v.pause();
        },
      }),
      [cancelStopWatcher, startStopWatcher],
    );

    /* ─── 비디오 이벤트 → 스토어 동기화 ─── */
    const onTimeUpdate = useCallback((): void => {
      const v = videoRef.current;
      if (!v) return;
      setCurrentTime(v.currentTime);
    }, [setCurrentTime]);

    const onPlay = useCallback((): void => setIsPlaying(true), [setIsPlaying]);
    const onPause = useCallback((): void => {
      setIsPlaying(false);
      // 사용자가 명시적으로 일시정지하면 watcher도 종료
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    }, [setIsPlaying]);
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
        if (rafIdRef.current !== null) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        if (stopTimeoutRef.current !== null) {
          clearTimeout(stopTimeoutRef.current);
          stopTimeoutRef.current = null;
        }
        const v = videoRef.current;
        if (v && !v.paused) v.pause();
      };
    }, []);

    const togglePlay = useCallback((): void => {
      const v = videoRef.current;
      if (!v) return;
      cancelStopWatcher();
      if (v.paused) {
        void v.play().catch(() => undefined);
      } else {
        v.pause();
      }
    }, [cancelStopWatcher]);

    const handleSeekBar = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>): void => {
        const v = videoRef.current;
        if (!v) return;
        cancelStopWatcher();
        const next = Number.parseFloat(e.target.value);
        if (Number.isFinite(next)) {
          v.currentTime = next;
        }
      },
      [cancelStopWatcher],
    );

    const fileUrl = toFileUrl(sourcePath);

    /* ─── 자막 오버레이: 원본 currentTime → 출력 시간 환산 후 활성 자막 탐색 ─── */
    // 경계가 정확히 같을 때(s1.end === s2.start) 우선순위가 모호해지는 걸 방지하려고
    // end는 exclusive(<)로 비교한다. 즉 [start, end) 구간만 활성으로 본다.
    const activeSubtitleInfo = useMemo(() => {
      if (subtitles.length === 0) return null;
      const outT = originalToOutputTime(currentTime, segments);
      if (outT === null) return null;
      const idx = subtitles.findIndex(
        (s) => outT >= s.start && outT < s.end,
      );
      if (idx < 0) return null;
      return { index: idx, subtitle: subtitles[idx] };
    }, [subtitles, segments, currentTime]);

    // 드래그/입력으로 좌표 수정 — store에 patch
    const handleSubtitlePositionChange = useCallback(
      (index: number, patch: { x?: number; y?: number }) => {
        updateSubtitle(index, patch);
      },
      [updateSubtitle],
    );

    return (
      <section className="rounded-[var(--radius-card)] border border-line-soft bg-canvas-soft overflow-hidden">
        {/* 비디오 영역 — drag 기준 좌표계가 됨 */}
        <div ref={previewAreaRef} className="relative aspect-video bg-canvas-sunk">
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

          {/* 자막 오버레이 (편집 미리보기 — 최종 burn-in은 ffmpeg가 처리) */}
          {!loadError && activeSubtitleInfo && (
            <SubtitleOverlay
              subtitle={activeSubtitleInfo.subtitle}
              index={activeSubtitleInfo.index}
              previewAreaRef={previewAreaRef}
              onPositionChange={handleSubtitlePositionChange}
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
            구간/자막을 누르면 영상이 해당 시점으로 이동합니다. 자막을 직접 드래그해서 위치를 조정할 수 있어요.
          </p>
        </div>
      </section>
    );
  },
);

interface SubtitleOverlayProps {
  subtitle: Subtitle;
  index: number;
  previewAreaRef: React.RefObject<HTMLDivElement | null>;
  onPositionChange: (index: number, patch: { x?: number; y?: number }) => void;
}

function SubtitleOverlay({
  subtitle,
  index,
  previewAreaRef,
  onPositionChange,
}: SubtitleOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  // 드래그 중인 좌표(px) — 드래그 중엔 store 업데이트 throttling을 위해 로컬 상태로 보여주고,
  // 드래그 종료 시점에 onPositionChange로 최종 반영.
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [showBadge, setShowBadge] = useState(false);

  const defaultFontSize = usePreferencesStore(
    (s) => s.defaultSubtitleFontSize,
  );
  const fontSize = subtitle.fontSize ?? defaultFontSize;
  const lineGap = subtitle.lineGap; // px, undefined면 leading-tight(1.1em) 사용
  const text = subtitle.text;
  const emphasis = subtitle.emphasis ?? [];

  // 사용자가 텍스트에 "/" 를 넣으면 줄바꿈으로 처리 (앞뒤 공백 제거).
  // (시간 분할은 음성 싱크가 안 맞아서 비활성화됨)
  const lines = text
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  // 표시 좌표 — 드래그 중엔 dragPos, 아니면 subtitle.x/y, 둘 다 없으면 position enum 폴백
  const hasCustomPos =
    dragPos !== null ||
    (typeof subtitle.x === 'number' && typeof subtitle.y === 'number');
  const displayX = dragPos?.x ?? subtitle.x ?? 0;
  const displayY = dragPos?.y ?? subtitle.y ?? 0;

  // position enum 폴백 클래스 (custom pos 없을 때)
  const fallbackPosClass =
    subtitle.position === 'top'
      ? 'top-[8%] left-1/2 -translate-x-1/2'
      : subtitle.position === 'center'
        ? 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
        : 'bottom-[10%] left-1/2 -translate-x-1/2';

  /* ─── 드래그 핸들러 ─── */
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const area = previewAreaRef.current;
      const overlay = overlayRef.current;
      if (!area || !overlay) return;
      e.preventDefault();
      e.stopPropagation();

      const areaRect = area.getBoundingClientRect();
      const overlayRect = overlay.getBoundingClientRect();
      // 클릭 지점과 오버레이 좌상단의 offset
      const offsetX = e.clientX - overlayRect.left;
      const offsetY = e.clientY - overlayRect.top;

      overlay.setPointerCapture(e.pointerId);
      setShowBadge(true);

      const onMove = (ev: PointerEvent): void => {
        // 새 좌상단 좌표 (preview area 기준 px)
        let nx = ev.clientX - areaRect.left - offsetX;
        let ny = ev.clientY - areaRect.top - offsetY;
        // bound 안으로 클램프
        nx = Math.max(0, Math.min(areaRect.width - overlayRect.width, nx));
        ny = Math.max(0, Math.min(areaRect.height - overlayRect.height, ny));
        setDragPos({ x: Math.round(nx), y: Math.round(ny) });
      };
      const onUp = (ev: PointerEvent): void => {
        overlay.removeEventListener('pointermove', onMove);
        overlay.removeEventListener('pointerup', onUp);
        overlay.removeEventListener('pointercancel', onUp);
        try {
          overlay.releasePointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
        setDragPos((latest) => {
          if (latest) onPositionChange(index, { x: latest.x, y: latest.y });
          return null;
        });
        // 드래그 후 잠깐 더 표시
        setTimeout(() => setShowBadge(false), 1500);
      };
      overlay.addEventListener('pointermove', onMove);
      overlay.addEventListener('pointerup', onUp);
      overlay.addEventListener('pointercancel', onUp);
    },
    [previewAreaRef, index, onPositionChange],
  );

  // bottom 폴백일 때 실제 px 좌표를 보여주기 위해 측정. (쇼 배지용)
  const [measured, setMeasured] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (hasCustomPos) {
      setMeasured(null);
      return;
    }
    const area = previewAreaRef.current;
    const overlay = overlayRef.current;
    if (!area || !overlay) return;
    const areaRect = area.getBoundingClientRect();
    const overlayRect = overlay.getBoundingClientRect();
    setMeasured({
      x: Math.round(overlayRect.left - areaRect.left),
      y: Math.round(overlayRect.top - areaRect.top),
    });
  }, [hasCustomPos, subtitle.position, fontSize, lineGap, text, previewAreaRef]);

  const badgeX = hasCustomPos ? displayX : measured?.x ?? 0;
  const badgeY = hasCustomPos ? displayY : measured?.y ?? 0;

  const overlayStyle: React.CSSProperties = hasCustomPos
    ? {
        left: `${displayX}px`,
        top: `${displayY}px`,
      }
    : {};

  return (
    <>
      <div
        ref={overlayRef}
        onPointerDown={handlePointerDown}
        onPointerEnter={() => setShowBadge(true)}
        onPointerLeave={() => {
          if (dragPos === null) setShowBadge(false);
        }}
        className={`absolute select-none cursor-grab active:cursor-grabbing ${
          hasCustomPos ? '' : fallbackPosClass
        }`}
        style={{
          ...overlayStyle,
          touchAction: 'none',
          maxWidth: hasCustomPos ? '100%' : '90%',
          padding: '4px 12px',
        }}
        title="드래그해서 자막 위치를 옮길 수 있어요"
      >
        <p
          className="kr-body text-center text-white font-bold"
          style={{
            fontSize: `${fontSize}px`,
            lineHeight:
              typeof lineGap === 'number' ? `${fontSize + lineGap}px` : '1.1',
            textShadow:
              '0 0 4px rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.7), 0 2px 6px rgba(0,0,0,0.8)',
          }}
        >
          {lines.map((line, i) => (
            <span key={i} className="block">
              {renderEmphasized(line, emphasis)}
            </span>
          ))}
        </p>
      </div>

      {/* 좌표 / 크기 배지 */}
      {showBadge && (
        <div
          className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/70 px-2 py-1 font-mono text-[10px] text-white tabular-nums"
          aria-hidden
        >
          X {badgeX}px · Y {badgeY}px · {fontSize}px
          {typeof lineGap === 'number' ? ` · gap ${lineGap}px` : ''}
        </div>
      )}
    </>
  );
}

/** 강조 단어를 노란색으로 표시. 단순 substring 매치. */
function renderEmphasized(text: string, emphasis: string[]): React.ReactNode {
  if (emphasis.length === 0) return text;
  // 길이 긴 단어부터 처리해 부분 매치 충돌 방지
  const words = [...emphasis].sort((a, b) => b.length - a.length).filter(Boolean);
  if (words.length === 0) return text;
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'g');
  const parts = text.split(re);
  return parts.map((part, i) => {
    if (i % 2 === 1) {
      return (
        <span key={i} style={{ color: '#facc15' }}>
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export default VideoPreview;
