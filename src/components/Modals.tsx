import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Folder,
  FolderPlus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { ACCENT_TONE_META, formatFileSize } from '../lib/classify';
import { browseFolders, uploadDriveFile } from '../lib/drive';
import {
  LIMITS,
  type AccentTone,
  type BreadcrumbNode,
  type ConfirmRequest,
  type DealRoom,
  type DriveItem,
} from '../types';

function ModalShell({
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  maxWidth?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full ${maxWidth} rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden animate-fade-up max-h-[90vh] flex flex-col`}
      >
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[var(--muted)] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Custom Confirmation Modal (Mandatory for all mutations/deletes) ---------- */

export function ConfirmModal({
  request,
  onClose,
}: {
  request: ConfirmRequest | null;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);

  if (!request) return null;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await request.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title={request.title} maxWidth="max-w-md" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          {request.destructive && (
            <AlertTriangle className="w-5 h-5 text-[var(--danger)] shrink-0 mt-0.5" />
          )}
          <p className="text-sm text-[var(--foreground-secondary)] leading-relaxed">
            {request.description}
          </p>
        </div>

        {request.itemNames && request.itemNames.length > 0 && (
          <ul className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--foreground)] space-y-1 max-h-36 overflow-y-auto">
            {request.itemNames.map((name, idx) => (
              <li key={idx} className="truncate font-medium">
                {name}
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className={`px-4 py-2 text-sm font-medium rounded-lg text-white disabled:opacity-50 cursor-pointer transition-colors ${
              request.destructive
                ? 'bg-[var(--danger)] hover:opacity-90'
                : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
            }`}
          >
            {busy ? 'Working…' : request.confirmLabel}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- Reusable Live Drive Folder Browser ---------- */

export function DriveFolderPickerWidget({
  token,
  selectedFolder,
  onSelectFolder,
  onAuthError,
  initialRootLabel = 'My Drive',
}: {
  token: string;
  selectedFolder: { id: string; name: string } | null;
  onSelectFolder: (folder: { id: string; name: string }) => void;
  onAuthError: (err: unknown) => void;
  initialRootLabel?: string;
}) {
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbNode[]>([
    { id: 'root', name: initialRootLabel },
  ]);
  const [query, setQuery] = useState('');
  const [folders, setFolders] = useState<DriveItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentParent = breadcrumbs[breadcrumbs.length - 1];

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await browseFolders(token, {
          parentId: currentParent.id,
          searchQuery: query.trim() || undefined,
        });
        if (active) setFolders(list);
      } catch (err) {
        onAuthError(err);
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load Drive folders.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, query ? 220 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [token, currentParent.id, query, onAuthError]);

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Google Drive folders…"
          className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
      </div>

      {/* Breadcrumbs */}
      {!query && (
        <div className="flex flex-wrap items-center gap-1 text-xs text-[var(--muted)]">
          {breadcrumbs.map((crumb, idx) => (
            <span key={crumb.id} className="inline-flex items-center gap-1">
              {idx > 0 && <ChevronRight className="w-3 h-3" />}
              <button
                type="button"
                onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                className={`hover:text-[var(--foreground)] cursor-pointer ${
                  idx === breadcrumbs.length - 1 ? 'font-medium text-[var(--foreground)]' : ''
                }`}
              >
                {crumb.name}
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Folder List */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] max-h-56 overflow-y-auto divide-y divide-[var(--border)]">
        {loading ? (
          <div className="p-4 text-xs text-[var(--muted)] text-center">
            Loading folders from Google Drive…
          </div>
        ) : error ? (
          <div className="p-4 text-xs text-[var(--danger)] text-center">{error}</div>
        ) : folders.length === 0 ? (
          <div className="p-4 text-xs text-[var(--muted)] text-center">
            {query ? 'No matching folders found.' : 'No subfolders inside this directory.'}
          </div>
        ) : (
          folders.map((folder) => {
            const isSelected = selectedFolder?.id === folder.id;
            return (
              <div
                key={folder.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                  isSelected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectFolder({ id: folder.id, name: folder.name })}
                  className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <Folder
                    className={`w-4 h-4 shrink-0 ${
                      isSelected ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                    }`}
                  />
                  <span className="text-sm text-[var(--foreground)] truncate">
                    {folder.name}
                  </span>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectFolder({ id: folder.id, name: folder.name })}
                    className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--accent)] hover:bg-[var(--surface)]'
                    }`}
                  >
                    {isSelected ? 'Selected' : 'Select'}
                  </button>
                  {!query && (
                    <button
                      type="button"
                      onClick={() =>
                        setBreadcrumbs((prev) => [
                          ...prev,
                          { id: folder.id, name: folder.name },
                        ])
                      }
                      className="p-1 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                      title="Open subfolder"
                      aria-label={`Open ${folder.name}`}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ---------- Create / Edit Deal Room Modal ---------- */

export function RoomFormModal({
  open,
  token,
  editingRoom,
  initialFolder,
  onClose,
  onSave,
  onAuthError,
}: {
  open: boolean;
  token: string;
  editingRoom: DealRoom | null;
  initialFolder?: { id: string; name: string } | null;
  onClose: () => void;
  onSave: (input: {
    title: string;
    clientName: string;
    description: string;
    driveFolderId: string;
    driveFolderName: string;
    accentTone: AccentTone;
  }) => Promise<void>;
  onAuthError: (err: unknown) => void;
}) {
  const [title, setTitle] = useState('');
  const [clientName, setClientName] = useState('');
  const [description, setDescription] = useState('');
  const [accentTone, setAccentTone] = useState<AccentTone>('cobalt');
  const [selectedFolder, setSelectedFolder] = useState<{ id: string; name: string } | null>(
    null
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (editingRoom) {
        setTitle(editingRoom.title);
        setClientName(editingRoom.clientName);
        setDescription(editingRoom.description);
        setAccentTone(editingRoom.accentTone);
        setSelectedFolder({
          id: editingRoom.driveFolderId,
          name: editingRoom.driveFolderName,
        });
      } else {
        setTitle(initialFolder?.name ?? '');
        setClientName('');
        setDescription('');
        setAccentTone('cobalt');
        setSelectedFolder(initialFolder ?? null);
      }
      setFormError(null);
    }
  }, [open, editingRoom, initialFolder]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFolder) {
      setFormError('Please select a Google Drive project folder.');
      return;
    }
    const cleanTitle = title.trim() || selectedFolder.name;
    const cleanClient = clientName.trim();
    if (!cleanClient) {
      setFormError('Please enter a client name.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await onSave({
        title: cleanTitle.slice(0, LIMITS.ROOM_TITLE_MAX),
        clientName: cleanClient.slice(0, LIMITS.CLIENT_NAME_MAX),
        description: description.trim().slice(0, LIMITS.ROOM_DESCRIPTION_MAX),
        driveFolderId: selectedFolder.id,
        driveFolderName: selectedFolder.name.slice(0, LIMITS.DRIVE_FOLDER_NAME_MAX),
        accentTone,
      });
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save deal room.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={editingRoom ? 'Edit deal room' : 'New deal room'}
      subtitle="Link a Google Drive project folder to organize its deliverables, decks, and specs."
      maxWidth="max-w-xl"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="room-title"
              className="block text-xs font-medium text-[var(--muted)] mb-1.5"
            >
              Room title
            </label>
            <input
              id="room-title"
              type="text"
              maxLength={LIMITS.ROOM_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={selectedFolder?.name || 'Q1 Brand Relaunch'}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>
          <div>
            <label
              htmlFor="client-name"
              className="block text-xs font-medium text-[var(--muted)] mb-1.5"
            >
              Client name *
            </label>
            <input
              id="client-name"
              type="text"
              required
              maxLength={LIMITS.CLIENT_NAME_MAX}
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Acme Corp"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="room-desc"
            className="block text-xs font-medium text-[var(--muted)] mb-1.5"
          >
            Short description
          </label>
          <textarea
            id="room-desc"
            rows={2}
            maxLength={LIMITS.ROOM_DESCRIPTION_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief executive overview displayed at the top of the deal room…"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-[var(--muted)] mb-1.5">
            Accent marker
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(ACCENT_TONE_META) as AccentTone[]).map((tone) => {
              const meta = ACCENT_TONE_META[tone];
              const active = accentTone === tone;
              return (
                <button
                  key={tone}
                  type="button"
                  onClick={() => setAccentTone(tone)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--foreground)]'
                      : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: meta.swatch }}
                  />
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-[var(--muted)]">
              Google Drive root folder *
            </span>
            {selectedFolder && (
              <span className="text-xs font-medium text-[var(--accent)] truncate max-w-[260px]">
                Selected: {selectedFolder.name}
              </span>
            )}
          </div>
          <DriveFolderPickerWidget
            token={token}
            selectedFolder={selectedFolder}
            onSelectFolder={(folder) => {
              setSelectedFolder(folder);
              if (!title.trim()) setTitle(folder.name);
            }}
            onAuthError={onAuthError}
          />
        </div>

        {formError && <p className="text-xs text-[var(--danger)]">{formError}</p>}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving…' : editingRoom ? 'Save changes' : 'Create deal room'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ---------- Ad-hoc Drive Folder Browser Modal ---------- */

export function BrowseDriveModal({
  open,
  token,
  onClose,
  onOpenFolder,
  onAuthError,
}: {
  open: boolean;
  token: string;
  onClose: () => void;
  onOpenFolder: (folder: { id: string; name: string }) => void;
  onAuthError: (err: unknown) => void;
}) {
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (open) setSelected(null);
  }, [open]);

  if (!open) return null;

  return (
    <ModalShell
      title="Browse Google Drive folder"
      subtitle="Open any folder directly without creating a saved deal room."
      maxWidth="max-w-lg"
      onClose={onClose}
    >
      <div className="space-y-4">
        <DriveFolderPickerWidget
          token={token}
          selectedFolder={selected}
          onSelectFolder={setSelected}
          onAuthError={onAuthError}
        />
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={() => {
              onOpenFolder({ id: 'root', name: 'My Drive' });
              onClose();
            }}
            className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            Open My Drive root
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selected}
              onClick={() => {
                if (!selected) return;
                onOpenFolder(selected);
                onClose();
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              Open folder
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- Upload Files Modal ---------- */

interface UploadQueueItem {
  id: string;
  file: File;
  progress: number;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
}

export function UploadModal({
  open,
  token,
  folderId,
  folderName,
  onClose,
  onUploaded,
  onAuthError,
}: {
  open: boolean;
  token: string;
  folderId: string;
  folderName: string;
  onClose: () => void;
  onUploaded: (count: number, uploadedItems: DriveItem[]) => void;
  onAuthError: (err: unknown) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (open) {
      setQueue([]);
      setUploading(false);
    }
  }, [open]);

  if (!open) return null;

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const added: UploadQueueItem[] = Array.from(files).map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(16).slice(2)}`,
      file,
      progress: 0,
      status: 'pending',
    }));
    setQueue((prev) => [...prev, ...added]);
  };

  const handleUploadAll = async () => {
    if (queue.length === 0) return;
    setUploading(true);
    let succeeded = 0;
    const uploadedItems: DriveItem[] = [];

    for (const entry of queue) {
      if (entry.status === 'done') continue;
      setQueue((prev) =>
        prev.map((q) => (q.id === entry.id ? { ...q, status: 'uploading', progress: 0 } : q))
      );
      try {
        const created = await uploadDriveFile(token, entry.file, folderId, (percent) => {
          setQueue((prev) =>
            prev.map((q) => (q.id === entry.id ? { ...q, progress: percent } : q))
          );
        });
        succeeded += 1;
        uploadedItems.push(created);
        setQueue((prev) =>
          prev.map((q) => (q.id === entry.id ? { ...q, status: 'done', progress: 100 } : q))
        );
      } catch (err) {
        onAuthError(err);
        setQueue((prev) =>
          prev.map((q) =>
            q.id === entry.id
              ? {
                  ...q,
                  status: 'error',
                  error: err instanceof Error ? err.message : 'Upload failed.',
                }
              : q
          )
        );
      }
    }

    setUploading(false);
    if (succeeded > 0) {
      onUploaded(succeeded, uploadedItems);
    }
  };

  const pendingCount = queue.filter((q) => q.status !== 'done').length;

  return (
    <ModalShell
      title="Upload deliverables"
      subtitle={`Uploading to Google Drive folder: ${folderName}`}
      maxWidth="max-w-lg"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
            isDragging
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-strong)] bg-[var(--background)]'
          }`}
        >
          <Upload className="w-7 h-7 text-[var(--muted)] mx-auto mb-2.5" />
          <p className="text-sm font-medium text-[var(--foreground)] mb-1">
            Drop files here to upload
          </p>
          <p className="text-xs text-[var(--muted)] mb-4">
            PDFs, decks, documents, spreadsheets, images, or archives.
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-50"
          >
            Choose files
          </button>
        </div>

        {queue.length > 0 && (
          <div className="rounded-lg border border-[var(--border)] divide-y divide-[var(--border)] max-h-52 overflow-y-auto">
            {queue.map((item) => (
              <div key={item.id} className="px-3.5 py-2.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate font-medium text-[var(--foreground)]">
                    {item.file.name}
                  </span>
                  <span className="text-[var(--muted)] font-mono-tabular shrink-0">
                    {item.status === 'done'
                      ? 'Uploaded'
                      : item.status === 'error'
                        ? 'Failed'
                        : item.status === 'uploading'
                          ? `${item.progress}%`
                          : formatFileSize(item.file.size)}
                  </span>
                </div>
                {item.status === 'uploading' && (
                  <div className="h-1 w-full bg-[var(--surface-subtle)] rounded overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-all"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}
                {item.error && <p className="text-[var(--danger)]">{item.error}</p>}
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={uploading || pendingCount === 0}
            onClick={handleUploadAll}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
          >
            {uploading
              ? 'Uploading…'
              : pendingCount > 0
                ? `Upload ${pendingCount} ${pendingCount === 1 ? 'file' : 'files'}`
                : 'Done'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- New Subfolder Modal ---------- */

export function NewFolderModal({
  open,
  parentName,
  onClose,
  onCreate,
}: {
  open: boolean;
  parentName: string;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setName('');
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onCreate(name.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Create subfolder"
      subtitle={`Inside Google Drive folder: ${parentName}`}
      maxWidth="max-w-md"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="new-folder-name"
            className="block text-xs font-medium text-[var(--muted)] mb-1.5"
          >
            Folder name
          </label>
          <input
            id="new-folder-name"
            type="text"
            autoFocus
            required
            maxLength={LIMITS.DRIVE_FOLDER_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="04 Final Deliverables"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            {saving ? 'Creating…' : 'Create folder'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ---------- Rename Modal (with explicit confirmation wording) ---------- */

export function RenameModal({
  item,
  onClose,
  onRename,
}: {
  item: DriveItem | null;
  onClose: () => void;
  onRename: (item: DriveItem, newName: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (item) setName(item.name);
  }, [item]);

  if (!item) return null;

  const unchanged = name.trim() === item.name || !name.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unchanged) return;
    setSaving(true);
    try {
      await onRename(item, name.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={`Rename ${item.category === 'folder' ? 'folder' : 'file'}`}
      subtitle={`Current name: ${item.name}`}
      maxWidth="max-w-md"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="rename-input"
            className="block text-xs font-medium text-[var(--muted)] mb-1.5"
          >
            New name
          </label>
          <input
            id="rename-input"
            type="text"
            autoFocus
            required
            maxLength={LIMITS.FILE_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>
        <p className="text-xs text-[var(--muted)]">
          Confirming will update this item&apos;s name directly in Google Drive.
        </p>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || unchanged}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Renaming…' : 'Confirm rename'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ---------- Move Item Modal ---------- */

export function MoveModal({
  item,
  token,
  currentFolderId,
  onClose,
  onMove,
  onAuthError,
}: {
  item: DriveItem | null;
  token: string;
  currentFolderId: string;
  onClose: () => void;
  onMove: (item: DriveItem, targetFolder: { id: string; name: string }) => Promise<void>;
  onAuthError: (err: unknown) => void;
}) {
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (item) setTarget(null);
  }, [item]);

  if (!item) return null;

  const invalid = !target || target.id === item.id || target.id === currentFolderId;

  const handleMove = async () => {
    if (!target || invalid) return;
    setMoving(true);
    try {
      await onMove(item, target);
      onClose();
    } finally {
      setMoving(false);
    }
  };

  return (
    <ModalShell
      title={`Move "${item.name}"`}
      subtitle="Select a destination folder in Google Drive."
      maxWidth="max-w-lg"
      onClose={onClose}
    >
      <div className="space-y-4">
        <DriveFolderPickerWidget
          token={token}
          selectedFolder={target}
          onSelectFolder={setTarget}
          onAuthError={onAuthError}
        />
        {target && target.id === currentFolderId && (
          <p className="text-xs text-[var(--muted)]">
            This item is already in the selected folder.
          </p>
        )}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={moving || invalid}
            onClick={handleMove}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
          >
            {moving ? 'Moving…' : 'Confirm move'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- Bulk Move Items Modal ---------- */

export function BulkMoveModal({
  open,
  count,
  token,
  currentFolderId,
  onClose,
  onConfirmMove,
  onAuthError,
}: {
  open: boolean;
  count: number;
  token: string;
  currentFolderId: string;
  onClose: () => void;
  onConfirmMove: (targetFolder: { id: string; name: string }) => Promise<void>;
  onAuthError: (err: unknown) => void;
}) {
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (open) setTarget(null);
  }, [open]);

  if (!open) return null;

  const invalid = !target || target.id === currentFolderId;

  const handleConfirm = async () => {
    if (!target || invalid) return;
    setMoving(true);
    try {
      await onConfirmMove(target);
      onClose();
    } finally {
      setMoving(false);
    }
  };

  return (
    <ModalShell
      title={`Move ${count} selected ${count === 1 ? 'item' : 'items'}`}
      subtitle="Select a destination folder in Google Drive."
      maxWidth="max-w-lg"
      onClose={onClose}
    >
      <div className="space-y-4">
        <DriveFolderPickerWidget
          token={token}
          selectedFolder={target}
          onSelectFolder={setTarget}
          onAuthError={onAuthError}
        />
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={moving || invalid}
            onClick={handleConfirm}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
          >
            {moving ? 'Moving…' : `Move ${count} ${count === 1 ? 'item' : 'items'}`}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

