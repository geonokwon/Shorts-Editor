import { useState, useCallback } from 'react';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface UseToastReturn {
  toasts: ToastItem[];
  push: (kind: ToastKind, message: string) => void;
  dismiss: (id: number) => void;
}

const TOAST_LIFETIME_MS = 3000;

let nextId = 1;

/**
 * 라이브러리 없이 자체 구현한 토스트 큐.
 * 동시 여러 토스트 stack 가능, 3초 후 자동 사라짐.
 */
export function useToast(): UseToastReturn {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number): void => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: string): void => {
      const id = nextId++;
      setToasts((prev) => [...prev, { id, kind, message }]);
      window.setTimeout(() => {
        dismiss(id);
      }, TOAST_LIFETIME_MS);
    },
    [dismiss],
  );

  return { toasts, push, dismiss };
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export default function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div
      className="fixed top-4 right-4 z-[60] flex flex-col gap-2 pointer-events-none"
      role="region"
      aria-live="polite"
      aria-label="알림"
    >
      {toasts.map((t) => (
        <ToastView key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

interface ToastViewProps {
  toast: ToastItem;
  onDismiss: (id: number) => void;
}

function ToastView({ toast, onDismiss }: ToastViewProps) {
  const palette = paletteFor(toast.kind);
  return (
    <div
      className={`card-rise pointer-events-auto flex items-start gap-3 rounded-md border px-3.5 py-2.5 shadow-lg backdrop-blur-md min-w-[260px] max-w-sm ${palette.container}`}
      role="status"
    >
      <span className={`mt-0.5 text-base leading-none ${palette.icon}`} aria-hidden>
        {iconFor(toast.kind)}
      </span>
      <p className={`flex-1 kr-body text-sm ${palette.text}`}>{toast.message}</p>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className={`flex-none text-sm leading-none px-1 ${palette.close}`}
        aria-label="알림 닫기"
      >
        ×
      </button>
    </div>
  );
}

interface ToastPalette {
  container: string;
  text: string;
  icon: string;
  close: string;
}

function paletteFor(kind: ToastKind): ToastPalette {
  switch (kind) {
    case 'success':
      return {
        container: 'bg-canvas-soft/95 border-accent/40',
        text: 'text-ink',
        icon: 'text-accent',
        close: 'text-ink-faint hover:text-ink',
      };
    case 'error':
      return {
        container: 'bg-danger-soft/40 border-danger/50',
        text: 'text-danger',
        icon: 'text-danger',
        close: 'text-danger/60 hover:text-danger',
      };
    case 'info':
    default:
      return {
        container: 'bg-canvas-soft/95 border-cool/40',
        text: 'text-ink',
        icon: 'text-cool',
        close: 'text-ink-faint hover:text-ink',
      };
  }
}

function iconFor(kind: ToastKind): string {
  switch (kind) {
    case 'success':
      return '✓';
    case 'error':
      return '!';
    case 'info':
    default:
      return 'i';
  }
}
