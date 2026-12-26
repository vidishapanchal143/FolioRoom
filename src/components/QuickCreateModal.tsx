import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Presentation, X } from 'lucide-react';
import { LIMITS } from '../types';

interface QuickCreateModalProps {
  open: boolean;
  folderName: string;
  onClose: () => void;
  onCreate: (name: string, kind: 'doc' | 'sheet' | 'slide') => Promise<void>;
}

const OPTIONS = [
  {
    id: 'doc' as const,
    label: 'Google Doc',
    desc: 'Brief, meeting notes, or technical spec',
    icon: FileText,
  },
  {
    id: 'slide' as const,
    label: 'Google Slides',
    desc: 'Client proposal or presentation deck',
    icon: Presentation,
  },
  {
    id: 'sheet' as const,
    label: 'Google Sheet',
    desc: 'Budget, tracker, or pricing matrix',
    icon: FileSpreadsheet,
  },
];

export function QuickCreateModal({
  open,
  folderName,
  onClose,
  onCreate,
}: QuickCreateModalProps) {
  const [kind, setKind] = useState<'doc' | 'sheet' | 'slide'>('doc');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (open) {
      setKind('doc');
      setName('');
      setCreating(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      await onCreate(name.trim(), kind);
      onClose();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden animate-fade-up"
      >
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
              New Google Workspace file
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Create directly inside “{folderName}”
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="space-y-2">
            {OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = kind === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKind(opt.id)}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-medium text-[var(--foreground)]">
                      {opt.label}
                    </div>
                    <div className="text-xs text-[var(--muted)]">{opt.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="quick-create-name"
              className="block text-xs font-medium text-[var(--muted)] mb-1.5"
            >
              Document title
            </label>
            <input
              id="quick-create-name"
              type="text"
              autoFocus
              required
              maxLength={LIMITS.FILE_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                kind === 'slide'
                  ? 'Q1 Executive Review Deck'
                  : kind === 'sheet'
                    ? 'Project Budget & Timeline'
                    : 'Project Requirements Spec'
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              {creating ? 'Creating…' : 'Create file'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
