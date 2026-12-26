import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [celebration, setCelebration] = useState(null);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, variant = 'success', duration = 3600) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
    if (duration > 0) {
      setTimeout(() => dismiss(id), duration);
    }
  }, [dismiss]);

  const celebrate = useCallback(({ title, subtitle, mascot = 'tara', duration = 2600 }) => {
    setCelebration({ title, subtitle, mascot, key: Date.now() });
    if (duration > 0) {
      setTimeout(() => setCelebration(null), duration);
    }
  }, []);

  const value = useMemo(
    () => ({
      toast: showToast,
      success: (msg) => showToast(msg, 'success'),
      error: (msg) => showToast(msg, 'error', 4800),
      info: (msg) => showToast(msg, 'info'),
      celebrate,
      closeCelebration: () => setCelebration(null),
      celebration,
    }),
    [showToast, celebrate, celebration]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Toast stack */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((t) => {
          const styles =
            t.variant === 'error'
              ? 'bg-red-500 border-red-700 text-white'
              : t.variant === 'info'
                ? 'bg-sky-500 border-sky-700 text-white'
                : 'bg-emerald-500 border-emerald-700 text-white';
          const Icon =
            t.variant === 'error' ? AlertCircle : t.variant === 'info' ? Info : CheckCircle2;
          return (
            <div
              key={t.id}
              className={`pointer-events-auto animate-pop-in flex max-w-md items-center gap-2.5 rounded-2xl border-2 border-b-4 px-4 py-3 text-sm font-bold shadow-lg ${styles}`}
            >
              <Icon className="h-5 w-5 shrink-0" strokeWidth={2.5} />
              <span className="flex-1">{t.message}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="rounded-lg p-0.5 opacity-80 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
