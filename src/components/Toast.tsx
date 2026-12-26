import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { ToastMessage } from '../types';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const toneClasses =
            toast.tone === 'error'
              ? 'border-red-300 dark:border-red-800/80 text-red-900 dark:text-red-200 bg-[var(--surface)]'
              : toast.tone === 'success'
                ? 'border-[var(--border-strong)] text-[var(--foreground)] bg-[var(--surface)]'
                : 'border-[var(--border)] text-[var(--foreground)] bg-[var(--surface)]';

          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 32, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
              className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-lg border shadow-md text-sm ${toneClasses}`}
            >
              <span className="leading-snug">{toast.text}</span>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className="text-[var(--muted)] hover:text-[var(--foreground)] p-0.5 rounded shrink-0 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
