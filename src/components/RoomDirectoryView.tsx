import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  BookmarkPlus,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FolderOpen,
  LayoutGrid,
  Link2,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  ACCENT_TONE_META,
  formatShortDate,
  getClientMonogram,
} from '../lib/classify';
import type {
  DealRoom,
  LegacyRoomSummary,
  RoomHealthStats,
  ThemeMode,
} from '../types';

import LIGHT_COVER from '../assets/images/room_cover_editorial_1798305568990.jpg';
import DARK_COVER from '../assets/images/room_cover_briefing_1798305568957.jpg';

type DirectoryFilter = 'active' | 'unread' | 'pinned' | 'shared' | 'attention' | 'archived';
type DirectorySort = 'updated' | 'client' | 'notes' | 'approved';

export interface CrossRoomActionTarget {
  kind: 'milestone' | 'changes' | 'note';
  fileId?: string;
  fileName?: string;
}

interface RoomDirectoryViewProps {
  ownedRooms: DealRoom[];
  sharedRooms: DealRoom[];
  legacyRooms: LegacyRoomSummary[];
  migratingLegacy: boolean;
  statsMap: Record<string, RoomHealthStats>;
  unreadCountsByRoom?: Record<string, number>;
  templatesCount?: number;
  loading: boolean;
  theme: ThemeMode;
  onOpenRoom: (room: DealRoom) => void;
  onOpenActionItem?: (room: DealRoom, target: CrossRoomActionTarget) => void;
  onOpenActionQueue?: () => void;
  onDuplicateRoom?: (room: DealRoom) => void;
  onMarkAllRoomsRead?: () => void;
  onCreateRoom: () => void;
  onBrowseAdHoc: () => void;
  onEditRoom: (room: DealRoom) => void;
  onShareRoom: (room: DealRoom) => void;
  onTogglePin: (room: DealRoom) => void;
  onToggleArchive: (room: DealRoom) => void;
  onCopyRoomLink: (room: DealRoom) => void;
  onSaveAsTemplate: (room: DealRoom) => void;
  onDeleteRoom: (room: DealRoom) => void;
  onMigrateLegacy: () => void;
}

function RoomCard({
  room,
  isOwner,
  stats,
  unreadCount = 0,
  theme,
  onOpen,
  onEdit,
  onDuplicate,
  onShare,
  onTogglePin,
  onToggleArchive,
  onCopyLink,
  onSaveTemplate,
  onDelete,
}: {
  room: DealRoom;
  isOwner: boolean;
  stats?: RoomHealthStats;
  unreadCount?: number;
  theme: ThemeMode;
  onOpen: () => void;
  onEdit: () => void;
  onDuplicate?: () => void;
  onShare: () => void;
  onTogglePin: () => void;
  onToggleArchive: () => void;
  onCopyLink: () => void;
  onSaveTemplate: () => void;
  onDelete: () => void;
}) {
  const [logoError, setLogoError] = useState(false);
  const [bannerError, setBannerError] = useState(false);
  const tone = ACCENT_TONE_META[room.accentTone] ?? ACCENT_TONE_META.cobalt;
  const swatchColor = theme === 'dark' ? tone.darkSwatch : tone.swatch;
  const hasStats =
    stats &&
    (stats.approvedCount > 0 ||
      stats.inReviewCount > 0 ||
      stats.changesRequestedCount > 0 ||
      stats.openNotesCount > 0 ||
      stats.totalMilestones > 0);
  const showBanner = Boolean(room.coverImageUrl && !bannerError);

  return (
    <article
      className={`group card-interactive rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] overflow-hidden flex flex-col justify-between min-h-[210px] ${
        room.archived ? 'opacity-80' : ''
      }`}
    >
      {showBanner && (
        <button
          type="button"
          onClick={onOpen}
          className="relative h-20 w-full overflow-hidden border-b border-[var(--border)] bg-[var(--surface-subtle)] block cursor-pointer shrink-0"
          aria-label={`Open ${room.title}`}
        >
          <img
            src={room.coverImageUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
        </button>
      )}
      <div className="p-6 flex flex-col justify-between flex-1">
      <div>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {room.logoUrl && !logoError ? (
              <img
                src={room.logoUrl}
                alt={room.clientName}
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-8 h-8 rounded-md object-contain border border-[var(--border)] bg-white shrink-0"
              />
            ) : (
              <div
                className="w-8 h-8 rounded-md flex items-center justify-center text-[11px] font-semibold text-white shrink-0"
                style={{ backgroundColor: swatchColor }}
              >
                {getClientMonogram(room.clientName)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                <span className="truncate font-medium">{room.clientName}</span>
                {!isOwner && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Shared</span>
                  </>
                )}
                {isOwner && room.pinned && !room.archived && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Pinned</span>
                  </>
                )}
                {room.archived && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Archived</span>
                  </>
                )}
              </div>
              {isOwner && room.sharedEmails.length > 0 && (
                <p className="text-[11px] text-[var(--muted)] tabular-nums">
                  {room.sharedEmails.length}{' '}
                  {room.sharedEmails.length === 1 ? 'collaborator' : 'collaborators'}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={onCopyLink}
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              title="Copy direct room link"
              aria-label={`Copy link to ${room.title}`}
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={onShare}
                  className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--accent)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title="Share & collaborators"
                  aria-label={`Share ${room.title}`}
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onSaveTemplate}
                  className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title="Save as reusable template"
                  aria-label={`Save ${room.title} as template`}
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                </button>
                {onDuplicate && (
                  <button
                    type="button"
                    onClick={onDuplicate}
                    className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                    title="Duplicate room with milestones and rules"
                    aria-label={`Duplicate ${room.title}`}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTogglePin}
                  className={`p-1.5 rounded-md hover:bg-[var(--surface-subtle)] cursor-pointer ${
                    room.pinned ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                  }`}
                  title={room.pinned ? 'Unpin room' : 'Pin room'}
                  aria-label={room.pinned ? `Unpin ${room.title}` : `Pin ${room.title}`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onToggleArchive}
                  className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title={room.archived ? 'Restore room' : 'Archive room'}
                  aria-label={room.archived ? `Restore ${room.title}` : `Archive ${room.title}`}
                >
                  {room.archived ? (
                    <ArchiveRestore className="w-3.5 h-3.5" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onEdit}
                  className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title="Room settings"
                  aria-label={`Settings for ${room.title}`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title="Remove room"
                  aria-label={`Remove ${room.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        <button type="button" onClick={onOpen} className="text-left w-full cursor-pointer">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-xl font-medium tracking-tight text-[var(--foreground)] group-hover:text-[var(--accent)] transition-colors line-clamp-1">
              {room.title}
            </h3>
            {unreadCount > 0 && (
              <span
                title={`${unreadCount} unread client ${unreadCount === 1 ? 'comment' : 'comments'}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[11px] font-semibold font-mono-tabular shrink-0 mt-0.5"
              >
                <MessageSquare className="w-3 h-3" />
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </div>
          {room.description ? (
            <p className="text-sm text-[var(--muted)] leading-relaxed mt-1.5 line-clamp-2">
              {room.description}
            </p>
          ) : (
            <p className="text-sm text-[var(--muted)] mt-1.5 truncate">
              Drive folder: {room.driveFolderName}
            </p>
          )}
        </button>

        {/* Quiet typographic room health stats & completion bar */}
        {hasStats && (
          <div className="mt-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-[var(--muted)]">
              {stats.approvedCount > 0 && (
                <span className="text-emerald-700 dark:text-emerald-400">
                  {stats.approvedCount} approved
                </span>
              )}
              {stats.inReviewCount > 0 && (
                <span className="text-amber-700 dark:text-amber-400">
                  {stats.inReviewCount} in review
                </span>
              )}
              {stats.changesRequestedCount > 0 && (
                <span className="text-red-700 dark:text-red-400">
                  {stats.changesRequestedCount} changes
                </span>
              )}
              {stats.openNotesCount > 0 && (
                <span>
                  {stats.openNotesCount} open {stats.openNotesCount === 1 ? 'note' : 'notes'}
                </span>
              )}
              {stats.totalMilestones > 0 && (
                <span>
                  {stats.completedMilestones}/{stats.totalMilestones} milestones
                </span>
              )}
            </div>
            {(() => {
              const totalTracked =
                stats.totalMilestones > 0
                  ? stats.totalMilestones
                  : stats.approvedCount + stats.inReviewCount + stats.changesRequestedCount;
              if (totalTracked <= 0) return null;
              const done =
                stats.totalMilestones > 0 ? stats.completedMilestones : stats.approvedCount;
              const pct = Math.round((done / totalTracked) * 100);
              const label =
                stats.totalMilestones > 0
                  ? `${pct}% milestones`
                  : `${pct}% approved`;
              return (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-mono-tabular text-[var(--muted)]">
                    <span>{label}</span>
                    <span>
                      {done}/{totalTracked}
                    </span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${pct}%` }}
                      viewport={{ once: true, amount: 0.3 }}
                      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: pct === 100 ? '#059669' : swatchColor,
                      }}
                    />
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      <div className="pt-4 mt-4 border-t border-[var(--border)] flex items-center justify-between gap-3">
        <div className="text-xs text-[var(--muted)] truncate font-mono-tabular">
          <span>{room.driveFolderName}</span>
          {room.targetDate && (
            <>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              <span>Due {room.targetDate}</span>
            </>
          )}
          {!room.targetDate && room.updatedAt && (
            <>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              <span>{formatShortDate(room.updatedAt)}</span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Open
          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
        </button>
      </div>
      </div>
    </article>
  );
}

export function RoomDirectoryView({
  ownedRooms,
  sharedRooms,
  legacyRooms,
  migratingLegacy,
  statsMap,
  unreadCountsByRoom = {},
  templatesCount = 0,
  loading,
  theme,
  onOpenRoom,
  onOpenActionItem,
  onOpenActionQueue,
  onDuplicateRoom,
  onMarkAllRoomsRead,
  onCreateRoom,
  onBrowseAdHoc,
  onEditRoom,
  onShareRoom,
  onTogglePin,
  onToggleArchive,
  onCopyRoomLink,
  onSaveAsTemplate,
  onDeleteRoom,
  onMigrateLegacy,
}: RoomDirectoryViewProps) {
  const [coverError, setCoverError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<DirectoryFilter>('active');
  const [sortBy, setSortBy] = useState<DirectorySort>('updated');
  const [inboxOpen, setInboxOpen] = useState(true);
  const [inboxFilter, setInboxFilter] = useState<'all' | 'milestone' | 'changes' | 'note'>('all');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'table'>(() => {
    try {
      return localStorage.getItem('folioroom_dir_layout') === 'table' ? 'table' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const updateLayoutMode = (mode: 'grid' | 'table') => {
    setLayoutMode(mode);
    try {
      localStorage.setItem('folioroom_dir_layout', mode);
    } catch {
      // ignore
    }
  };
  const coverSrc = theme === 'dark' ? DARK_COVER : LIGHT_COVER;

  const combinedAll = useMemo(
    () => [
      ...ownedRooms.map((r) => ({ room: r, isOwner: true })),
      ...sharedRooms.map((r) => ({ room: r, isOwner: false })),
    ],
    [ownedRooms, sharedRooms]
  );

  const totalUnreadMessages = useMemo(
    () =>
      Object.values(unreadCountsByRoom).reduce((sum, count) => sum + count, 0),
    [unreadCountsByRoom]
  );

  const filterCounts = useMemo(() => {
    const counts: Record<DirectoryFilter, number> = {
      active: 0,
      unread: 0,
      pinned: 0,
      shared: 0,
      attention: 0,
      archived: 0,
    };
    for (const { room, isOwner } of combinedAll) {
      if (room.archived) {
        counts.archived += 1;
        continue;
      }
      counts.active += 1;
      if ((unreadCountsByRoom[room.id] ?? 0) > 0) counts.unread += 1;
      if (isOwner && room.pinned) counts.pinned += 1;
      if (!isOwner) counts.shared += 1;
      const st = statsMap[room.id];
      if (st && (st.openNotesCount > 0 || st.changesRequestedCount > 0)) {
        counts.attention += 1;
      }
    }
    return counts;
  }, [combinedAll, statsMap, unreadCountsByRoom]);

  const actionInbox = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'milestone' | 'changes' | 'note';
      room: DealRoom;
      title: string;
      subtitle: string;
      target: CrossRoomActionTarget;
    }> = [];
    for (const { room } of combinedAll) {
      if (room.archived) continue;
      const st = statsMap[room.id];
      if (!st) continue;
      for (const m of st.overdueMilestones ?? []) {
        items.push({
          id: `ms:${room.id}:${m.id}`,
          kind: 'milestone',
          room,
          title: m.title,
          subtitle: `Overdue milestone · due ${m.dueDate}`,
          target: { kind: 'milestone' },
        });
      }
      for (const ch of st.changesFiles ?? []) {
        items.push({
          id: `ch:${room.id}:${ch.fileId}`,
          kind: 'changes',
          room,
          title: 'Changes requested deliverable',
          subtitle: `Open room to inspect requested updates`,
          target: { kind: 'changes', fileId: ch.fileId },
        });
      }
      for (const note of st.openNotesItems ?? []) {
        items.push({
          id: `note:${room.id}:${note.id}`,
          kind: 'note',
          room,
          title: note.fileName,
          subtitle: `${note.authorName}: ${note.body}`,
          target: { kind: 'note', fileId: note.fileId, fileName: note.fileName },
        });
      }
    }
    return items;
  }, [combinedAll, statsMap]);

  const visibleInbox = useMemo(
    () =>
      inboxFilter === 'all'
        ? actionInbox
        : actionInbox.filter((item) => item.kind === inboxFilter),
    [actionInbox, inboxFilter]
  );

  const sortRooms = (entries: { room: DealRoom; isOwner: boolean }[]) =>
    [...entries].sort((a, b) => {
      if (sortBy === 'client') {
        return a.room.clientName.localeCompare(b.room.clientName);
      }
      if (sortBy === 'notes') {
        const diff =
          (statsMap[b.room.id]?.openNotesCount ?? 0) -
          (statsMap[a.room.id]?.openNotesCount ?? 0);
        if (diff !== 0) return diff;
      }
      if (sortBy === 'approved') {
        const diff =
          (statsMap[b.room.id]?.approvedCount ?? 0) -
          (statsMap[a.room.id]?.approvedCount ?? 0);
        if (diff !== 0) return diff;
      }
      if (a.room.pinned !== b.room.pinned && filter !== 'archived') {
        return a.room.pinned ? -1 : 1;
      }
      return (b.room.updatedAt?.getTime() ?? 0) - (a.room.updatedAt?.getTime() ?? 0);
    });

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = combinedAll.filter(({ room, isOwner }) => {
      if (filter === 'archived' && !room.archived) return false;
      if (filter === 'active' && room.archived) return false;
      if (filter === 'unread' && (room.archived || (unreadCountsByRoom[room.id] ?? 0) <= 0)) {
        return false;
      }
      if (filter === 'pinned' && (room.archived || !isOwner || !room.pinned)) return false;
      if (filter === 'shared' && (room.archived || isOwner)) return false;
      if (filter === 'attention') {
        const st = statsMap[room.id];
        if (room.archived || !st || (st.openNotesCount === 0 && st.changesRequestedCount === 0)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        room.title.toLowerCase().includes(q) ||
        room.clientName.toLowerCase().includes(q) ||
        room.description.toLowerCase().includes(q) ||
        room.driveFolderName.toLowerCase().includes(q)
      );
    });
    return sortRooms(matched);
  }, [combinedAll, filter, searchQuery, sortBy, statsMap]);

  const filteredOwned = filteredEntries.filter((e) => e.isOwner).map((e) => e.room);
  const filteredShared = filteredEntries.filter((e) => !e.isOwner).map((e) => e.room);
  const totalRooms = ownedRooms.length + sharedRooms.length;
  const hasActiveFilter = searchQuery.trim().length > 0 || filter !== 'active';

  const FILTER_CHIPS: { id: DirectoryFilter; label: string }[] = [
    { id: 'active', label: 'Active' },
    { id: 'unread', label: 'Unread' },
    { id: 'pinned', label: 'Pinned' },
    { id: 'shared', label: 'Shared with me' },
    { id: 'attention', label: 'Needs attention' },
    { id: 'archived', label: 'Archived' },
  ];

  return (
    <div className="space-y-8 animate-fade-up">
      {/* Banner */}
      <div className="relative rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--surface)] min-h-[196px] flex items-end">
        {!coverError && (
          <img
            src={coverSrc}
            alt="Architectural gallery corridor"
            referrerPolicy="no-referrer"
            onError={() => setCoverError(true)}
            className="absolute inset-0 w-full h-full object-cover animate-cover-breath"
          />
        )}
        <div
          className={`absolute inset-0 ${
            theme === 'dark'
              ? 'bg-gradient-to-t from-[#0C1017]/92 via-[#0C1017]/65 to-[#0C1017]/25'
              : 'bg-gradient-to-t from-black/78 via-black/42 to-black/15'
          }`}
        />
        <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-white/80 mb-1.5">
              Client Deal Rooms
              {templatesCount > 0 && (
                <span className="font-mono-tabular">
                  {' '}
                  · {templatesCount} {templatesCount === 1 ? 'template' : 'templates'}
                </span>
              )}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-white text-balance">
              Your project directory
            </h1>
            <p className="text-sm text-white/80 mt-2 max-w-xl">
              Share branded Google Drive deal rooms with clients, collect structured approvals,
              and track milestone deliverables.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onBrowseAdHoc}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-white/15 text-white border border-white/25 hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-sm"
            >
              <FolderOpen className="w-4 h-4" />
              Browse Drive
            </button>
            <button
              type="button"
              onClick={onCreateRoom}
              className="btn-sheen inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-white text-[#11161D] hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Room
            </button>
          </div>
        </div>
      </div>

      {/* Legacy v1 room migration banner */}
      {legacyRooms.length > 0 && (
        <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              Migrate {legacyRooms.length}{' '}
              {legacyRooms.length === 1 ? 'previous deal room' : 'previous deal rooms'}
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Upgrade your existing private rooms to the new shared rooms format so you can
              invite clients, set approval policies, and add milestones.
            </p>
          </div>
          <button
            type="button"
            disabled={migratingLegacy}
            onClick={onMigrateLegacy}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${migratingLegacy ? 'animate-spin' : ''}`} />
            {migratingLegacy ? 'Migrating…' : 'Migrate rooms'}
          </button>
        </div>
      )}

      {/* Cross-room Action Inbox */}
      {!loading && actionInbox.length > 0 && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)]/40 transition-colors">
            <button
              type="button"
              onClick={() => setInboxOpen((v) => !v)}
              className="flex-1 min-w-0 flex items-center justify-between gap-3 py-0.5 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {inboxOpen ? (
                  <ChevronDown className="w-4 h-4 text-[var(--muted)] shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
                )}
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Action inbox
                </h2>
                <span className="font-mono-tabular text-xs text-[var(--muted)] truncate">
                  {actionInbox.length} pending across active rooms
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-3 text-[11px] font-mono-tabular text-[var(--muted)] shrink-0">
                {actionInbox.some((i) => i.kind === 'milestone') && (
                  <span className="text-red-700 dark:text-red-400">
                    {actionInbox.filter((i) => i.kind === 'milestone').length} overdue
                  </span>
                )}
                {actionInbox.some((i) => i.kind === 'changes') && (
                  <span className="text-amber-700 dark:text-amber-400">
                    {actionInbox.filter((i) => i.kind === 'changes').length} changes
                  </span>
                )}
                {actionInbox.some((i) => i.kind === 'note') && (
                  <span>
                    {actionInbox.filter((i) => i.kind === 'note').length} open notes
                  </span>
                )}
              </div>
            </button>
            {onOpenActionQueue && (
              <button
                type="button"
                onClick={onOpenActionQueue}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer whitespace-nowrap"
              >
                Open full queue
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
          <AnimatePresence initial={false}>
            {inboxOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden border-t border-[var(--border)]"
              >
              <div className="px-5 py-2 bg-[var(--surface-subtle)]/40 border-b border-[var(--border)] flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'milestone', label: 'Overdue milestones' },
                    { id: 'changes', label: 'Changes requested' },
                    { id: 'note', label: 'Open notes' },
                  ] as const
                ).map((tab) => {
                  const count =
                    tab.id === 'all'
                      ? actionInbox.length
                      : actionInbox.filter((i) => i.kind === tab.id).length;
                  if (tab.id !== 'all' && count === 0) return null;
                  const active = inboxFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInboxFilter(tab.id)}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      {tab.label} <span className="font-mono-tabular opacity-80">{count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="divide-y divide-[var(--border)] max-h-[260px] overflow-y-auto">
                {visibleInbox.slice(0, 25).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      onOpenActionItem
                        ? onOpenActionItem(item.room, item.target)
                        : onOpenRoom(item.room)
                    }
                    className="w-full px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-subtle)]/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {item.kind === 'milestone' ? (
                        <Clock className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                      ) : item.kind === 'changes' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                          <span className="font-medium text-[var(--foreground)] truncate max-w-[260px]">
                            {item.title}
                          </span>
                          <span className="text-[var(--muted)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[var(--muted)] truncate max-w-[200px]">
                            {item.room.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                  </button>
                ))}
                {visibleInbox.length > 25 && (
                  <p className="px-5 py-2 text-[11px] text-[var(--muted)] text-center">
                    Showing 25 of {visibleInbox.length} pending items.
                  </p>
                )}
              </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {/* Search, filter chips, and sort toolbar */}
      {!loading && totalRooms > 0 && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search rooms, clients, or Drive folders…"
                className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear room search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label htmlFor="room-sort-select" className="text-xs text-[var(--muted)]">
                Sort
              </label>
              <select
                id="room-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DirectorySort)}
                className="px-2.5 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
              >
                <option value="updated">Recently updated</option>
                <option value="client">Client name A–Z</option>
                <option value="notes">Most open notes</option>
                <option value="approved">Most approved</option>
              </select>

              <div
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]"
                role="group"
                aria-label="Directory layout"
              >
                {(
                  [
                    { id: 'grid', label: 'Cards', icon: LayoutGrid },
                    { id: 'table', label: 'Health table', icon: Table2 },
                  ] as const
                ).map((opt) => {
                  const active = layoutMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateLayoutMode(opt.id)}
                      className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                        active
                          ? 'text-[var(--foreground)]'
                          : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="dir-layout-pill"
                          transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                          className="absolute inset-0 rounded-md bg-[var(--surface)] shadow-sm pointer-events-none"
                        />
                      )}
                      <opt.icon className="relative z-10 w-3.5 h-3.5" />
                      <span className="relative z-10 hidden sm:inline">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter rooms"
          >
            {FILTER_CHIPS.map((chip) => {
              const active = filter === chip.id;
              const count = filterCounts[chip.id];
              if (chip.id === 'archived' && count === 0 && !active) return null;
              if (chip.id === 'unread' && count === 0 && !active) return null;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(chip.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : chip.id === 'unread'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className="font-mono-tabular text-[11px] opacity-80">{count}</span>
                </button>
              );
            })}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilter('active');
                }}
                className="text-xs text-[var(--muted)] hover:text-[var(--foreground)] px-2 py-1 cursor-pointer"
              >
                Reset
              </button>
            )}
            {onMarkAllRoomsRead && totalUnreadMessages > 0 && (
              <button
                type="button"
                onClick={onMarkAllRoomsRead}
                className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                Mark all read ({totalUnreadMessages})
              </button>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-48 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="h-3 w-24 rounded skeleton-shimmer" />
                <div className="h-5 w-48 rounded skeleton-shimmer" />
                <div className="h-3 w-full rounded skeleton-shimmer" />
              </div>
              <div className="h-3 w-32 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : totalRooms === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
          <FolderOpen className="w-9 h-9 text-[var(--muted)] mx-auto mb-3" />
          <h2 className="font-display text-2xl font-medium text-[var(--foreground)] mb-2">
            No deal rooms yet
          </h2>
          <p className="text-sm text-[var(--muted)] max-w-md mx-auto leading-relaxed mb-6">
            Link a Google Drive project folder to create your first client deal room. Every deck,
            spec, and deliverable inside will be organized automatically.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onCreateRoom}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create First Room
            </button>
            <button
              type="button"
              onClick={onBrowseAdHoc}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Open Any Drive Folder
            </button>
          </div>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
          <p className="font-display text-xl font-medium text-[var(--foreground)] mb-1.5">
            {filter === 'archived' ? 'No archived rooms' : 'No matching rooms'}
          </p>
          <p className="text-sm text-[var(--muted)] mb-5">
            {filter === 'archived'
              ? 'Archive completed rooms to keep your active directory uncluttered without deleting anything.'
              : 'Try adjusting your search or filter selection.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilter('active');
            }}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Show active rooms
          </button>
        </div>
      ) : layoutMode === 'table' ? (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)]/70 text-[11px] font-semibold text-[var(--muted)]">
                  <th className="py-2.5 px-4">Room</th>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">Readiness</th>
                  <th className="py-2.5 px-3 text-right">Approved</th>
                  <th className="py-2.5 px-3 text-right">In review</th>
                  <th className="py-2.5 px-3 text-right">Changes</th>
                  <th className="py-2.5 px-3 text-right">Open notes</th>
                  <th className="py-2.5 px-3 text-right">Unread</th>
                  <th className="py-2.5 px-3">Updated</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredEntries.map(({ room, isOwner }) => {
                  const st = statsMap[room.id];
                  const unread = unreadCountsByRoom[room.id] ?? 0;
                  const approved = st?.approvedCount ?? 0;
                  const inReview = st?.inReviewCount ?? 0;
                  const changes = st?.changesRequestedCount ?? 0;
                  const trackedTotal = approved + inReview + changes;
                  const msTotal = st?.totalMilestones ?? 0;
                  const msDone = st?.completedMilestones ?? 0;
                  const readinessPct =
                    msTotal > 0
                      ? Math.round((msDone / msTotal) * 100)
                      : trackedTotal > 0
                        ? Math.round((approved / trackedTotal) * 100)
                        : 0;
                  const tone = ACCENT_TONE_META[room.accentTone || 'cobalt'];
                  const overdueMs = st?.overdueMilestones?.length ?? 0;
                  return (
                    <tr
                      key={room.id}
                      onClick={() => onOpenRoom(room)}
                      className="hover:bg-[var(--surface-subtle)]/60 transition-colors cursor-pointer group"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5 min-w-[200px]">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: theme === 'dark' ? tone.darkSwatch : tone.swatch,
                            }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-[var(--foreground)] group-hover:text-[var(--accent)] truncate">
                              {room.title}
                              {!isOwner && (
                                <span className="ml-1.5 text-[10px] font-normal text-[var(--muted)]">
                                  Shared
                                </span>
                              )}
                            </p>
                            {overdueMs > 0 && (
                              <p className="text-[10.5px] text-red-700 dark:text-red-400 font-medium">
                                {overdueMs} overdue {overdueMs === 1 ? 'milestone' : 'milestones'}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[var(--foreground-secondary)] whitespace-nowrap">
                        {room.clientName}
                      </td>
                      <td className="py-3 px-3 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                changes > 0 || overdueMs > 0
                                  ? 'bg-amber-500'
                                  : readinessPct === 100
                                    ? 'bg-emerald-600 dark:bg-emerald-500'
                                    : 'bg-[var(--accent)]'
                              }`}
                              style={{ width: `${readinessPct}%` }}
                            />
                          </div>
                          <span className="font-mono-tabular text-[11px] text-[var(--muted)]">
                            {readinessPct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-emerald-700 dark:text-emerald-400">
                        {approved}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-[var(--foreground-secondary)]">
                        {inReview}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono-tabular ${
                          changes > 0
                            ? 'text-red-700 dark:text-red-400 font-semibold'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {changes}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono-tabular ${
                          (st?.openNotesCount ?? 0) > 0
                            ? 'text-amber-700 dark:text-amber-400 font-medium'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {st?.openNotesCount ?? 0}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular">
                        {unread > 0 ? (
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">
                            {unread}
                          </span>
                        ) : (
                          <span className="text-[var(--muted)]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[var(--muted)] whitespace-nowrap">
                        {formatShortDate(room.updatedAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--accent)] group-hover:underline">
                          Open
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="space-y-8">
          {filteredOwned.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xs font-semibold text-[var(--muted)]">
                {filter === 'archived' ? 'Archived rooms' : 'My rooms'} ({filteredOwned.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredOwned.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    isOwner
                    stats={statsMap[room.id]}
                    unreadCount={unreadCountsByRoom[room.id] ?? 0}
                    theme={theme}
                    onOpen={() => onOpenRoom(room)}
                    onEdit={() => onEditRoom(room)}
                    onDuplicate={onDuplicateRoom ? () => onDuplicateRoom(room) : undefined}
                    onShare={() => onShareRoom(room)}
                    onTogglePin={() => onTogglePin(room)}
                    onToggleArchive={() => onToggleArchive(room)}
                    onCopyLink={() => onCopyRoomLink(room)}
                    onSaveTemplate={() => onSaveAsTemplate(room)}
                    onDelete={() => onDeleteRoom(room)}
                  />
                ))}
              </div>
            </section>
          )}

          {filteredShared.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xs font-semibold text-[var(--muted)]">
                Shared with me ({filteredShared.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredShared.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    isOwner={false}
                    stats={statsMap[room.id]}
                    unreadCount={unreadCountsByRoom[room.id] ?? 0}
                    theme={theme}
                    onOpen={() => onOpenRoom(room)}
                    onEdit={() => onEditRoom(room)}
                    onShare={() => onShareRoom(room)}
                    onTogglePin={() => onTogglePin(room)}
                    onToggleArchive={() => onToggleArchive(room)}
                    onCopyLink={() => onCopyRoomLink(room)}
                    onSaveTemplate={() => onSaveAsTemplate(room)}
                    onDelete={() => onDeleteRoom(room)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
