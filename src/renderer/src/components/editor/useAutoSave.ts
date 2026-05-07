import { useEffect, useRef } from 'react';
import type { EditDecision } from '@shared/types';
import { useEditorStore } from '../../store/editor';

interface UseAutoSaveArgs {
  projectId: string | null;
  edit: EditDecision | null;
  /** 변경 발생 후 저장까지의 debounce (ms). 기본 1000. */
  debounceMs?: number;
  /** 저장 실패 시 토스트 푸시 */
  onError?: (message: string) => void;
}

/**
 * edit가 dirty하게 변할 때마다 1초 debounce 후 saveEdit 호출.
 * 진행 중에 다시 변경되면 새 디바운스 타이머로 교체. 결과는 store에 markSaving/markSaved/markSaveError로 반영.
 *
 * 주의: dirty 플래그는 store가 mutator 실행 시 즉시 true로 셋팅. 자동 저장이 markSaved 호출하면 다시 false.
 */
export function useAutoSave({
  projectId,
  edit,
  debounceMs = 1000,
  onError,
}: UseAutoSaveArgs): void {
  const markSaving = useEditorStore((s) => s.markSaving);
  const markSaved = useEditorStore((s) => s.markSaved);
  const markSaveError = useEditorStore((s) => s.markSaveError);
  const dirty = useEditorStore((s) => s.dirty);

  const timerRef = useRef<number | null>(null);
  const inFlightRef = useRef<number>(0); // 발사된 저장 id (가장 최근 것만 채택)

  useEffect(() => {
    if (!projectId || !edit || !dirty) return;

    // 이전 타이머 취소
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      const myId = ++inFlightRef.current;
      markSaving();

      void window.api.projects
        .saveEdit(projectId, edit)
        .then((res) => {
          // 더 최신 저장이 발사된 경우 결과 무시
          if (myId !== inFlightRef.current) return;
          if (res.success) {
            markSaved(new Date().toISOString());
          } else {
            const msg = res.error ?? '저장 중 오류가 발생했습니다.';
            markSaveError(msg);
            onError?.(msg);
          }
        })
        .catch((err: unknown) => {
          if (myId !== inFlightRef.current) return;
          const msg = err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.';
          markSaveError(msg);
          onError?.(msg);
        });
    }, debounceMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [
    projectId,
    edit,
    dirty,
    debounceMs,
    markSaving,
    markSaved,
    markSaveError,
    onError,
  ]);
}

/**
 * 현재 dirty면 즉시 저장. (예: "처리 시작" 버튼이 떠나기 전 호출)
 * 반환: 저장 성공 여부.
 */
export async function flushAutoSave(
  projectId: string,
  edit: EditDecision,
): Promise<boolean> {
  const res = await window.api.projects.saveEdit(projectId, edit);
  return res.success;
}
