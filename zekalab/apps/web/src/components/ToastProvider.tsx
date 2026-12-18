import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastTone = "success" | "info" | "error";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastInput {
  message: string;
  tone?: ToastTone;
}

interface ToastContextValue {
  toast: (input: ToastInput) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const MAX_TOASTS = 3;
const AUTO_DISMISS_MS = 3000;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({ message, tone = "info" }: ToastInput) => {
      const id = nextIdRef.current++;
      setToasts((prev) => {
        const next = [...prev, { id, message, tone }];
        if (next.length > MAX_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_TOASTS);
          for (const e of evicted) {
            const t = timersRef.current.get(e.id);
            if (t !== undefined) {
              window.clearTimeout(t);
              timersRef.current.delete(e.id);
            }
          }
          return next.slice(next.length - MAX_TOASTS);
        }
        return next;
      });
      const timer = window.setTimeout(() => {
        dismiss(id);
      }, AUTO_DISMISS_MS);
      timersRef.current.set(id, timer);
    },
    [dismiss]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed right-4 bottom-20 z-[70] flex w-full max-w-[340px] flex-col gap-2 lg:right-6 lg:bottom-6"
      >
        {toasts.map((item) => {
          const toneStyle =
            item.tone === "success"
              ? "border-emerald-500/35 text-emerald-600 dark:text-emerald-400"
              : item.tone === "error"
                ? "border-rose-500/35 text-rose-600 dark:text-rose-400"
                : "border-[var(--border-hairline)] text-[#1D4ED8] dark:text-[#6B77E8]";

          const Icon =
            item.tone === "success" ? CheckCircle2 : item.tone === "error" ? XCircle : Info;

          return (
            <div
              key={item.id}
              role="status"
              className={`animate-toast-in pointer-events-auto flex items-center gap-2.5 rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-[0_12px_32px_rgba(0,0,0,0.16)] backdrop-blur-md dark:shadow-[0_14px_38px_rgba(0,0,0,0.55)] ${toneStyle}`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1 leading-snug text-[var(--text-primary)]">{item.message}</span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-0.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      toast: () => {},
    };
  }
  return ctx;
}
