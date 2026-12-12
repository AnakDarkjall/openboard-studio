import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import React from 'react';
import { useToastStore, type ToastVariant } from '../../store/toastStore';

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; icon: React.ReactNode }
> = {
  info: {
    container:
      'border-indigo-200 bg-white text-slate-800 dark:border-indigo-500/30 dark:bg-slate-900 dark:text-slate-100',
    icon: <Info className="h-4 w-4 shrink-0 text-indigo-500" />,
  },
  success: {
    container:
      'border-emerald-200 bg-white text-slate-800 dark:border-emerald-500/30 dark:bg-slate-900 dark:text-slate-100',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />,
  },
  warning: {
    container:
      'border-amber-200 bg-white text-slate-800 dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-100',
    icon: <TriangleAlert className="h-4 w-4 shrink-0 text-amber-500" />,
  },
  error: {
    container:
      'border-rose-200 bg-white text-slate-800 dark:border-rose-500/30 dark:bg-slate-900 dark:text-slate-100',
    icon: <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />,
  },
};

export const ToastContainer: React.FC = () => {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 left-1/2 z-50 flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant];
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-lg shadow-slate-900/10 backdrop-blur-md transition-all dark:shadow-black/40 ${style.container}`}
          >
            <div className="mt-0.5">{style.icon}</div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-5">{toast.title}</p>
              {toast.description && (
                <p className="text-xs leading-4 text-slate-500 dark:text-slate-400">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-md p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
