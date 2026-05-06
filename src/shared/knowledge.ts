import type { IpcResponse } from './types';

/**
 * 사용자 지침 파일 메타데이터.
 * 실제 본문은 별도 read 호출로 가져옴 (목록 응답을 가볍게 유지).
 */
export interface KnowledgeFile {
  /** 파일명 (확장자 포함). 경로 미포함. */
  name: string;
  /** 바이트 크기. */
  size: number;
  /** 마지막 수정 시각 ISO. */
  modifiedAt: string;
  /** 확장자 분류 — md / json. */
  kind: 'md' | 'json';
}

/** 시드 복원 모드. replace=전부 비우고 재복사 / merge=시드만 추가(기존 보존). */
export type RestoreDefaultsMode = 'replace' | 'merge';

/**
 * IPCMap (G-401): knowledge 도메인 채널 → 인자/반환 타입.
 */
export interface KnowledgeIPCMap {
  'knowledge:list': {
    args: [];
    result: KnowledgeFile[];
  };
  'knowledge:read': {
    args: [name: string];
    result: { name: string; content: string };
  };
  'knowledge:upload': {
    args: [name: string, content: string];
    result: KnowledgeFile;
  };
  'knowledge:rename': {
    args: [oldName: string, newName: string];
    result: KnowledgeFile;
  };
  'knowledge:update': {
    args: [name: string, content: string];
    result: KnowledgeFile;
  };
  'knowledge:delete': {
    args: [name: string];
    result: { name: string };
  };
  'knowledge:restoreDefaults': {
    args: [mode: RestoreDefaultsMode];
    result: { copied: number };
  };
  'knowledge:openFolder': {
    args: [];
    result: { path: string };
  };
}

export type KnowledgeChannel = keyof KnowledgeIPCMap;
export type KnowledgeArgs<K extends KnowledgeChannel> =
  KnowledgeIPCMap[K]['args'];
export type KnowledgeResult<K extends KnowledgeChannel> =
  KnowledgeIPCMap[K]['result'];

/** 렌더러에서 사용할 knowledge API. preload contextBridge로 노출. */
export interface KnowledgeApi {
  list: () => Promise<IpcResponse<KnowledgeFile[]>>;
  read: (name: string) => Promise<IpcResponse<{ name: string; content: string }>>;
  upload: (
    name: string,
    content: string,
  ) => Promise<IpcResponse<KnowledgeFile>>;
  rename: (
    oldName: string,
    newName: string,
  ) => Promise<IpcResponse<KnowledgeFile>>;
  update: (
    name: string,
    content: string,
  ) => Promise<IpcResponse<KnowledgeFile>>;
  delete: (name: string) => Promise<IpcResponse<{ name: string }>>;
  restoreDefaults: (
    mode: RestoreDefaultsMode,
  ) => Promise<IpcResponse<{ copied: number }>>;
  openFolder: () => Promise<IpcResponse<{ path: string }>>;
}

// ============================================================================
// 정책 상수 — 메인/렌더러 양쪽에서 일관 사용
// ============================================================================

/** 허용 파일명 패턴: 한글/영문/숫자/공백/_/-/./, 확장자 .md 또는 .json. */
export const KNOWLEDGE_NAME_PATTERN: RegExp =
  /^[a-zA-Z0-9가-힣 _.\-]+\.(md|json)$/;

/** 한 파일 최대 크기 (bytes). 폭주 방지. */
export const KNOWLEDGE_MAX_FILE_BYTES = 1_048_576; // 1 MiB

/** 파일명에 절대 들어가면 안 되는 문자 (경로 인젝션 방어). */
export const KNOWLEDGE_FORBIDDEN_SUBSTRINGS: readonly string[] = [
  '..',
  '/',
  '\\',
];
