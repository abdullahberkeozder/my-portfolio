import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  durationMs: number;
}

interface ToastContextValue {
  success: (message: string, durationMs?: number) => void;
  error: (message: string, durationMs?: number) => void;
  info: (message: string, durationMs?: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    const t = timers.current.get(id);
    if (t !== undefined) {
      window.clearTimeout(t);
      timers.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: string, ms: number) => {
      const existing = timers.current.get(id);
      if (existing !== undefined) window.clearTimeout(existing);
      const handle = window.setTimeout(() => dismiss(id), ms);
      timers.current.set(id, handle);
    },
    [dismiss]
  );

  const push = useCallback(
    (variant: ToastVariant, message: string, durationMs = 6000) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, variant, message, durationMs }]);
      scheduleDismiss(id, durationMs);
    },
    [scheduleDismiss]
  );

  useEffect(() => {
    const currentTimers = timers.current;
    return () => {
      currentTimers.forEach((handle) => window.clearTimeout(handle));
      currentTimers.clear();
    };
  }, []);

  const value: ToastContextValue = {
    success: (msg, ms) => push('success', msg, ms),
    error: (msg, ms) => push('error', msg, ms ?? 7500),
    info: (msg, ms) => push('info', msg, ms ?? 5000),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast-item toast-${t.variant}`}
            role={t.variant === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => {
              const handle = timers.current.get(t.id);
              if (handle !== undefined) window.clearTimeout(handle);
            }}
            onMouseLeave={() => scheduleDismiss(t.id, 2500)}
          >
            <span className="toast-icon" aria-hidden="true">
              {t.variant === 'success' && <CheckCircle2 size={18} />}
              {t.variant === 'error' && <AlertCircle size={18} />}
              {t.variant === 'info' && <Info size={18} />}
            </span>
            <span className="toast-msg">{t.message}</span>
            <button
              type="button"
              className="toast-close"
              aria-label="Dismiss notification"
              onClick={() => dismiss(t.id)}
            >
              <X size={14} />
            </button>
            <span
              className="toast-progress"
              style={{ animationDuration: `${t.durationMs}ms` }}
              aria-hidden="true"
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
