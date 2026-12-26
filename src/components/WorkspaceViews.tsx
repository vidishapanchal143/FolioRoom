import { Fragment, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Bookmark,
  Calendar,
  CheckSquare,
  ChevronDown,
  ExternalLink,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  GripVertical,
  Image,
  Layers,
  Link2,
  MessageSquareText,
  Pencil,
  Plus,
  Presentation,
  Square,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  formatFileSize,
  formatShortDate,
  getGoogleWorkspaceExportLabel,
  PHASE_LIST,
  PHASE_META,
  resolveEffectivePhase,
  resolveEffectiveStatus,
  STATUS_LIST,
  STATUS_META,
} from '../lib/classify';
import type {
  DeliverableCategory,
  DeliverablePhase,
  DeliverableStatus,
  DriveItem,
  FileMeta,
  PhaseRule,
  SortDirection,
  SortKey,
} from '../types';

export interface ViewCommonProps {
  items: DriveItem[];
  fileMeta: Record<string, FileMeta>;
  phaseRules: PhaseRule[];
  featuredFileIds: string[];
  favoriteFileIds?: Set<string>;
  commentCounts: Record<string, number>;
  viewCounts?: Record<string, number>;
  folderCounts?: Record<string, number>;
  focusedItemId?: string | null;
  selectedIds: Set<string>;
  canManageDrive: boolean;
  canPinFeatured: boolean;
  canEditStatus?: boolean;
  presentationMode?: boolean;
  compact?: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll?: () => void;
  onToggleFeatured: (fileId: string) => void;
  onToggleFavorite?: (fileId: string) => void;
  onOpenFolder: (folder: DriveItem) => void;
  onPreviewFile: (item: DriveItem) => void;
  onInlineStatusChange?: (item: DriveItem, status: DeliverableStatus) => Promise<void>;
  onInlineDueDateChange?: (item: DriveItem, dueDate: string) => Promise<void>;
  onQuickCreateInStatus?: (status: DeliverableStatus) => void;
  onCopyFileLink?: (item: DriveItem) => void;
  onRenameItem: (item: DriveItem) => void;
  onMoveItem: (item: DriveItem) => void;
  onTrashItem: (item: DriveItem) => void;
  onDropFileOnFolder: (fileId: string, folder: DriveItem) => void;
  onDropFileOnPhase: (fileId: string, phase: DeliverablePhase) => void;
}

export function CategoryIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: DeliverableCategory;
  className?: string;
}) {
  switch (category) {
    case 'folder':
      return <Folder className={className} />;
    case 'deck':
      return <Presentation className={className} />;
    case 'spec':
      return <FileCode2 className={className} />;
    case 'sheet':
      return <FileSpreadsheet className={className} />;
    case 'media':
      return <Image className={className} />;
    case 'archive':
      return <Archive className={className} />;
    case 'doc':
    default:
      return <FileText className={className} />;
  }
}

export function DeliverableCard({
  item,
  phase,
  summaryNote,
  dueDate,
  status,
  featured,
  favorite = false,
  selected,
  focused,
  commentCount,
  viewCount = 0,
  canManageDrive,
  canPinFeatured,
  presentationMode,
  compact,
  onToggleSelect,
  onToggleFeatured,
  onToggleFavorite,
  onOpenFolder,
  onPreviewFile,
  onCopyFileLink,
  onRenameItem,
  onMoveItem,
  onTrashItem,
}: {
  item: DriveItem;
  phase: DeliverablePhase;
  summaryNote?: string;
  dueDate?: string;
  status: keyof typeof STATUS_META;
  featured: boolean;
  favorite?: boolean;
  selected: boolean;
  focused?: boolean;
  commentCount: number;
  viewCount?: number;
  canManageDrive: boolean;
  canPinFeatured: boolean;
  presentationMode?: boolean;
  compact?: boolean;
  onToggleSelect: (id: string) => void;
  onToggleFeatured: (fileId: string) => void;
  onToggleFavorite?: (fileId: string) => void;
  onOpenFolder: (folder: DriveItem) => void;
  onPreviewFile: (item: DriveItem) => void;
  onCopyFileLink?: (item: DriveItem) => void;
  onRenameItem: (item: DriveItem) => void;
  onMoveItem: (item: DriveItem) => void;
  onTrashItem: (item: DriveItem) => void;
}) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const isFolder = item.category === 'folder';
  const showThumbnail = !isFolder && Boolean(item.thumbnailLink) && !thumbFailed;
  const statusMeta = STATUS_META[status];
  const todayIso = new Date().toISOString().slice(0, 10);
  const isOverdue = Boolean(dueDate && dueDate < todayIso && status !== 'approved');

  const handlePrimaryClick = () => {
    if (isFolder) onOpenFolder(item);
    else onPreviewFile(item);
  };

  return (
    <article
      data-item-id={item.id}
      draggable={canManageDrive && !presentationMode}
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-folioroom-file', item.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={`group card-interactive rounded-xl border bg-[var(--surface)] overflow-hidden flex flex-col ${
        selected || focused
          ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/60'
          : 'border-[var(--border)] hover:border-[var(--border-strong)]'
      }`}
    >
      <div className="relative">
        <button
          type="button"
          onClick={handlePrimaryClick}
          className={`relative w-full text-left overflow-hidden bg-[var(--surface-subtle)] border-b border-[var(--border)] cursor-pointer block ${
            compact ? 'aspect-[16/8]' : 'aspect-[16/10]'
          }`}
        >
          {showThumbnail ? (
            <img
              src={item.thumbnailLink}
              alt={`Preview of ${item.name}`}
              referrerPolicy="no-referrer"
              onError={() => setThumbFailed(true)}
              className="w-full h-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.045]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-5 bg-gradient-to-br from-[var(--surface)] to-[var(--surface-subtle)] text-[var(--muted)]">
              <CategoryIcon
                category={item.category}
                className={
                  isFolder
                    ? 'w-9 h-9 text-[var(--accent)] mb-2'
                    : 'w-8 h-8 text-[var(--muted)] mb-2'
                }
              />
              <span className="text-[11px] font-medium text-[var(--muted)]">
                {getGoogleWorkspaceExportLabel(item.mimeType)}
              </span>
            </div>
          )}
        </button>

        {/* Selection checkbox (hidden in presentation mode) */}
        {canManageDrive && !presentationMode && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(item.id);
            }}
            aria-label={selected ? `Deselect ${item.name}` : `Select ${item.name}`}
            className={`absolute top-2.5 left-2.5 p-1 rounded bg-[var(--surface)]/92 border border-[var(--border)] transition-opacity cursor-pointer ${
              selected ? 'opacity-100 text-[var(--accent)]' : 'opacity-0 group-hover:opacity-100 text-[var(--muted)]'
            }`}
          >
            {selected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
          </button>
        )}

        {/* Top-right toggles: personal favorite Bookmark + room Start Here Star */}
        {!isFolder && !presentationMode && (onToggleFavorite || canPinFeatured) && (
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
            {onToggleFavorite && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(item.id);
                }}
                title={favorite ? 'Remove from saved favorites' : 'Save to favorites'}
                aria-label={favorite ? `Remove ${item.name} from favorites` : `Save ${item.name} to favorites`}
                className={`p-1 rounded bg-[var(--surface)]/92 border border-[var(--border)] transition-opacity cursor-pointer ${
                  favorite
                    ? 'opacity-100 text-[var(--accent)]'
                    : 'opacity-0 group-hover:opacity-100 text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${favorite ? 'fill-current' : ''}`} />
              </button>
            )}
            {canPinFeatured && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFeatured(item.id);
                }}
                title={featured ? 'Unpin from Start Here' : 'Pin to Start Here'}
                aria-label={featured ? `Unpin ${item.name}` : `Pin ${item.name}`}
                className={`p-1 rounded bg-[var(--surface)]/92 border border-[var(--border)] transition-opacity cursor-pointer ${
                  featured
                    ? 'opacity-100 text-amber-600 dark:text-amber-400'
                    : 'opacity-0 group-hover:opacity-100 text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${featured ? 'fill-current' : ''}`} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className={`flex-1 flex flex-col justify-between ${compact ? 'p-3.5' : 'p-4'}`}>
        <div>
          <button
            type="button"
            onClick={handlePrimaryClick}
            className="text-left w-full cursor-pointer"
          >
            <h3
              className={`font-medium text-[var(--foreground)] group-hover:text-[var(--accent)] transition-colors line-clamp-1 ${
                compact ? 'text-sm' : 'text-[15px]'
              }`}
              title={item.name}
            >
              {item.name}
            </h3>
          </button>

          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--muted)]">
            <span>{CATEGORY_LABELS[item.category]}</span>
            {!isFolder && (
              <>
                <span aria-hidden="true">·</span>
                <span>{PHASE_META[phase].label.split(' ')[0]}</span>
                {status !== 'draft' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${statusMeta.textClass}`}>
                      {statusMeta.label}
                    </span>
                  </>
                )}
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formatShortDate(item.modifiedTime)}</span>
            {!isFolder && item.size && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatFileSize(item.size)}</span>
              </>
            )}
            {!isFolder && dueDate && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono-tabular ${
                    isOverdue ? 'text-red-700 dark:text-red-400 font-medium' : ''
                  }`}
                >
                  {isOverdue ? `Overdue ${dueDate}` : `Due ${dueDate}`}
                </span>
              </>
            )}
          </div>

          {summaryNote && !compact && (
            <p className="mt-2 text-xs text-[var(--foreground-secondary)] line-clamp-2 leading-relaxed">
              {summaryNote}
            </p>
          )}
        </div>

        <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs text-[var(--muted)] min-w-0">
            {commentCount > 0 && (
              <button
                type="button"
                onClick={() => onPreviewFile(item)}
                className="inline-flex items-center gap-1 hover:text-[var(--foreground)] cursor-pointer tabular-nums shrink-0"
                title="View review notes"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>{commentCount}</span>
              </button>
            )}
            {viewCount > 0 ? (
              <span
                className="inline-flex items-center gap-1 tabular-nums shrink-0"
                title={`${viewCount} client preview ${viewCount === 1 ? 'view' : 'views'}`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{viewCount}</span>
              </span>
            ) : status === 'in_review' || featured ? (
              <span className="text-[11px] text-amber-700 dark:text-amber-400 truncate">
                Not opened
              </span>
            ) : commentCount === 0 ? (
              <span className="truncate">{item.owners?.[0]?.displayName || 'Drive'}</span>
            ) : null}
          </div>

          {!presentationMode && (
            <div className="flex items-center gap-0.5 shrink-0">
              {onCopyFileLink && !isFolder && (
                <button
                  type="button"
                  onClick={() => onCopyFileLink(item)}
                  className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title="Copy direct link"
                  aria-label={`Copy direct link to ${item.name}`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                </button>
              )}
              {item.webViewLink && (
                <a
                  href={item.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
                  title="Open in Google Drive"
                  aria-label={`Open ${item.name} in Google Drive`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {canManageDrive && (
                <>
                  <button
                    type="button"
                    onClick={() => onRenameItem(item)}
                    className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                    title="Rename"
                    aria-label={`Rename ${item.name}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveItem(item)}
                    className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                    title="Move to folder"
                    aria-label={`Move ${item.name}`}
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onTrashItem(item)}
                    className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                    title="Move to trash"
                    aria-label={`Move ${item.name} to trash`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export function CardsView(props: ViewCommonProps) {
  const {
    items,
    fileMeta,
    phaseRules,
    featuredFileIds,
    commentCounts,
    viewCounts,
    folderCounts,
    focusedItemId,
    selectedIds,
  } = props;
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const folders = items.filter((item) => item.category === 'folder');
  const files = items.filter((item) => item.category !== 'folder');

  return (
    <div className="space-y-8">
      {folders.length > 0 && (
        <section>
          <h2 className="text-xs font-semibold text-[var(--muted)] mb-3">
            Folders ({folders.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {folders.map((folder) => {
              const isDropTarget = dragOverFolderId === folder.id;
              return (
                <div
                  key={folder.id}
                  onDragOver={(e) => {
                    if (
                      props.canManageDrive &&
                      e.dataTransfer.types.includes('application/x-folioroom-file')
                    ) {
                      e.preventDefault();
                      setDragOverFolderId(folder.id);
                    }
                  }}
                  onDragLeave={() =>
                    setDragOverFolderId((p) => (p === folder.id ? null : p))
                  }
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverFolderId(null);
                    const fileId = e.dataTransfer.getData('application/x-folioroom-file');
                    if (fileId && fileId !== folder.id) {
                      props.onDropFileOnFolder(fileId, folder);
                    }
                  }}
                  className={`group card-interactive flex items-center justify-between gap-2 px-3.5 py-3 rounded-lg border bg-[var(--surface)] ${
                    isDropTarget
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]'
                      : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => props.onOpenFolder(folder)}
                    className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <Folder className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    <span
                      className="text-sm font-medium text-[var(--foreground)] group-hover:text-[var(--accent)] truncate"
                      title={folder.name}
                    >
                      {folder.name}
                    </span>
                    {folderCounts && typeof folderCounts[folder.id] === 'number' && (
                      <span
                        className="ml-auto text-[11px] font-mono-tabular text-[var(--muted)] shrink-0"
                        title={`${folderCounts[folder.id]} ${
                          folderCounts[folder.id] === 1 ? 'item' : 'items'
                        }`}
                      >
                        {folderCounts[folder.id]}
                      </span>
                    )}
                  </button>
                  {props.canManageDrive && !props.presentationMode && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={() => props.onRenameItem(folder)}
                        className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                        aria-label={`Rename ${folder.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onTrashItem(folder)}
                        className="p-1 rounded text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                        aria-label={`Move ${folder.name} to trash`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {files.length > 0 && (
        <section>
          <h2 className="text-xs font-semibold text-[var(--muted)] mb-3">
            Deliverables &amp; files ({files.length})
          </h2>
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${
              props.compact ? 'xl:grid-cols-4 gap-3.5' : 'xl:grid-cols-3 gap-5'
            }`}
          >
            {files.map((item) => (
              <DeliverableCard
                key={item.id}
                item={item}
                phase={resolveEffectivePhase(item, fileMeta, phaseRules)}
                summaryNote={fileMeta[item.id]?.summaryNote}
                dueDate={fileMeta[item.id]?.dueDate}
                status={resolveEffectiveStatus(item.id, fileMeta)}
                featured={featuredFileIds.includes(item.id)}
                favorite={Boolean(props.favoriteFileIds?.has(item.id))}
                selected={selectedIds.has(item.id)}
                focused={focusedItemId === item.id}
                commentCount={commentCounts[item.id] ?? 0}
                viewCount={viewCounts?.[item.id] ?? 0}
                canManageDrive={props.canManageDrive}
                canPinFeatured={props.canPinFeatured}
                presentationMode={props.presentationMode}
                compact={props.compact}
                onToggleSelect={props.onToggleSelect}
                onToggleFeatured={props.onToggleFeatured}
                onToggleFavorite={props.onToggleFavorite}
                onOpenFolder={props.onOpenFolder}
                onPreviewFile={props.onPreviewFile}
                onCopyFileLink={props.onCopyFileLink}
                onRenameItem={props.onRenameItem}
                onMoveItem={props.onMoveItem}
                onTrashItem={props.onTrashItem}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export type IndexGroupBy = 'none' | 'status' | 'dueDate';

interface IndexTableViewProps extends ViewCommonProps {
  sortKey: SortKey;
  sortDir: SortDirection;
  groupBy?: IndexGroupBy;
  onSort: (key: SortKey) => void;
}

export function IndexTableView({
  items,
  fileMeta,
  phaseRules,
  featuredFileIds,
  favoriteFileIds,
  commentCounts,
  viewCounts,
  folderCounts,
  focusedItemId,
  selectedIds,
  canManageDrive,
  canEditStatus,
  presentationMode,
  compact,
  sortKey,
  sortDir,
  groupBy = 'none',
  onSort,
  onToggleSelect,
  onToggleSelectAll,
  onToggleFavorite,
  onOpenFolder,
  onPreviewFile,
  onInlineStatusChange,
  onCopyFileLink,
  onRenameItem,
  onMoveItem,
  onTrashItem,
}: IndexTableViewProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const weekIso = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const allSelected = items.length > 0 && items.every((i) => selectedIds.has(i.id));

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" />
    );
  };

  const groups = useMemo<{ id: string; label: string; toneClass?: string; rows: DriveItem[] }[]>(() => {
    if (groupBy === 'none') {
      return [{ id: 'all', label: '', rows: items }];
    }
    const buckets = new Map<string, { label: string; toneClass?: string; rows: DriveItem[] }>();
    const addTo = (key: string, label: string, row: DriveItem, toneClass?: string) => {
      const existing = buckets.get(key);
      if (existing) existing.rows.push(row);
      else buckets.set(key, { label, toneClass, rows: [row] });
    };

    if (groupBy === 'status') {
      const order: Array<{ key: string; label: string; toneClass?: string }> = [
        { key: 'changes_requested', label: STATUS_META.changes_requested.label, toneClass: STATUS_META.changes_requested.textClass },
        { key: 'in_review', label: STATUS_META.in_review.label, toneClass: STATUS_META.in_review.textClass },
        { key: 'draft', label: STATUS_META.draft.label, toneClass: STATUS_META.draft.textClass },
        { key: 'approved', label: STATUS_META.approved.label, toneClass: STATUS_META.approved.textClass },
        { key: 'folder', label: 'Subfolders' },
      ];
      for (const item of items) {
        if (item.category === 'folder') addTo('folder', 'Subfolders', item);
        else {
          const st = resolveEffectiveStatus(item.id, fileMeta);
          addTo(st, STATUS_META[st].label, item, STATUS_META[st].textClass);
        }
      }
      return order
        .map((o) => {
          const b = buckets.get(o.key);
          return b ? { id: o.key, ...b } : null;
        })
        .filter((x): x is { id: string; label: string; toneClass?: string; rows: DriveItem[] } => Boolean(x));
    }

    // groupBy === 'dueDate'
    const order = [
      { key: 'overdue', label: 'Overdue', toneClass: 'text-red-700 dark:text-red-400' },
      { key: 'week', label: 'Due within 7 days', toneClass: 'text-amber-700 dark:text-amber-400' },
      { key: 'later', label: 'Upcoming' },
      { key: 'done', label: 'Approved' },
      { key: 'none', label: 'No due date' },
      { key: 'folder', label: 'Subfolders' },
    ];
    for (const item of items) {
      if (item.category === 'folder') {
        addTo('folder', 'Subfolders', item);
        continue;
      }
      const st = resolveEffectiveStatus(item.id, fileMeta);
      const dd = fileMeta[item.id]?.dueDate;
      if (st === 'approved') addTo('done', 'Approved', item, 'text-emerald-700 dark:text-emerald-400');
      else if (dd && dd < todayIso) addTo('overdue', 'Overdue', item, 'text-red-700 dark:text-red-400');
      else if (dd && dd <= weekIso) addTo('week', 'Due within 7 days', item, 'text-amber-700 dark:text-amber-400');
      else if (dd) addTo('later', 'Upcoming', item);
      else addTo('none', 'No due date', item);
    }
    return order
      .map((o) => {
        const b = buckets.get(o.key);
        return b ? { id: o.key, ...b } : null;
      })
      .filter((x): x is { id: string; label: string; toneClass?: string; rows: DriveItem[] } => Boolean(x));
  }, [groupBy, items, fileMeta, todayIso, weekIso]);

  const colSpanCount = (canManageDrive && !presentationMode ? 1 : 0) + 6 + (!presentationMode ? 1 : 0);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-medium text-[var(--muted)]">
              {canManageDrive && !presentationMode && (
                <th className="py-2.5 pl-4 pr-1 w-9">
                  <button
                    type="button"
                    onClick={onToggleSelectAll}
                    aria-label={allSelected ? 'Deselect all' : 'Select all'}
                    className="text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                  >
                    {allSelected ? (
                      <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
              )}
              <th className="py-2.5 px-4">
                <button
                  type="button"
                  onClick={() => onSort('name')}
                  className="hover:text-[var(--foreground)] cursor-pointer whitespace-nowrap"
                >
                  Name{renderSortIcon('name')}
                </button>
              </th>
              <th className="py-2.5 px-3 hidden sm:table-cell">
                <button
                  type="button"
                  onClick={() => onSort('category')}
                  className="hover:text-[var(--foreground)] cursor-pointer whitespace-nowrap"
                >
                  Type{renderSortIcon('category')}
                </button>
              </th>
              <th className="py-2.5 px-3 hidden md:table-cell whitespace-nowrap">Phase</th>
              <th className="py-2.5 px-3 hidden md:table-cell">
                <button
                  type="button"
                  onClick={() => onSort('status')}
                  className="hover:text-[var(--foreground)] cursor-pointer whitespace-nowrap"
                >
                  Status{renderSortIcon('status')}
                </button>
              </th>
              <th className="py-2.5 px-3 text-right">
                <button
                  type="button"
                  onClick={() => onSort('modifiedTime')}
                  className="hover:text-[var(--foreground)] cursor-pointer whitespace-nowrap"
                >
                  Modified{renderSortIcon('modifiedTime')}
                </button>
              </th>
              <th className="py-2.5 px-3 text-right hidden sm:table-cell">
                <button
                  type="button"
                  onClick={() => onSort('size')}
                  className="hover:text-[var(--foreground)] cursor-pointer whitespace-nowrap"
                >
                  Size{renderSortIcon('size')}
                </button>
              </th>
              {!presentationMode && (
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] text-sm">
            {groups.map((group) => (
              <Fragment key={group.id}>
                {groupBy !== 'none' && (
                  <tr className="bg-[var(--surface-subtle)]/70">
                    <td
                      colSpan={colSpanCount}
                      className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"
                    >
                      <span className={group.toneClass ?? ''}>{group.label}</span>
                      <span className="ml-2 font-mono-tabular font-normal opacity-80">
                        {group.rows.length}
                      </span>
                    </td>
                  </tr>
                )}
                {group.rows.map((item) => {
                  const isFolder = item.category === 'folder';
                  const phase = resolveEffectivePhase(item, fileMeta, phaseRules);
                  const status = resolveEffectiveStatus(item.id, fileMeta);
                  const statusMeta = STATUS_META[status];
                  const dueDate = fileMeta[item.id]?.dueDate;
                  const isOverdue = Boolean(dueDate && dueDate < todayIso && status !== 'approved');
                  const comments = commentCounts[item.id] ?? 0;
                  const selected = selectedIds.has(item.id);
                  const focused = focusedItemId === item.id;
                  const favorite = Boolean(favoriteFileIds?.has(item.id));
                  return (
                <tr
                  key={item.id}
                  data-item-id={item.id}
                  draggable={canManageDrive && !presentationMode}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-folioroom-file', item.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  className={`group transition-colors ${
                    selected || focused
                      ? 'bg-[var(--accent-soft)]/70'
                      : 'hover:bg-[var(--surface-subtle)]/70'
                  } ${focused ? 'ring-1 ring-inset ring-[var(--accent)]' : ''} ${
                    compact ? 'h-9' : 'h-11'
                  }`}
                >
                  {canManageDrive && !presentationMode && (
                    <td className="pl-4 pr-1 py-2">
                      <button
                        type="button"
                        onClick={() => onToggleSelect(item.id)}
                        aria-label={selected ? `Deselect ${item.name}` : `Select ${item.name}`}
                        className="text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                      >
                        {selected ? (
                          <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                  )}
                  <td className="px-4 py-2 max-w-[340px]">
                    <button
                      type="button"
                      onClick={() => (isFolder ? onOpenFolder(item) : onPreviewFile(item))}
                      className="flex items-center gap-2.5 w-full text-left cursor-pointer min-w-0"
                    >
                      <CategoryIcon
                        category={item.category}
                        className={`w-4 h-4 shrink-0 ${
                          isFolder ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                        }`}
                      />
                      <span
                        className="truncate font-medium text-[var(--foreground)] group-hover:text-[var(--accent)]"
                        title={item.name}
                      >
                        {item.name}
                      </span>
                      {comments > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)] tabular-nums shrink-0 ml-1">
                          <MessageSquareText className="w-3 h-3" />
                          {comments}
                        </span>
                      )}
                      {!isFolder && (viewCounts?.[item.id] ?? 0) > 0 && (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)] tabular-nums shrink-0 ml-1"
                          title={`${viewCounts?.[item.id]} client views`}
                        >
                          <Eye className="w-3 h-3" />
                          {viewCounts?.[item.id]}
                        </span>
                      )}
                      {!isFolder &&
                        (viewCounts?.[item.id] ?? 0) === 0 &&
                        (status === 'in_review' || featuredFileIds.includes(item.id)) && (
                          <span className="text-[11px] text-amber-700 dark:text-amber-400 shrink-0 ml-1">
                            Unopened
                          </span>
                        )}
                      {isFolder && folderCounts && typeof folderCounts[item.id] === 'number' && (
                        <span className="text-[11px] font-mono-tabular text-[var(--muted)] shrink-0 ml-1">
                          {folderCounts[item.id]}
                        </span>
                      )}
                      {!isFolder && dueDate && (
                        <span
                          className={`text-[11px] font-mono-tabular shrink-0 ml-1 ${
                            isOverdue
                              ? 'text-red-700 dark:text-red-400 font-medium'
                              : 'text-[var(--muted)]'
                          }`}
                        >
                          {isOverdue ? `Overdue ${dueDate}` : `Due ${dueDate}`}
                        </span>
                      )}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-xs text-[var(--muted)] hidden sm:table-cell whitespace-nowrap">
                    {CATEGORY_LABELS[item.category]}
                  </td>
                  <td className="px-3 py-2 text-xs text-[var(--muted)] hidden md:table-cell whitespace-nowrap">
                    {isFolder ? '—' : PHASE_META[phase].label}
                  </td>
                  <td className="px-3 py-2 text-xs hidden md:table-cell whitespace-nowrap">
                    {isFolder ? (
                      <span className="text-[var(--muted)]">—</span>
                    ) : canEditStatus && onInlineStatusChange && !presentationMode ? (
                      <select
                        value={status}
                        aria-label={`Change status for ${item.name}`}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          void onInlineStatusChange(item, e.target.value as DeliverableStatus)
                        }
                        className={`px-2 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--surface)] cursor-pointer focus:outline-none focus:border-[var(--accent)] ${statusMeta.textClass}`}
                      >
                        {STATUS_LIST.map((s) => (
                          <option key={s} value={s} className="text-[var(--foreground)]">
                            {STATUS_META[s].label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={`font-medium ${statusMeta.textClass}`}>
                        {statusMeta.label}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-[var(--muted)] text-right font-mono-tabular whitespace-nowrap">
                    {formatShortDate(item.modifiedTime)}
                  </td>
                  <td className="px-3 py-2 text-xs text-[var(--muted)] text-right font-mono-tabular hidden sm:table-cell whitespace-nowrap">
                    {isFolder ? '—' : formatFileSize(item.size)}
                  </td>
                  {!presentationMode && (
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-0.5">
                        {onToggleFavorite && !isFolder && (
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(item.id)}
                            className={`p-1.5 rounded cursor-pointer ${
                              favorite
                                ? 'text-[var(--accent)]'
                                : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                            }`}
                            title={favorite ? 'Remove from favorites' : 'Save to favorites'}
                            aria-label={favorite ? `Remove ${item.name} from favorites` : `Save ${item.name} to favorites`}
                          >
                            <Bookmark className={`w-3.5 h-3.5 ${favorite ? 'fill-current' : ''}`} />
                          </button>
                        )}
                        {onCopyFileLink && !isFolder && (
                          <button
                            type="button"
                            onClick={() => onCopyFileLink(item)}
                            className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                            title="Copy direct link"
                            aria-label={`Copy direct link to ${item.name}`}
                          >
                            <Link2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {item.webViewLink && (
                          <a
                            href={item.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--foreground)]"
                            title="Open in Drive"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {canManageDrive && (
                          <>
                            <button
                              type="button"
                              onClick={() => onRenameItem(item)}
                              className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                              title="Rename"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveItem(item)}
                              className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                              title="Move"
                            >
                              <FolderInput className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onTrashItem(item)}
                              className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                              title="Trash"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PhaseSectionsView(props: ViewCommonProps) {
  const {
    items,
    fileMeta,
    phaseRules,
    featuredFileIds,
    commentCounts,
    viewCounts,
    folderCounts,
    focusedItemId,
    selectedIds,
  } = props;
  const [dragOverPhase, setDragOverPhase] = useState<DeliverablePhase | null>(null);
  const folders = items.filter((i) => i.category === 'folder');
  const files = items.filter((i) => i.category !== 'folder');

  const grouped = new Map<DeliverablePhase, DriveItem[]>();
  for (const phase of PHASE_LIST) grouped.set(phase, []);
  for (const file of files) {
    const phase = resolveEffectivePhase(file, fileMeta, phaseRules);
    grouped.get(phase)!.push(file);
  }

  return (
    <div className="space-y-10">
      {PHASE_LIST.map((phase) => {
        const list = grouped.get(phase) ?? [];
        const isDropTarget = dragOverPhase === phase;
        if (list.length === 0 && !isDropTarget && (!props.canPinFeatured || props.presentationMode)) {
          return null;
        }
        const meta = PHASE_META[phase];
        return (
          <section
            key={phase}
            onDragOver={(e) => {
              if (
                props.canPinFeatured &&
                e.dataTransfer.types.includes('application/x-folioroom-file')
              ) {
                e.preventDefault();
                setDragOverPhase(phase);
              }
            }}
            onDragLeave={() => setDragOverPhase((p) => (p === phase ? null : p))}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverPhase(null);
              const fileId = e.dataTransfer.getData('application/x-folioroom-file');
              if (fileId) props.onDropFileOnPhase(fileId, phase);
            }}
            className={`space-y-4 rounded-xl transition-colors ${
              isDropTarget
                ? 'p-4 -mx-4 bg-[var(--accent-soft)]/60 ring-1 ring-dashed ring-[var(--accent)]'
                : ''
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 pb-3 border-b border-[var(--border)]">
              <div>
                <h2 className="font-display text-xl font-medium text-[var(--foreground)] tracking-tight">
                  {meta.order}. {meta.label}
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">{meta.description}</p>
              </div>
              <span className="text-xs font-mono-tabular text-[var(--muted)] shrink-0">
                {list.length} {list.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {list.length === 0 ? (
              <p className="text-xs text-[var(--muted)] py-3">
                Drag a deliverable here to assign it to {meta.label}.
              </p>
            ) : (
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${
                  props.compact ? 'xl:grid-cols-4 gap-3.5' : 'gap-5'
                }`}
              >
                {list.map((item) => (
                  <DeliverableCard
                    key={item.id}
                    item={item}
                    phase={phase}
                    summaryNote={fileMeta[item.id]?.summaryNote}
                    dueDate={fileMeta[item.id]?.dueDate}
                    status={resolveEffectiveStatus(item.id, fileMeta)}
                    featured={featuredFileIds.includes(item.id)}
                    selected={selectedIds.has(item.id)}
                    focused={focusedItemId === item.id}
                    commentCount={commentCounts[item.id] ?? 0}
                    viewCount={viewCounts?.[item.id] ?? 0}
                    canManageDrive={props.canManageDrive}
                    canPinFeatured={props.canPinFeatured}
                    presentationMode={props.presentationMode}
                    compact={props.compact}
                    onToggleSelect={props.onToggleSelect}
                    favorite={Boolean(props.favoriteFileIds?.has(item.id))}
                    onToggleFavorite={props.onToggleFavorite}
                    onToggleFeatured={props.onToggleFeatured}
                    onOpenFolder={props.onOpenFolder}
                    onPreviewFile={props.onPreviewFile}
                    onCopyFileLink={props.onCopyFileLink}
                    onRenameItem={props.onRenameItem}
                    onMoveItem={props.onMoveItem}
                    onTrashItem={props.onTrashItem}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}

      {folders.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[var(--border)]">
            <h2 className="font-display text-xl font-medium text-[var(--foreground)] tracking-tight">
              Subfolders
            </h2>
            <span className="text-xs font-mono-tabular text-[var(--muted)]">
              {folders.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => props.onOpenFolder(folder)}
                className="card-interactive flex items-center gap-2.5 px-3.5 py-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] text-left cursor-pointer"
              >
                <Folder className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span className="text-sm font-medium text-[var(--foreground)] truncate">
                  {folder.name}
                </span>
                {folderCounts && typeof folderCounts[folder.id] === 'number' && (
                  <span className="ml-auto text-[11px] font-mono-tabular text-[var(--muted)] shrink-0">
                    {folderCounts[folder.id]}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const KANBAN_COLUMN_STYLE: Record<
  DeliverableStatus,
  {
    dotClass: string;
    barClass: string;
    emptyHint: string;
  }
> = {
  draft: {
    dotClass: 'bg-slate-400 dark:bg-slate-500',
    barClass: 'bg-slate-400 dark:bg-slate-500',
    emptyHint: 'Drop drafts here to begin prep.',
  },
  in_review: {
    dotClass: 'bg-amber-500',
    barClass: 'bg-amber-500',
    emptyHint: 'Drag files here when ready for client review.',
  },
  changes_requested: {
    dotClass: 'bg-red-500',
    barClass: 'bg-red-500',
    emptyHint: 'Items needing updates will appear here.',
  },
  approved: {
    dotClass: 'bg-emerald-500',
    barClass: 'bg-emerald-500',
    emptyHint: 'Drag signed-off deliverables here.',
  },
};

function KanbanCard({
  item,
  status,
  phase,
  summaryNote,
  dueDate,
  featured,
  favorite,
  selected,
  focused,
  commentCount,
  viewCount,
  isDragging,
  isSaving,
  justDropped,
  canDragStatus,
  canManageDrive,
  canPinFeatured,
  canEditStatus,
  presentationMode,
  compact,
  onDragStart,
  onDragEnd,
  onToggleSelect,
  onToggleFeatured,
  onToggleFavorite,
  onPreviewFile,
  onInlineStatusChange,
  onInlineDueDateChange,
  onCopyFileLink,
  onRenameItem,
  onMoveItem,
  onTrashItem,
}: {
  item: DriveItem;
  status: DeliverableStatus;
  phase: DeliverablePhase;
  summaryNote?: string;
  dueDate?: string;
  featured: boolean;
  favorite: boolean;
  selected: boolean;
  focused: boolean;
  commentCount: number;
  viewCount: number;
  isDragging: boolean;
  isSaving: boolean;
  justDropped?: boolean;
  canDragStatus: boolean;
  canManageDrive: boolean;
  canPinFeatured: boolean;
  canEditStatus?: boolean;
  presentationMode?: boolean;
  compact?: boolean;
  onDragStart: (fileId: string) => void;
  onDragEnd: () => void;
  onToggleSelect: (id: string) => void;
  onToggleFeatured: (fileId: string) => void;
  onToggleFavorite?: (fileId: string) => void;
  onPreviewFile: (item: DriveItem) => void;
  onInlineStatusChange?: (item: DriveItem, nextStatus: DeliverableStatus) => Promise<void>;
  onInlineDueDateChange?: (item: DriveItem, dueDate: string) => Promise<void>;
  onCopyFileLink?: (item: DriveItem) => void;
  onRenameItem: (item: DriveItem) => void;
  onMoveItem: (item: DriveItem) => void;
  onTrashItem: (item: DriveItem) => void;
}) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const [editingDueDate, setEditingDueDate] = useState(false);
  const [savingDueDate, setSavingDueDate] = useState(false);
  const showThumbnail = !compact && Boolean(item.thumbnailLink) && !thumbFailed;
  const todayIso = new Date().toISOString().slice(0, 10);
  const isOverdue = Boolean(dueDate && dueDate < todayIso && status !== 'approved');
  const canEditDue = Boolean(canManageDrive && onInlineDueDateChange && !presentationMode);

  const commitDueDate = async (nextValue: string) => {
    setEditingDueDate(false);
    if (!onInlineDueDateChange || nextValue === (dueDate ?? '')) return;
    setSavingDueDate(true);
    try {
      await onInlineDueDateChange(item, nextValue);
    } finally {
      setSavingDueDate(false);
    }
  };

  return (
    <motion.div
      layout="position"
      layoutId={`kanban-card-${item.id}`}
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{
        opacity: isDragging ? 0.38 : isSaving ? 0.72 : 1,
        y: 0,
        scale: isDragging ? 0.96 : 1,
      }}
      exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.14 } }}
      transition={{
        layout: { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 },
        opacity: { duration: 0.16 },
        scale: { type: 'spring', stiffness: 480, damping: 30 },
      }}
    >
      <article
        data-item-id={item.id}
        draggable={canDragStatus && !editingDueDate}
        onDragStart={(e) => {
          if (!canDragStatus || editingDueDate) return;
          e.dataTransfer.setData('application/x-folioroom-file', item.id);
          e.dataTransfer.effectAllowed = 'move';
          onDragStart(item.id);
        }}
        onDragEnd={onDragEnd}
        className={`group card-interactive rounded-lg border bg-[var(--surface)] overflow-hidden transition-[border-color,box-shadow] duration-150 ${
          canDragStatus ? 'cursor-grab active:cursor-grabbing' : ''
        } ${justDropped ? 'kanban-card-landed border-[var(--accent)]' : ''} ${
          selected || focused
            ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/60'
            : justDropped
              ? ''
              : 'border-[var(--border)] hover:border-[var(--border-strong)]'
        }`}
      >
      {showThumbnail && (
        <button
          type="button"
          onClick={() => onPreviewFile(item)}
          className="relative w-full aspect-[16/7] overflow-hidden bg-[var(--surface-subtle)] border-b border-[var(--border)] block cursor-pointer"
        >
          <img
            src={item.thumbnailLink}
            alt={`Preview of ${item.name}`}
            referrerPolicy="no-referrer"
            onError={() => setThumbFailed(true)}
            className="w-full h-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.04]"
          />
        </button>
      )}

      <div className={compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'}>
        {/* Top row: selection + grip + title + pin/bookmark */}
        <div className="flex items-start gap-1.5">
          {canDragStatus && (
            <GripVertical
              className="w-3.5 h-3.5 text-[var(--muted)]/60 group-hover:text-[var(--muted)] shrink-0 mt-0.5 transition-colors"
              aria-hidden="true"
            />
          )}
          {canManageDrive && !presentationMode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect(item.id);
              }}
              aria-label={selected ? `Deselect ${item.name}` : `Select ${item.name}`}
              className={`shrink-0 mt-0.5 cursor-pointer transition-opacity ${
                selected
                  ? 'opacity-100 text-[var(--accent)]'
                  : 'opacity-40 hover:opacity-100 text-[var(--muted)]'
              }`}
            >
              {selected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => onPreviewFile(item)}
            className="flex-1 min-w-0 text-left cursor-pointer"
          >
            <h3
              className={`font-medium text-[var(--foreground)] group-hover:text-[var(--accent)] transition-colors leading-snug line-clamp-2 ${
                compact ? 'text-xs' : 'text-[13px]'
              }`}
              title={item.name}
            >
              {item.name}
            </h3>
          </button>
          {!presentationMode && (onToggleFavorite || canPinFeatured) && (
            <div className="flex items-center gap-0.5 shrink-0">
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(item.id);
                  }}
                  title={favorite ? 'Remove from favorites' : 'Save to favorites'}
                  aria-label={favorite ? `Remove ${item.name} from favorites` : `Save ${item.name} to favorites`}
                  className={`p-0.5 rounded cursor-pointer transition-opacity ${
                    favorite
                      ? 'opacity-100 text-[var(--accent)]'
                      : 'opacity-0 group-hover:opacity-100 text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${favorite ? 'fill-current' : ''}`} />
                </button>
              )}
              {canPinFeatured && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFeatured(item.id);
                  }}
                  title={featured ? 'Unpin from Start Here' : 'Pin to Start Here'}
                  aria-label={featured ? `Unpin ${item.name}` : `Pin ${item.name}`}
                  className={`p-0.5 rounded cursor-pointer transition-opacity ${
                    featured
                      ? 'opacity-100 text-amber-600 dark:text-amber-400'
                      : 'opacity-0 group-hover:opacity-100 text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${featured ? 'fill-current' : ''}`} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Quiet typographic metadata */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--muted)]">
          <CategoryIcon category={item.category} className="w-3 h-3 shrink-0" />
          <span>{CATEGORY_LABELS[item.category]}</span>
          <span aria-hidden="true">·</span>
          <span>{PHASE_META[phase].label.split(' ')[0]}</span>
          {item.size && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{formatFileSize(item.size)}</span>
            </>
          )}
          {editingDueDate ? (
            <div
              className="inline-flex items-center gap-1 ml-0.5"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="date"
                autoFocus
                defaultValue={dueDate ?? ''}
                disabled={savingDueDate}
                aria-label={`Set due date for ${item.name}`}
                onChange={(e) => void commitDueDate(e.target.value)}
                onBlur={(e) => {
                  if (e.target.value === (dueDate ?? '')) setEditingDueDate(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingDueDate(false);
                }}
                className="px-1.5 py-0.5 text-[10.5px] font-mono-tabular rounded border border-[var(--accent)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none"
              />
              {dueDate && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void commitDueDate('')}
                  title="Clear due date"
                  aria-label={`Clear due date for ${item.name}`}
                  className="p-0.5 rounded text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          ) : dueDate ? (
            <>
              <span aria-hidden="true">·</span>
              {canEditDue ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingDueDate(true);
                  }}
                  title="Edit due date"
                  className={`inline-flex items-center gap-1 font-mono-tabular hover:underline cursor-pointer ${
                    isOverdue ? 'text-red-700 dark:text-red-400 font-medium' : 'hover:text-[var(--foreground)]'
                  }`}
                >
                  <Calendar className="w-2.5 h-2.5" />
                  {isOverdue ? `Overdue ${dueDate}` : `Due ${dueDate}`}
                </button>
              ) : (
                <span
                  className={`font-mono-tabular ${
                    isOverdue ? 'text-red-700 dark:text-red-400 font-medium' : ''
                  }`}
                >
                  {isOverdue ? `Overdue ${dueDate}` : `Due ${dueDate}`}
                </span>
              )}
            </>
          ) : (
            canEditDue && (
              <>
                <span aria-hidden="true" className="opacity-0 group-hover:opacity-100 transition-opacity">·</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingDueDate(true);
                  }}
                  title="Set due date"
                  className="inline-flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus:opacity-100 text-[var(--muted)] hover:text-[var(--accent)] transition-opacity cursor-pointer"
                >
                  <Calendar className="w-2.5 h-2.5" />
                  <span>Due date</span>
                </button>
              </>
            )
          )}
        </div>

        {summaryNote && !compact && (
          <p className="text-[11.5px] text-[var(--foreground-secondary)] line-clamp-2 leading-relaxed">
            {summaryNote}
          </p>
        )}

        {/* Footer: signals + accessible status move picker + hover actions */}
        <div className="pt-2 border-t border-[var(--border)]/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] text-[var(--muted)] min-w-0 font-mono-tabular">
            {commentCount > 0 && (
              <button
                type="button"
                onClick={() => onPreviewFile(item)}
                className="inline-flex items-center gap-1 hover:text-[var(--foreground)] cursor-pointer shrink-0"
                title="View review notes"
              >
                <MessageSquareText className="w-3 h-3" />
                {commentCount}
              </button>
            )}
            {viewCount > 0 && (
              <span className="inline-flex items-center gap-1 shrink-0" title={`${viewCount} client views`}>
                <Eye className="w-3 h-3" />
                {viewCount}
              </span>
            )}
            {canEditStatus && onInlineStatusChange && !presentationMode ? (
              <select
                value={status}
                disabled={isSaving}
                aria-label={`Move ${item.name} to status`}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const next = e.target.value as DeliverableStatus;
                  if (next !== status) void onInlineStatusChange(item, next);
                }}
                className="max-w-[116px] truncate bg-transparent text-[11px] font-sans font-medium text-[var(--muted)] hover:text-[var(--foreground)] focus:text-[var(--foreground)] focus:outline-none cursor-pointer disabled:opacity-50"
              >
                {STATUS_LIST.map((s) => (
                  <option key={s} value={s} className="bg-[var(--surface)] text-[var(--foreground)]">
                    Move: {STATUS_META[s].label}
                  </option>
                ))}
              </select>
            ) : (
              commentCount === 0 &&
              viewCount === 0 && (
                <span className="truncate font-sans">{formatShortDate(item.modifiedTime)}</span>
              )
            )}
          </div>

          {!presentationMode && (
            <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
              {onCopyFileLink && (
                <button
                  type="button"
                  onClick={() => onCopyFileLink(item)}
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                  title="Copy direct link"
                  aria-label={`Copy direct link to ${item.name}`}
                >
                  <Link2 className="w-3 h-3" />
                </button>
              )}
              {item.webViewLink && (
                <a
                  href={item.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)]"
                  title="Open in Drive"
                  aria-label={`Open ${item.name} in Google Drive`}
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {canManageDrive && (
                <>
                  <button
                    type="button"
                    onClick={() => onRenameItem(item)}
                    className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                    title="Rename"
                    aria-label={`Rename ${item.name}`}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveItem(item)}
                    className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                    title="Move to folder"
                    aria-label={`Move ${item.name}`}
                  >
                    <FolderInput className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onTrashItem(item)}
                    className="p-1 rounded text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                    title="Move to trash"
                    aria-label={`Move ${item.name} to trash`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      </article>
    </motion.div>
  );
}

const KANBAN_SWIMLANES_KEY = 'folioroom_kanban_swimlanes';
const KANBAN_COLLAPSED_PHASES_KEY = 'folioroom_kanban_collapsed_phases';

export function KanbanBoardView(props: ViewCommonProps) {
  const {
    items,
    fileMeta,
    phaseRules,
    featuredFileIds,
    favoriteFileIds,
    commentCounts,
    viewCounts,
    folderCounts,
    focusedItemId,
    selectedIds,
    canManageDrive,
    canPinFeatured,
    canEditStatus,
    presentationMode,
    compact,
    onInlineStatusChange,
    onInlineDueDateChange,
    onQuickCreateInStatus,
    onDropFileOnPhase,
  } = props;

  const [draggingFileId, setDraggingFileId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<{
    status: DeliverableStatus;
    phase?: DeliverablePhase;
  } | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [savingFileId, setSavingFileId] = useState<string | null>(null);
  const [justDroppedId, setJustDroppedId] = useState<string | null>(null);
  const [showEmptyPhases, setShowEmptyPhases] = useState(false);
  const [kanbanPhaseFilter, setKanbanPhaseFilter] = useState<'all' | DeliverablePhase>('all');
  const [kanbanTimingFilter, setKanbanTimingFilter] = useState<'all' | 'overdue' | 'week'>('all');

  const [swimlanesEnabled, setSwimlanesEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(KANBAN_SWIMLANES_KEY);
      return saved === 'false' ? false : true;
    } catch {
      return true;
    }
  });

  const [collapsedPhases, setCollapsedPhases] = useState<Set<DeliverablePhase>>(() => {
    try {
      const raw = localStorage.getItem(KANBAN_COLLAPSED_PHASES_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((p): p is DeliverablePhase => PHASE_LIST.includes(p)));
      }
    } catch {
      // ignore
    }
    return new Set();
  });

  useEffect(() => {
    try {
      localStorage.setItem(KANBAN_SWIMLANES_KEY, String(swimlanesEnabled));
    } catch {
      // ignore
    }
  }, [swimlanesEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(
        KANBAN_COLLAPSED_PHASES_KEY,
        JSON.stringify(Array.from(collapsedPhases))
      );
    } catch {
      // ignore
    }
  }, [collapsedPhases]);

  const togglePhaseCollapsed = (phase: DeliverablePhase) => {
    setCollapsedPhases((prev) => {
      const next = new Set(prev);
      if (next.has(phase)) next.delete(phase);
      else next.add(phase);
      return next;
    });
  };

  const folders = useMemo(() => items.filter((i) => i.category === 'folder'), [items]);
  const files = useMemo(() => items.filter((i) => i.category !== 'folder'), [items]);
  const fileById = useMemo(() => {
    const map = new Map<string, DriveItem>();
    for (const f of files) map.set(f.id, f);
    return map;
  }, [files]);

  const filePhaseMap = useMemo(() => {
    const map = new Map<string, DeliverablePhase>();
    for (const file of files) {
      map.set(file.id, resolveEffectivePhase(file, fileMeta, phaseRules));
    }
    return map;
  }, [files, fileMeta, phaseRules]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const next7Iso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  }, []);

  const timingCounts = useMemo(() => {
    let overdue = 0;
    let week = 0;
    for (const file of files) {
      const dd = fileMeta[file.id]?.dueDate;
      if (!dd) continue;
      const st = resolveEffectiveStatus(file.id, fileMeta);
      if (st === 'approved') continue;
      if (dd < todayIso) overdue += 1;
      else if (dd <= next7Iso) week += 1;
    }
    return { overdue, week };
  }, [files, fileMeta, todayIso, next7Iso]);

  const boardFiles = useMemo(() => {
    return files.filter((file) => {
      if (kanbanPhaseFilter !== 'all') {
        const ph = filePhaseMap.get(file.id) ?? 'deliverables';
        if (ph !== kanbanPhaseFilter) return false;
      }
      if (kanbanTimingFilter === 'overdue') {
        const dd = fileMeta[file.id]?.dueDate;
        const st = resolveEffectiveStatus(file.id, fileMeta);
        if (!dd || dd >= todayIso || st === 'approved') return false;
      } else if (kanbanTimingFilter === 'week') {
        const dd = fileMeta[file.id]?.dueDate;
        const st = resolveEffectiveStatus(file.id, fileMeta);
        if (!dd || dd < todayIso || dd > next7Iso || st === 'approved') return false;
      }
      return true;
    });
  }, [files, fileMeta, filePhaseMap, kanbanPhaseFilter, kanbanTimingFilter, todayIso, next7Iso]);

  const grouped = useMemo(() => {
    const buckets: Record<DeliverableStatus, DriveItem[]> = {
      draft: [],
      in_review: [],
      changes_requested: [],
      approved: [],
    };
    for (const file of boardFiles) {
      const st = resolveEffectiveStatus(file.id, fileMeta);
      buckets[st].push(file);
    }
    return buckets;
  }, [boardFiles, fileMeta]);

  const groupedByPhase = useMemo(() => {
    const map: Record<
      DeliverablePhase,
      { total: number; byStatus: Record<DeliverableStatus, DriveItem[]> }
    > = {
      briefs: {
        total: 0,
        byStatus: { draft: [], in_review: [], changes_requested: [], approved: [] },
      },
      decks: {
        total: 0,
        byStatus: { draft: [], in_review: [], changes_requested: [], approved: [] },
      },
      specs: {
        total: 0,
        byStatus: { draft: [], in_review: [], changes_requested: [], approved: [] },
      },
      deliverables: {
        total: 0,
        byStatus: { draft: [], in_review: [], changes_requested: [], approved: [] },
      },
      commercials: {
        total: 0,
        byStatus: { draft: [], in_review: [], changes_requested: [], approved: [] },
      },
    };
    for (const file of boardFiles) {
      const ph = filePhaseMap.get(file.id) ?? 'deliverables';
      const st = resolveEffectiveStatus(file.id, fileMeta);
      map[ph].total += 1;
      map[ph].byStatus[st].push(file);
    }
    return map;
  }, [boardFiles, fileMeta, filePhaseMap]);

  const canDragStatus = Boolean(canEditStatus && onInlineStatusChange && !presentationMode);
  const canDragPhase = Boolean(canPinFeatured && !presentationMode);

  const flashLanded = (fileId: string) => {
    setJustDroppedId(fileId);
    window.setTimeout(() => {
      setJustDroppedId((prev) => (prev === fileId ? null : prev));
    }, 680);
  };

  const handleCellDrop = async (
    fileId: string,
    targetStatus: DeliverableStatus,
    targetPhase?: DeliverablePhase
  ) => {
    setDragOverTarget(null);
    setDraggingFileId(null);
    const item = fileById.get(fileId);
    if (!item) return;

    const currentStatus = resolveEffectiveStatus(item.id, fileMeta);
    const currentPhase = filePhaseMap.get(item.id) ?? 'deliverables';
    const shouldChangeStatus =
      canDragStatus && Boolean(onInlineStatusChange) && currentStatus !== targetStatus;
    const shouldChangePhase =
      Boolean(targetPhase) && canDragPhase && currentPhase !== targetPhase;

    if (!shouldChangeStatus && !shouldChangePhase) return;

    setSavingFileId(item.id);
    flashLanded(item.id);
    try {
      if (shouldChangePhase && targetPhase) {
        onDropFileOnPhase(item.id, targetPhase);
      }
      if (shouldChangeStatus && onInlineStatusChange) {
        await onInlineStatusChange(item, targetStatus);
      }
    } finally {
      setSavingFileId((prev) => (prev === item.id ? null : prev));
    }
  };

  const handleInlineMove = async (item: DriveItem, nextStatus: DeliverableStatus) => {
    if (!onInlineStatusChange) return;
    setSavingFileId(item.id);
    flashLanded(item.id);
    try {
      await onInlineStatusChange(item, nextStatus);
    } finally {
      setSavingFileId((prev) => (prev === item.id ? null : prev));
    }
  };

  const totalFiles = boardFiles.length;
  const hasKanbanFilter = kanbanPhaseFilter !== 'all' || kanbanTimingFilter !== 'all';
  const visiblePhases = PHASE_LIST.filter(
    (ph) =>
      (kanbanPhaseFilter === 'all' || kanbanPhaseFilter === ph) &&
      (groupedByPhase[ph].total > 0 ||
        showEmptyPhases ||
        (Boolean(draggingFileId) && canDragPhase))
  );
  const allVisibleCollapsed =
    visiblePhases.length > 0 && visiblePhases.every((ph) => collapsedPhases.has(ph));

  const renderCard = (item: DriveItem, status: DeliverableStatus, phase: DeliverablePhase) => (
    <KanbanCard
      key={item.id}
      item={item}
      status={status}
      phase={phase}
      summaryNote={fileMeta[item.id]?.summaryNote}
      dueDate={fileMeta[item.id]?.dueDate}
      featured={featuredFileIds.includes(item.id)}
      favorite={Boolean(favoriteFileIds?.has(item.id))}
      selected={selectedIds.has(item.id)}
      focused={focusedItemId === item.id}
      commentCount={commentCounts[item.id] ?? 0}
      viewCount={viewCounts?.[item.id] ?? 0}
      isDragging={draggingFileId === item.id}
      isSaving={savingFileId === item.id}
      justDropped={justDroppedId === item.id}
      canDragStatus={canDragStatus}
      canManageDrive={canManageDrive}
      canPinFeatured={canPinFeatured}
      canEditStatus={canEditStatus}
      presentationMode={presentationMode}
      compact={compact}
      onDragStart={(fid) => setDraggingFileId(fid)}
      onDragEnd={() => {
        setDraggingFileId(null);
        setDragOverTarget(null);
      }}
      onToggleSelect={props.onToggleSelect}
      onToggleFeatured={props.onToggleFeatured}
      onToggleFavorite={props.onToggleFavorite}
      onPreviewFile={props.onPreviewFile}
      onInlineStatusChange={handleInlineMove}
      onInlineDueDateChange={onInlineDueDateChange}
      onCopyFileLink={props.onCopyFileLink}
      onRenameItem={props.onRenameItem}
      onMoveItem={props.onMoveItem}
      onTrashItem={props.onTrashItem}
    />
  );

  const renderDropCue = (key: string, label: string) => (
    <motion.div
      key={key}
      initial={{ opacity: 0, height: 0, scale: 0.96 }}
      animate={{ opacity: 1, height: 44, scale: 1 }}
      exit={{ opacity: 0, height: 0, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
      className="relative rounded-lg border border-dashed border-[var(--accent)] bg-[var(--accent)]/8 flex items-center justify-center text-[11px] font-medium text-[var(--accent)] overflow-hidden"
    >
      <motion.span
        animate={{ opacity: [0.65, 1, 0.65] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        {label}
      </motion.span>
    </motion.div>
  );

  return (
    <LayoutGroup id="kanban-board-group">
      <div className="space-y-5">
        {/* Status distribution bar + Flat/Swimlanes toggle */}
        <div className="space-y-2.5">
          {totalFiles > 0 && (
            <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-[var(--surface-subtle)] border border-[var(--border)]/60">
              {STATUS_LIST.map((st) => {
                const count = grouped[st].length;
                if (count === 0) return null;
                const pct = (count / totalFiles) * 100;
                return (
                  <motion.div
                    key={st}
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    className={`h-full ${KANBAN_COLUMN_STYLE[st].barClass}`}
                    title={`${STATUS_META[st].label}: ${count}`}
                  />
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 text-[11px] text-[var(--muted)]">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              {STATUS_LIST.map((st) => (
                <span key={st} className="inline-flex items-center gap-1.5 font-mono-tabular">
                  <span className={`w-1.5 h-1.5 rounded-full ${KANBAN_COLUMN_STYLE[st].dotClass}`} />
                  <span className="font-sans text-[var(--foreground-secondary)]">
                    {STATUS_META[st].label}
                  </span>
                  <span>{grouped[st].length}</span>
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Board timing & phase filters */}
              <div
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]"
                role="group"
                aria-label="Filter Kanban by due date"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'overdue', label: 'Overdue', count: timingCounts.overdue },
                    { id: 'week', label: '7d', count: timingCounts.week },
                  ] as const
                ).map((chip) => {
                  const active = kanbanTimingFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setKanbanTimingFilter(chip.id)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                        active
                          ? chip.id === 'overdue'
                            ? 'bg-red-600 text-white'
                            : 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                          : chip.id === 'overdue' && chip.count > 0
                            ? 'text-red-700 dark:text-red-400 hover:bg-red-500/10'
                            : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      <span>{chip.label}</span>
                      {'count' in chip && chip.count > 0 && (
                        <span className="font-mono-tabular text-[10px] opacity-85">{chip.count}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <select
                value={kanbanPhaseFilter}
                onChange={(e) => setKanbanPhaseFilter(e.target.value as 'all' | DeliverablePhase)}
                aria-label="Filter Kanban by phase"
                className="px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] text-[11px] cursor-pointer"
              >
                <option value="all">All phases</option>
                {PHASE_LIST.map((ph) => (
                  <option key={ph} value={ph}>
                    {PHASE_META[ph].order}. {PHASE_META[ph].label}
                  </option>
                ))}
              </select>

              {hasKanbanFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setKanbanPhaseFilter('all');
                    setKanbanTimingFilter('all');
                  }}
                  className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}

              {swimlanesEnabled && visiblePhases.length > 0 && (
                <>
                  {canDragPhase && (
                    <button
                      type="button"
                      onClick={() => setShowEmptyPhases((v) => !v)}
                      className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                        showEmptyPhases
                          ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {showEmptyPhases ? 'Hide empty' : 'Show empty'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedPhases(
                        allVisibleCollapsed ? new Set() : new Set(PHASE_LIST)
                      )
                    }
                    className="px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)] text-[11px] font-medium cursor-pointer transition-colors"
                  >
                    {allVisibleCollapsed ? 'Expand all' : 'Collapse all'}
                  </button>
                </>
              )}

              <div
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]"
                role="group"
                aria-label="Kanban grouping mode"
              >
                {(
                  [
                    { id: 'flat', label: 'Flat' },
                    { id: 'swimlanes', label: 'Phase swimlanes', icon: Layers },
                  ] as const
                ).map((opt) => {
                  const active = (opt.id === 'swimlanes') === swimlanesEnabled;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSwimlanesEnabled(opt.id === 'swimlanes')}
                      className={`relative inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                        active
                          ? 'text-[var(--foreground)]'
                          : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="kanban-group-pill"
                          transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                          className="absolute inset-0 rounded-md bg-[var(--surface)] shadow-sm pointer-events-none"
                        />
                      )}
                      {'icon' in opt && opt.icon && (
                        <opt.icon className="relative z-10 w-3 h-3" />
                      )}
                      <span className="relative z-10">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Mode 1: Flat 4-column Kanban Board */}
        {!swimlanesEnabled ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
            {STATUS_LIST.map((st) => {
              const columnFiles = grouped[st];
              const meta = STATUS_META[st];
              const colStyle = KANBAN_COLUMN_STYLE[st];
              const isDraggingAny = Boolean(draggingFileId) && canDragStatus;
              const draggingSourceStatus = draggingFileId
                ? resolveEffectiveStatus(draggingFileId, fileMeta)
                : null;
              const isValidDestination = isDraggingAny && draggingSourceStatus !== st;
              const isDropTarget =
                dragOverTarget?.status === st && !dragOverTarget?.phase && isValidDestination;

              return (
                <section
                  key={st}
                  aria-label={`${meta.label} column (${columnFiles.length})`}
                  onDragOver={(e) => {
                    if (
                      canDragStatus &&
                      e.dataTransfer.types.includes('application/x-folioroom-file')
                    ) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverTarget?.status !== st || dragOverTarget?.phase) {
                        setDragOverTarget({ status: st });
                      }
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverTarget((prev) =>
                        prev?.status === st && !prev?.phase ? null : prev
                      );
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const fileId =
                      e.dataTransfer.getData('application/x-folioroom-file') || draggingFileId;
                    if (fileId) void handleCellDrop(fileId, st);
                    else {
                      setDragOverTarget(null);
                      setDraggingFileId(null);
                    }
                  }}
                  className={`rounded-xl border flex flex-col min-h-[220px] transition-[border-color,background-color,box-shadow] duration-200 ${
                    isDropTarget
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/55 kanban-drop-active'
                      : isValidDestination
                        ? 'border-dashed border-[var(--accent)]/45 bg-[var(--surface-subtle)]/75'
                        : 'border-[var(--border)] bg-[var(--surface-subtle)]/55'
                  }`}
                >
                  <div className={`h-0.5 w-full rounded-t-xl ${colStyle.barClass} opacity-80`} />

                  <header className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-[var(--border)]/70">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${colStyle.dotClass}`} />
                      <h2 className="text-xs font-semibold text-[var(--foreground)] truncate">
                        {meta.label}
                      </h2>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                        {columnFiles.length}
                      </span>
                      {canManageDrive && !presentationMode && onQuickCreateInStatus && (
                        <button
                          type="button"
                          onClick={() => onQuickCreateInStatus(st)}
                          title={`New deliverable in ${meta.label}`}
                          aria-label={`New deliverable in ${meta.label}`}
                          className="p-0.5 rounded text-[var(--muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </header>

                  <div className={`flex-1 space-y-2.5 ${compact ? 'p-2' : 'p-2.5'}`}>
                    <AnimatePresence initial={false}>
                      {isDropTarget && renderDropCue(`drop-cue-${st}`, `Move to ${meta.label}`)}
                      {columnFiles.map((item) =>
                        renderCard(
                          item,
                          st,
                          filePhaseMap.get(item.id) ?? 'deliverables'
                        )
                      )}
                    </AnimatePresence>

                    {columnFiles.length === 0 && !isDropTarget && (
                      <div className="px-3 py-8 text-center">
                        <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                          {colStyle.emptyHint}
                        </p>
                      </div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          /* Mode 2: Collapsible Phase Swimlanes */
          <div className="space-y-4">
            {/* Shared column header bar (desktop) */}
            <div className="hidden xl:grid xl:grid-cols-4 gap-3 px-4">
              {STATUS_LIST.map((st) => (
                <div key={st} className="flex items-center justify-between text-xs px-1">
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--foreground-secondary)]">
                    <span className={`w-2 h-2 rounded-full ${KANBAN_COLUMN_STYLE[st].dotClass}`} />
                    {STATUS_META[st].label}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                      {grouped[st].length}
                    </span>
                    {canManageDrive && !presentationMode && onQuickCreateInStatus && (
                      <button
                        type="button"
                        onClick={() => onQuickCreateInStatus(st)}
                        title={`New deliverable in ${STATUS_META[st].label}`}
                        aria-label={`New deliverable in ${STATUS_META[st].label}`}
                        className="p-0.5 rounded text-[var(--muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>

            {visiblePhases.map((phase) => {
              const phaseData = groupedByPhase[phase];
              const phaseMeta = PHASE_META[phase];
              const isCollapsed = collapsedPhases.has(phase);
              const todayIso = new Date().toISOString().slice(0, 10);
              const phaseOverdueCount = (
                [
                  ...phaseData.byStatus.draft,
                  ...phaseData.byStatus.in_review,
                  ...phaseData.byStatus.changes_requested,
                ]
              ).filter((f) => {
                const dd = fileMeta[f.id]?.dueDate;
                return Boolean(dd && dd < todayIso);
              }).length;
              const phaseChangesCount = phaseData.byStatus.changes_requested.length;

              return (
                <motion.section
                  key={phase}
                  layout="position"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
                >
                  {/* Swimlane collapsible header */}
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => togglePhaseCollapsed(phase)}
                    className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-[var(--surface-subtle)]/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <motion.span
                        animate={{ rotate: isCollapsed ? -90 : 0 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="inline-flex text-[var(--muted)] shrink-0"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </motion.span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h2 className="font-display text-base font-medium text-[var(--foreground)] tracking-tight">
                            {phaseMeta.order}. {phaseMeta.label}
                          </h2>
                          <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                            {phaseData.total} {phaseData.total === 1 ? 'file' : 'files'}
                          </span>
                          {phaseChangesCount > 0 && (
                            <span className="text-[11px] font-mono-tabular text-red-700 dark:text-red-400">
                              · {phaseChangesCount} changes
                            </span>
                          )}
                          {phaseOverdueCount > 0 && (
                            <span className="text-[11px] font-mono-tabular text-amber-700 dark:text-amber-400 font-medium">
                              · {phaseOverdueCount} overdue
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--muted)] truncate hidden sm:block">
                          {phaseMeta.description}
                        </p>
                      </div>
                    </div>

                    {/* Mini phase status breakdown bar */}
                    <div className="flex items-center gap-3 shrink-0">
                      {phaseData.total > 0 && (
                        <div className="hidden sm:flex items-center gap-2">
                          <div className="w-24 h-1.5 rounded-full overflow-hidden flex bg-[var(--surface-subtle)]">
                            {STATUS_LIST.map((st) => {
                              const c = phaseData.byStatus[st].length;
                              if (c === 0) return null;
                              return (
                                <motion.div
                                  key={st}
                                  initial={{ width: 0 }}
                                  animate={{ width: `${(c / phaseData.total) * 100}%` }}
                                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                                  className={`h-full ${KANBAN_COLUMN_STYLE[st].barClass}`}
                                />
                              );
                            })}
                          </div>
                          <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                            {phaseData.byStatus.approved.length}/{phaseData.total} approved
                          </span>
                        </div>
                      )}
                    </div>
                  </button>

                  {/* Swimlane 4-column grid */}
                  <AnimatePresence initial={false}>
                    {!isCollapsed && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden border-t border-[var(--border)] bg-[var(--surface-subtle)]/35"
                      >
                        <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-stretch">
                          {STATUS_LIST.map((st) => {
                            const cellFiles = phaseData.byStatus[st];
                            const colMeta = STATUS_META[st];
                            const colStyle = KANBAN_COLUMN_STYLE[st];
                            const draggingSourceStatus = draggingFileId
                              ? resolveEffectiveStatus(draggingFileId, fileMeta)
                              : null;
                            const draggingSourcePhase = draggingFileId
                              ? filePhaseMap.get(draggingFileId)
                              : null;
                            const canAcceptDrop =
                              Boolean(draggingFileId) &&
                              ((canDragStatus && draggingSourceStatus !== st) ||
                                (canDragPhase && draggingSourcePhase !== phase));
                            const isDropTarget =
                              canAcceptDrop &&
                              dragOverTarget?.status === st &&
                              dragOverTarget?.phase === phase;

                            return (
                              <div
                                key={`${phase}-${st}`}
                                aria-label={`${phaseMeta.label} — ${colMeta.label} (${cellFiles.length})`}
                                onDragOver={(e) => {
                                  if (
                                    (canDragStatus || canDragPhase) &&
                                    e.dataTransfer.types.includes('application/x-folioroom-file')
                                  ) {
                                    e.preventDefault();
                                    e.dataTransfer.dropEffect = 'move';
                                    if (
                                      dragOverTarget?.status !== st ||
                                      dragOverTarget?.phase !== phase
                                    ) {
                                      setDragOverTarget({ status: st, phase });
                                    }
                                  }
                                }}
                                onDragLeave={(e) => {
                                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                    setDragOverTarget((prev) =>
                                      prev?.status === st && prev?.phase === phase ? null : prev
                                    );
                                  }
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  const fileId =
                                    e.dataTransfer.getData('application/x-folioroom-file') ||
                                    draggingFileId;
                                  if (fileId) void handleCellDrop(fileId, st, phase);
                                  else {
                                    setDragOverTarget(null);
                                    setDraggingFileId(null);
                                  }
                                }}
                                className={`rounded-lg border flex flex-col min-h-[112px] p-2 space-y-2 transition-[border-color,background-color,box-shadow] duration-200 ${
                                  isDropTarget
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/55 kanban-drop-active'
                                    : canAcceptDrop
                                      ? 'border-dashed border-[var(--accent)]/40 bg-[var(--surface)]/75'
                                      : 'border-[var(--border)]/70 bg-[var(--background)]/65'
                                }`}
                              >
                                {/* Mobile/Tablet cell label */}
                                <div className="flex xl:hidden items-center justify-between text-[11px] px-1">
                                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--foreground-secondary)]">
                                    <span className={`w-1.5 h-1.5 rounded-full ${colStyle.dotClass}`} />
                                    {colMeta.label}
                                  </span>
                                  <span className="font-mono-tabular text-[var(--muted)]">
                                    {cellFiles.length}
                                  </span>
                                </div>

                                <AnimatePresence initial={false}>
                                  {isDropTarget &&
                                    renderDropCue(
                                      `drop-cue-${phase}-${st}`,
                                      draggingSourcePhase !== phase
                                        ? `${phaseMeta.label} · ${colMeta.label}`
                                        : `Move to ${colMeta.label}`
                                    )}
                                  {cellFiles.map((item) => renderCard(item, st, phase))}
                                </AnimatePresence>

                                {cellFiles.length === 0 && !isDropTarget && (
                                  <div className="flex-1 flex items-center justify-center py-4">
                                    <span className="text-[10.5px] text-[var(--muted)]/70">
                                      —
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.section>
              );
            })}

            {visiblePhases.length === 0 && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center text-xs text-[var(--muted)]">
                {hasKanbanFilter
                  ? 'No deliverables match the active Kanban filters.'
                  : 'No deliverables in this folder yet.'}
              </div>
            )}
          </div>
        )}

        {/* Subfolders strip with drag-to-folder support */}
        {folders.length > 0 && (
          <section className="space-y-3 pt-2">
            <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--border)]">
              <h2 className="text-xs font-semibold text-[var(--muted)]">
                Subfolders ({folders.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {folders.map((folder) => {
                const isDropTarget = dragOverFolderId === folder.id;
                return (
                  <div
                    key={folder.id}
                    onDragOver={(e) => {
                      if (
                        canManageDrive &&
                        e.dataTransfer.types.includes('application/x-folioroom-file')
                      ) {
                        e.preventDefault();
                        setDragOverFolderId(folder.id);
                      }
                    }}
                    onDragLeave={() =>
                      setDragOverFolderId((p) => (p === folder.id ? null : p))
                    }
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverFolderId(null);
                      setDraggingFileId(null);
                      const fileId = e.dataTransfer.getData('application/x-folioroom-file');
                      if (fileId && fileId !== folder.id) {
                        props.onDropFileOnFolder(fileId, folder);
                      }
                    }}
                    className={`card-interactive flex items-center gap-2.5 px-3.5 py-3 rounded-lg border bg-[var(--surface)] transition-colors ${
                      isDropTarget
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] kanban-drop-active'
                        : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => props.onOpenFolder(folder)}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Folder className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      <span className="text-sm font-medium text-[var(--foreground)] truncate">
                        {folder.name}
                      </span>
                      {folderCounts && typeof folderCounts[folder.id] === 'number' && (
                        <span className="ml-auto text-[11px] font-mono-tabular text-[var(--muted)] shrink-0">
                          {folderCounts[folder.id]}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </LayoutGroup>
  );
}
