import {
  KNOWLEDGE_FORBIDDEN_SUBSTRINGS,
  KNOWLEDGE_MAX_FILE_BYTES,
  KNOWLEDGE_NAME_PATTERN,
  normalizeKnowledgeName,
  type KnowledgeFile,
} from '@shared/knowledge';

/** 사용자 입력/드롭 파일명을 백엔드 저장 형태(NFC)로 정규화. */
export function normalizeForUpload(name: string): string {
  return normalizeKnowledgeName(name).trim();
}

/** 파일명 검증 결과. 유효하면 ok=true, 아니면 사유 한국어 메시지. */
export interface NameValidation {
  ok: boolean;
  reason?: string;
}

/**
 * 사용자 입력 파일명을 백엔드 정책과 동일한 규칙으로 사전 검증.
 * (백엔드 `assertSafeName`이 최종 권위지만 UX 상 미리 거른다.)
 */
export function validateKnowledgeName(name: string): NameValidation {
  // macOS는 한글 파일명을 NFD로 주는 경우가 많음. NFC로 통일 후 검증.
  const normalized = normalizeKnowledgeName(name).trim();
  if (!normalized) return { ok: false, reason: '파일명을 입력해주세요.' };
  for (const bad of KNOWLEDGE_FORBIDDEN_SUBSTRINGS) {
    if (normalized.includes(bad)) {
      return {
        ok: false,
        reason: `파일명에 "${bad}" 문자는 사용할 수 없습니다.`,
      };
    }
  }
  if (!KNOWLEDGE_NAME_PATTERN.test(normalized)) {
    return {
      ok: false,
      reason:
        '확장자는 .md 또는 .json만 허용됩니다. 한글/영문/숫자/공백/_/-/. 만 사용해주세요.',
    };
  }
  return { ok: true };
}

/** 파일 크기 사전 검증. 바이트 기준. */
export function validateKnowledgeSize(bytes: number): NameValidation {
  if (bytes > KNOWLEDGE_MAX_FILE_BYTES) {
    return {
      ok: false,
      reason: `파일이 너무 큽니다. 최대 ${(KNOWLEDGE_MAX_FILE_BYTES / 1024).toFixed(0)}KB까지 업로드할 수 있어요.`,
    };
  }
  return { ok: true };
}

/** 파일명 → kind 추출. 검증 통과한 이름 기준이라고 가정. */
export function detectKind(name: string): 'md' | 'json' | undefined {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return undefined;
  const ext = name.slice(dot + 1).toLowerCase();
  if (ext === 'md' || ext === 'json') return ext;
  return undefined;
}

/** 정렬 키 종류. */
export type SortKey = 'name' | 'modifiedAt';

export function sortKnowledgeFiles(
  files: readonly KnowledgeFile[],
  key: SortKey,
): KnowledgeFile[] {
  const arr = [...files];
  if (key === 'name') {
    arr.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  } else {
    arr.sort(
      (a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt),
    );
  }
  return arr;
}

/**
 * JSON 본문이 유효한지 검사. 실패 시 사용자에게 보여줄 메시지 반환.
 * 위치 정보 포함 가능하면 "12번째 줄..." 식으로.
 */
export function validateJsonContent(content: string): NameValidation {
  try {
    JSON.parse(content);
    return { ok: true };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `JSON 형식이 올바르지 않습니다: ${raw}` };
  }
}
