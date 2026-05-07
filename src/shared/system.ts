import type { IpcResponse } from './types';

/**
 * 시스템 폰트 목록 결과.
 * - `families`: 가나다 정렬된 family 이름. 'Pretendard'가 있으면 최상단.
 * - `byFamily`: family → 대표 폰트 파일 절대 경로. ASS burn-in 시
 *   ffmpeg `fontfile=` 또는 `fontsdir=` 폴백으로 사용.
 *   매핑 실패한 family는 누락될 수 있음 — 이 경우 fontsdir 스캔에 의존.
 */
export interface SystemFontsResult {
  families: string[];
  byFamily: Record<string, string>;
}

/** IPCMap (G-401): system 도메인 채널 → 인자/반환 타입. */
export interface SystemIPCMap {
  'system:listFonts': {
    args: [];
    result: SystemFontsResult;
  };
}

export type SystemChannel = keyof SystemIPCMap;
export type SystemArgs<K extends SystemChannel> = SystemIPCMap[K]['args'];
export type SystemResult<K extends SystemChannel> = SystemIPCMap[K]['result'];

/** 렌더러에서 사용할 system API. preload contextBridge로 노출. */
export interface SystemApi {
  listFonts: () => Promise<IpcResponse<SystemFontsResult>>;
}
