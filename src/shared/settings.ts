import type { IpcResponse } from '@shared/types';

export interface ApiKeyStatus {
  hasKey: boolean;
  /** "AIza••••••••XYZ" 형태의 마스킹된 미리보기. hasKey=false면 undefined. */
  maskedPreview?: string;
}

export interface SettingsSnapshot {
  apiKey: ApiKeyStatus;
  outputDir: string | undefined;
}

export interface ValidateKeyResult {
  ok: boolean;
  error?: string;
}

export type PickDirResult = { canceled: false; dir: string } | { canceled: true };

/**
 * IPCMap (G-401): 채널 이름 → 인자/반환 타입 매핑.
 * preload의 typed invoke 헬퍼와 메인의 핸들러 등록에서 함께 사용해 타입 일관성 보장.
 */
export interface IPCMap {
  'app:ping': {
    args: [];
    result: { message: string; timestamp: number };
  };
  'settings:get-snapshot': {
    args: [];
    result: SettingsSnapshot;
  };
  'settings:save-api-key': {
    args: [key: string];
    result: ApiKeyStatus;
  };
  'settings:clear-api-key': {
    args: [];
    result: { cleared: true };
  };
  'settings:validate-key': {
    args: [key: string];
    result: ValidateKeyResult;
  };
  'settings:set-output-dir': {
    args: [dir: string];
    result: { dir: string };
  };
  'settings:pick-output-dir': {
    args: [];
    result: PickDirResult;
  };
}

export type IpcChannel = keyof IPCMap;
export type IpcArgs<K extends IpcChannel> = IPCMap[K]['args'];
export type IpcResult<K extends IpcChannel> = IPCMap[K]['result'];

/** 렌더러에서 사용할 settings API 형태. preload contextBridge로 노출됨. */
export interface SettingsApi {
  getSnapshot: () => Promise<IpcResponse<SettingsSnapshot>>;
  saveApiKey: (key: string) => Promise<IpcResponse<ApiKeyStatus>>;
  clearApiKey: () => Promise<IpcResponse<{ cleared: true }>>;
  validateKey: (key: string) => Promise<IpcResponse<ValidateKeyResult>>;
  setOutputDir: (dir: string) => Promise<IpcResponse<{ dir: string }>>;
  pickOutputDir: () => Promise<IpcResponse<PickDirResult>>;
}
