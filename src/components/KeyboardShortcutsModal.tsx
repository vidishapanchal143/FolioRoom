import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutEntry {
  keys: string[];
  label: string;
  detail?: string;
}

const SHORTCUT_GROUPS: Array<{ title: string; entries: ShortcutEntry[] }> = [
  {
    title: 'Navigation & Search',
    entries: [
      { keys: ['⌘', 'K'], label: 'Open quick switcher', detail: 'Ctrl + K on Windows' },
      { keys: ['?'], label: 'Show keyboard shortcuts' },
      { keys: ['Esc'], label: 'Close modal, drawer, or exit presentation mode' },
    ],
  },
  {
    title: 'Deliverable Review',
    entries: [
      { keys: ['J', 'K'], label: 'Move focus to next or previous deliverable' },
      { keys: ['Enter'], label: 'Open focused deliverable in preview drawer' },
      { keys: ['←'], label: 'Previous deliverable in preview drawer' },
      { keys: ['→'], label: 'Next deliverable in preview drawer' },
      { keys: ['⌘', 'Enter'], label: 'Post review note or inline reply', detail: 'Ctrl + Enter' },
    ],
  },
  {
    title: 'Direct Manipulation',
    entries: [
      { keys: ['Drop'], label: 'Drag local files onto the deliverables grid to upload' },
      { keys: ['Drag'], label: 'Reorder Start Here pinned decks by their handle' },
      { keys: ['Click'], label: 'Select any file-linked activity row to preview it' },
    ],
  },
];

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden animate-fade-up"
      >
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)]">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-xl font-medium text-[var(--foreground)] leading-tight">
                Keyboard shortcuts
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Quick keys and workspace gestures for daily client reviews.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            aria-label="Close keyboard shortcuts"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                {group.title}
              </h3>
              <div className="rounded-lg border border-[var(--border)] divide-y divide-[var(--border)]">
                {group.entries.map((entry) => (
                  <div
                    key={entry.label}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="text-[var(--foreground)]">{entry.label}</p>
                      {entry.detail && (
                        <p className="text-[11px] text-[var(--muted)] mt-0.5">{entry.detail}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {entry.keys.map((key, idx) => (
                        <span key={`${entry.label}-${key}-${idx}`} className="inline-flex items-center gap-1">
                          {idx > 0 && (
                            <span className="text-[10px] text-[var(--muted)]">+</span>
                          )}
                          <kbd className="min-w-[24px] text-center px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-subtle)] font-mono-tabular text-[11px] font-medium text-[var(--foreground-secondary)]">
                            {key}
                          </kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="px-6 py-3 border-t border-[var(--border)] bg-[var(--surface-subtle)]/40 flex items-center justify-between text-[11px] text-[var(--muted)]">
          <span>
            Press <kbd className="px-1 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] font-mono-tabular text-[10px] text-[var(--foreground-secondary)]">?</kbd> anytime outside text inputs to toggle this guide.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
