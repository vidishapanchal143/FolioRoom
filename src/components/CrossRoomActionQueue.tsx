import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FolderOpen,
  Inbox,
  Mail,
  MessageSquareText,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  ACCENT_TONE_META,
  formatRelativeTime,
  getClientMonogram,
  MILESTONE_STATUS_META,
  STATUS_META,
} from '../lib/classify';
import type { DealRoom, RoomHealthStats, ThemeMode } from '../types';
import type { CrossRoomActionTarget } from './RoomDirectoryView';

type QueueCategory = 'all' | 'milestone' | 'overdue_deliverable' | 'changes' | 'note';
type QueueGrouping = 'urgency' | 'room';
type DueWindowFilter = 'all' | 'overdue' | 'today' | 'week';

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

interface QueueEntry {
  id: string;
  itemId: string;
  kind: Exclude<QueueCategory, 'all'>;
  room: DealRoom;
  title: string;
  subtitle: string;
  badgeText: string;
  dueDate?: string;
  daysDiff: number | null;
  overdue: boolean;
  urgencyScore: number;
  target: CrossRoomActionTarget;
  timestampMs?: number;
}

interface CrossRoomActionQueueProps {
  open: boolean;
  ownedRooms: DealRoom[];
  sharedRooms: DealRoom[];
  statsMap: Record<string, RoomHealthStats>;
  loading?: boolean;
  theme: ThemeMode;
  onClose: () => void;
  onRefresh?: () => void;
  onOpenActionItem: (room: DealRoom, target: CrossRoomActionTarget) => void;
  onOpenRoom: (room: DealRoom) => void;
  onCompleteMilestone?: (room: DealRoom, milestoneId: string, title: string) => Promise<void>;
  onResolveNote?: (room: DealRoom, commentId: string, fileName: string) => Promise<void>;
  onCopyText?: (text: string, successMessage: string) => void;
  onToast?: (kind: 'success' | 'error' | 'info', message: string) => void;
}

function getDaysDiffFromToday(isoDate: string): number | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return null;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDueBadge(isoDate: string): string {
  const days = getDaysDiffFromToday(isoDate);
  if (days === null) return isoDate || 'No due date';
  if (days < 0) return `Overdue ${Math.abs(days)}d`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days}d`;
}

export function buildCrossRoomQueueCount(
  rooms: DealRoom[],
  statsMap: Record<string, RoomHealthStats>
): { total: number; overdue: number } {
  let total = 0;
  let overdue = 0;
  for (const room of rooms) {
    if (room.archived) continue;
    const st = statsMap[room.id];
    if (!st) continue;
    const pendingMs = st.pendingMilestones ?? [];
    const overdueMs =
      pendingMs.length > 0
        ? pendingMs.filter((m) => m.overdue).length
        : (st.overdueMilestones ?? []).length;
    const msCount = pendingMs.length > 0 ? pendingMs.length : overdueMs;
    const odCount = (st.overdueDeliverables ?? []).length;
    const chIds = new Set((st.changesFiles ?? []).map((c) => c.fileId));
    const odIds = new Set((st.overdueDeliverables ?? []).map((d) => d.fileId));
    let extraChanges = 0;
    for (const fid of chIds) {
      if (!odIds.has(fid)) extraChanges += 1;
    }
    const notesCount = (st.openNotesItems ?? []).length;
    total += msCount + odCount + extraChanges + notesCount;
    overdue += overdueMs + odCount;
  }
  return { total, overdue };
}

export function CrossRoomActionQueue({
  open,
  ownedRooms,
  sharedRooms,
  statsMap,
  loading = false,
  theme,
  onClose,
  onRefresh,
  onOpenActionItem,
  onOpenRoom,
  onCompleteMilestone,
  onResolveNote,
  onCopyText,
  onToast,
}: CrossRoomActionQueueProps) {
  const [category, setCategory] = useState<QueueCategory>('all');
  const [grouping, setGrouping] = useState<QueueGrouping>('urgency');
  const [dueWindow, setDueWindow] = useState<DueWindowFilter>('all');
  const [roomFilter, setRoomFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const ownedRoomIds = useMemo(
    () => new Set(ownedRooms.map((r) => r.id)),
    [ownedRooms]
  );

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

  const activeRooms = useMemo(
    () =>
      [...ownedRooms, ...sharedRooms]
        .filter((r) => !r.archived)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [ownedRooms, sharedRooms]
  );

  const allEntries = useMemo<QueueEntry[]>(() => {
    const entries: QueueEntry[] = [];
    for (const room of activeRooms) {
      const st = statsMap[room.id];
      if (!st) continue;

      const pendingMs = st.pendingMilestones ?? [];
      if (pendingMs.length > 0) {
        for (const m of pendingMs) {
          const days = getDaysDiffFromToday(m.dueDate);
          const statusLabel = MILESTONE_STATUS_META[m.status]?.label ?? m.status;
          const urgencyScore = m.overdue
            ? 0 + Math.max(-365, days ?? -1) * 0.01
            : m.dueDate
              ? 100 + Math.max(0, days ?? 90)
              : 500;
          entries.push({
            id: `ms:${room.id}:${m.id}`,
            itemId: m.id,
            kind: 'milestone',
            room,
            title: m.title,
            subtitle: `${statusLabel}${
              m.linkedCount > 0
                ? ` · ${m.linkedCount} linked ${m.linkedCount === 1 ? 'file' : 'files'}`
                : ''
            }${m.dueDate ? ` · ${m.dueDate}` : ''}`,
            badgeText: m.dueDate ? formatDueBadge(m.dueDate) : statusLabel,
            dueDate: m.dueDate || undefined,
            daysDiff: days,
            overdue: m.overdue,
            urgencyScore,
            target: { kind: 'milestone' },
          });
        }
      } else {
        for (const m of st.overdueMilestones ?? []) {
          const days = getDaysDiffFromToday(m.dueDate);
          entries.push({
            id: `ms:${room.id}:${m.id}`,
            itemId: m.id,
            kind: 'milestone',
            room,
            title: m.title,
            subtitle: `Overdue milestone · due ${m.dueDate}`,
            badgeText: formatDueBadge(m.dueDate),
            dueDate: m.dueDate || undefined,
            daysDiff: days,
            overdue: true,
            urgencyScore: 0 + Math.max(-365, days ?? -1) * 0.01,
            target: { kind: 'milestone' },
          });
        }
      }

      const overdueFileIds = new Set<string>();
      for (const od of st.overdueDeliverables ?? []) {
        overdueFileIds.add(od.fileId);
        const days = getDaysDiffFromToday(od.dueDate);
        const statusLabel = STATUS_META[od.status]?.label ?? od.status;
        entries.push({
          id: `od:${room.id}:${od.fileId}`,
          itemId: od.fileId,
          kind: 'overdue_deliverable',
          room,
          title: od.summaryNote
            ? od.summaryNote.slice(0, 72)
            : `Overdue deliverable (${od.fileId.slice(0, 8)}…)`,
          subtitle: `${statusLabel} · due ${od.dueDate}`,
          badgeText: formatDueBadge(od.dueDate),
          dueDate: od.dueDate || undefined,
          daysDiff: days,
          overdue: true,
          urgencyScore: 5 + Math.max(-365, days ?? -1) * 0.01,
          target: { kind: 'changes', fileId: od.fileId, fileName: 'Overdue deliverable' },
        });
      }

      for (const ch of st.changesFiles ?? []) {
        if (overdueFileIds.has(ch.fileId)) continue;
        entries.push({
          id: `ch:${room.id}:${ch.fileId}`,
          itemId: ch.fileId,
          kind: 'changes',
          room,
          title: 'Changes requested deliverable',
          subtitle: 'Review requested updates inside this room',
          badgeText: 'Changes requested',
          daysDiff: null,
          overdue: false,
          urgencyScore: 220,
          target: { kind: 'changes', fileId: ch.fileId },
        });
      }

      for (const note of st.openNotesItems ?? []) {
        entries.push({
          id: `note:${room.id}:${note.id}`,
          itemId: note.id,
          kind: 'note',
          room,
          title: note.fileName,
          subtitle: `${note.authorName}: ${note.body}`,
          badgeText: note.createdAtMs
            ? formatRelativeTime(new Date(note.createdAtMs))
            : 'Open note',
          daysDiff: null,
          overdue: false,
          urgencyScore: 320,
          target: { kind: 'note', fileId: note.fileId, fileName: note.fileName },
          timestampMs: note.createdAtMs,
        });
      }
    }

    entries.sort((a, b) => {
      if (a.urgencyScore !== b.urgencyScore) return a.urgencyScore - b.urgencyScore;
      return (b.timestampMs ?? 0) - (a.timestampMs ?? 0);
    });
    return entries;
  }, [activeRooms, statsMap]);

  const counts = useMemo(() => {
    let milestones = 0;
    let overdueDeliverables = 0;
    let changes = 0;
    let notes = 0;
    let overdue = 0;
    let dueToday = 0;
    let dueWeek = 0;
    for (const e of allEntries) {
      if (e.overdue) overdue += 1;
      if (e.daysDiff === 0) dueToday += 1;
      if (e.daysDiff !== null && e.daysDiff >= 0 && e.daysDiff <= 7) dueWeek += 1;
      if (e.kind === 'milestone') milestones += 1;
      else if (e.kind === 'overdue_deliverable') overdueDeliverables += 1;
      else if (e.kind === 'changes') changes += 1;
      else if (e.kind === 'note') notes += 1;
    }
    return {
      all: allEntries.length,
      milestone: milestones,
      overdue_deliverable: overdueDeliverables,
      changes,
      note: notes,
      overdue,
      dueToday,
      dueWeek,
    };
  }, [allEntries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (category !== 'all' && e.kind !== category) return false;
      if (dueWindow === 'overdue' && !e.overdue) return false;
      if (dueWindow === 'today' && e.daysDiff !== 0) return false;
      if (
        dueWindow === 'week' &&
        (e.daysDiff === null || e.daysDiff < 0 || e.daysDiff > 7)
      ) {
        return false;
      }
      if (roomFilter !== 'all' && e.room.id !== roomFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.subtitle.toLowerCase().includes(q) ||
        e.room.title.toLowerCase().includes(q) ||
        e.room.clientName.toLowerCase().includes(q)
      );
    });
  }, [allEntries, category, dueWindow, roomFilter, query]);

  const groupedByRoom = useMemo(() => {
    const map = new Map<string, { room: DealRoom; entries: QueueEntry[] }>();
    for (const entry of filtered) {
      const existing = map.get(entry.room.id);
      if (existing) existing.entries.push(entry);
      else map.set(entry.room.id, { room: entry.room, entries: [entry] });
    }
    return Array.from(map.values()).sort((a, b) => {
      const aOverdue = a.entries.filter((e) => e.overdue).length;
      const bOverdue = b.entries.filter((e) => e.overdue).length;
      if (bOverdue !== aOverdue) return bOverdue - aOverdue;
      return b.entries.length - a.entries.length;
    });
  }, [filtered]);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const headers = ['Room', 'Client', 'Type', 'Title', 'Details', 'Due Date', 'Status / Timing', 'Overdue'];
    const kindLabels: Record<QueueEntry['kind'], string> = {
      milestone: 'Milestone',
      overdue_deliverable: 'Overdue Deliverable',
      changes: 'Changes Requested',
      note: 'Open Client Note',
    };
    const rows = filtered.map((e) => [
      e.room.title,
      e.room.clientName,
      kindLabels[e.kind],
      e.title,
      e.subtitle,
      e.dueDate ?? '',
      e.badgeText,
      e.overdue ? 'Yes' : 'No',
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(String(cell))).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `folioroom-action-queue-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onToast?.('success', `Exported ${filtered.length} action queue items to CSV.`);
  };

  const handleCopyDigest = () => {
    if (filtered.length === 0 || !onCopyText) return;
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const byRoom = new Map<string, { room: DealRoom; items: QueueEntry[] }>();
    for (const e of filtered) {
      const existing = byRoom.get(e.room.id);
      if (existing) existing.items.push(e);
      else byRoom.set(e.room.id, { room: e.room, items: [e] });
    }
    const sections = Array.from(byRoom.values()).map(({ room, items }) => {
      const lines = items.map(
        (i) => `  - [${i.overdue ? 'OVERDUE' : i.badgeText}] ${i.title} (${i.subtitle})`
      );
      return `${room.clientName} — ${room.title}\nLink: ${baseUrl}?room=${room.id}\n${lines.join('\n')}`;
    });
    const text = `FolioRoom Action Queue Digest (${new Date().toLocaleDateString()})\n${filtered.length} pending across ${byRoom.size} ${byRoom.size === 1 ? 'room' : 'rooms'}\n\n${sections.join('\n\n')}`;
    onCopyText(text, 'Copied Action Queue digest to clipboard.');
  };

  const handleCopyOverdueReminders = () => {
    if (!onCopyText) return;
    const overdueEntries = allEntries.filter((e) => e.overdue);
    if (overdueEntries.length === 0) return;
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const recipients = new Set<string>();
    const byRoom = new Map<string, { room: DealRoom; items: QueueEntry[] }>();
    for (const e of overdueEntries) {
      for (const email of e.room.reviewerEmails ?? []) {
        if (email.trim()) recipients.add(email.trim());
      }
      const existing = byRoom.get(e.room.id);
      if (existing) existing.items.push(e);
      else byRoom.set(e.room.id, { room: e.room, items: [e] });
    }
    const roomBlocks = Array.from(byRoom.values()).map(({ room, items }) => {
      const lines = items.map((i) => `  • ${i.title} (${i.badgeText})`);
      return `${room.title} (${room.clientName})\n${lines.join('\n')}\nOpen room: ${baseUrl}?room=${room.id}`;
    });
    const toHeader = recipients.size > 0 ? `To: ${Array.from(recipients).join(', ')}\n` : '';
    const draft = `${toHeader}Subject: Action needed — ${overdueEntries.length} overdue ${overdueEntries.length === 1 ? 'item' : 'items'} across ${byRoom.size} active deal ${byRoom.size === 1 ? 'room' : 'rooms'}\n\nHi team,\n\nQuick follow-up on the overdue milestones and deliverables awaiting review:\n\n${roomBlocks.join('\n\n')}\n\nPlease open the links above to leave feedback or record your signoff.\n\nThanks!`;
    onCopyText(
      draft,
      `Copied overdue reminder draft covering ${byRoom.size} ${byRoom.size === 1 ? 'room' : 'rooms'}.`
    );
  };

  const handleInlineComplete = async (entry: QueueEntry) => {
    if (!onCompleteMilestone || busyId) return;
    setBusyId(entry.id);
    try {
      await onCompleteMilestone(entry.room, entry.itemId, entry.title);
    } finally {
      setBusyId(null);
    }
  };

  const handleInlineResolve = async (entry: QueueEntry) => {
    if (!onResolveNote || busyId) return;
    setBusyId(entry.id);
    try {
      await onResolveNote(entry.room, entry.itemId, entry.title);
    } finally {
      setBusyId(null);
    }
  };

  const renderEntryRow = (entry: QueueEntry, hideRoom = false) => {
    const icon =
      entry.kind === 'milestone' ? (
        <Clock
          className={`w-4 h-4 shrink-0 mt-0.5 ${
            entry.overdue ? 'text-red-600 dark:text-red-400' : 'text-[var(--accent)]'
          }`}
        />
      ) : entry.kind === 'overdue_deliverable' ? (
        <CalendarClock className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
      ) : entry.kind === 'changes' ? (
        <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
      ) : (
        <MessageSquareText className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
      );

    const canMarkDone =
      entry.kind === 'milestone' &&
      Boolean(onCompleteMilestone) &&
      ownedRoomIds.has(entry.room.id);
    const canResolve =
      entry.kind === 'note' &&
      Boolean(onResolveNote);
    const isBusy = busyId === entry.id;

    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: 24, height: 0, paddingTop: 0, paddingBottom: 0, overflow: 'hidden' }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        key={entry.id}
        className="px-5 py-3 flex items-start justify-between gap-3 hover:bg-[var(--surface-subtle)]/70 transition-colors group"
      >
        <button
          type="button"
          onClick={() => {
            onOpenActionItem(entry.room, entry.target);
            onClose();
          }}
          className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer"
        >
          {icon}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
              <span className="font-semibold text-[var(--foreground)] group-hover:text-[var(--accent)] transition-colors truncate max-w-[270px]">
                {entry.title}
              </span>
              {!hideRoom && (
                <>
                  <span className="text-[var(--muted)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[var(--muted)] truncate max-w-[180px]">
                    {entry.room.title}
                  </span>
                </>
              )}
            </div>
            <p className="text-[11px] text-[var(--muted)] mt-0.5 line-clamp-2">
              {entry.subtitle}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0 pt-0.5">
          {canMarkDone && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleInlineComplete(entry)}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-[var(--border)] bg-[var(--background)] text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              title="Mark milestone complete"
            >
              <Check className="w-3 h-3" />
              {isBusy ? 'Saving…' : 'Done'}
            </button>
          )}
          {canResolve && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleInlineResolve(entry)}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-secondary)] hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              title="Resolve client note"
            >
              <Check className="w-3 h-3" />
              {isBusy ? 'Saving…' : 'Resolve'}
            </button>
          )}
          <span
            className={`text-[11px] font-mono-tabular whitespace-nowrap ${
              entry.overdue
                ? 'text-red-700 dark:text-red-400 font-medium'
                : entry.kind === 'changes'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-[var(--muted)]'
            }`}
          >
            {entry.badgeText}
          </span>
          <button
            type="button"
            aria-label={`Open ${entry.title}`}
            onClick={() => {
              onOpenActionItem(entry.room, entry.target);
              onClose();
            }}
            className="text-[var(--muted)] hover:text-[var(--accent)] cursor-pointer transition-transform duration-150 group-hover:translate-x-0.5"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </motion.div>
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Cross-room action queue"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36, mass: 0.85 }}
            className="relative z-10 w-full max-w-[680px] h-full bg-[var(--surface)] border-l border-[var(--border)] shadow-[var(--shadow-drawer)] flex flex-col"
          >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center shrink-0 text-[var(--accent)] mt-0.5">
              <Inbox className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-medium text-[var(--foreground)] leading-snug">
                Action Queue
              </h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Pending milestones, overdue deliverables, and unresolved client notes across{' '}
                <span className="font-mono-tabular">{activeRooms.length}</span> active{' '}
                {activeRooms.length === 1 ? 'room' : 'rooms'}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onCopyText && counts.overdue > 0 && (
              <button
                type="button"
                onClick={handleCopyOverdueReminders}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-400 hover:bg-red-500/15 cursor-pointer whitespace-nowrap"
                title="Copy reminder email draft covering all overdue rooms"
              >
                <Mail className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Remind overdue</span>
              </button>
            )}
            {onCopyText && filtered.length > 0 && (
              <button
                type="button"
                onClick={handleCopyDigest}
                className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                title="Copy filtered queue digest"
                aria-label="Copy filtered queue digest"
              >
                <Copy className="w-4 h-4" />
              </button>
            )}
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                title="Export filtered queue as CSV"
                aria-label="Export filtered queue as CSV"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
            {onRefresh && (
              <button
                type="button"
                disabled={loading}
                onClick={onRefresh}
                className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer"
                title="Refresh action queue"
                aria-label="Refresh action queue"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              aria-label="Close action queue"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-6 py-3.5 border-b border-[var(--border)] bg-[var(--background)] grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <p className="text-[11px] text-[var(--muted)]">Total pending</p>
            <p className="font-mono-tabular text-xl font-semibold text-[var(--foreground)] leading-tight mt-0.5">
              {counts.all}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--muted)]">Overdue</p>
            <p
              className={`font-mono-tabular text-xl font-semibold leading-tight mt-0.5 ${
                counts.overdue > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-[var(--foreground)]'
              }`}
            >
              {counts.overdue}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--muted)]">Pending milestones</p>
            <p className="font-mono-tabular text-xl font-semibold text-[var(--foreground)] leading-tight mt-0.5">
              {counts.milestone}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--muted)]">Open notes</p>
            <p className="font-mono-tabular text-xl font-semibold text-[var(--foreground)] leading-tight mt-0.5">
              {counts.note}
            </p>
          </div>
        </div>

        {/* Filters & Controls */}
        <div className="px-6 py-3 border-b border-[var(--border)] space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search queue, rooms, clients, or notes…"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>

            {activeRooms.length > 1 && (
              <select
                value={roomFilter}
                onChange={(e) => setRoomFilter(e.target.value)}
                aria-label="Filter by deal room"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] max-w-[180px]"
              >
                <option value="all">All rooms ({activeRooms.length})</option>
                {activeRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex items-center p-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] shrink-0">
              {(
                [
                  { id: 'urgency', label: 'Urgency' },
                  { id: 'room', label: 'By room' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGrouping(g.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                    grouping === g.id
                      ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All', count: counts.all },
                { id: 'milestone', label: 'Pending milestones', count: counts.milestone },
                {
                  id: 'overdue_deliverable',
                  label: 'Overdue files',
                  count: counts.overdue_deliverable,
                },
                { id: 'changes', label: 'Changes requested', count: counts.changes },
                { id: 'note', label: 'Open notes', count: counts.note },
              ] as const
            ).map((tab) => {
              if (tab.id !== 'all' && tab.count === 0 && category !== tab.id) return null;
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {tab.label} <span className="font-mono-tabular opacity-80">{tab.count}</span>
                </button>
              );
            })}

            <div className="ml-auto flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: 'All dates', count: counts.all },
                  { id: 'overdue', label: 'Overdue', count: counts.overdue },
                  { id: 'today', label: 'Today', count: counts.dueToday },
                  { id: 'week', label: 'Next 7d', count: counts.dueWeek },
                ] as const
              ).map((win) => {
                if (win.id !== 'all' && win.count === 0 && dueWindow !== win.id) return null;
                const active = dueWindow === win.id;
                const isOverdueChip = win.id === 'overdue';
                return (
                  <button
                    key={win.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDueWindow(win.id)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? isOverdueChip
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : isOverdueChip
                          ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400 hover:bg-red-500/15'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {win.label} <span className="font-mono-tabular opacity-80">{win.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Queue Body */}
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-6 py-16 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <h3 className="font-display text-lg font-medium text-[var(--foreground)]">
                {allEntries.length === 0 ? 'All active rooms are caught up' : 'No matching items'}
              </h3>
              <p className="text-xs text-[var(--muted)] max-w-sm mx-auto">
                {allEntries.length === 0
                  ? 'No pending milestones, overdue deliverables, or open client notes right now.'
                  : 'Try adjusting your category filter, due window, room filter, or search term.'}
              </p>
              {allEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory('all');
                    setDueWindow('all');
                    setRoomFilter('all');
                    setQuery('');
                  }}
                  className="mt-2 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : grouping === 'urgency' ? (
            <div className="divide-y divide-[var(--border)]">
              <AnimatePresence initial={false}>
                {filtered.map((entry) => renderEntryRow(entry, false))}
              </AnimatePresence>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              <AnimatePresence initial={false}>
                {groupedByRoom.map(({ room, entries }) => {
                  const tone = ACCENT_TONE_META[room.accentTone] ?? ACCENT_TONE_META.cobalt;
                  const swatch = theme === 'dark' ? tone.darkSwatch : tone.swatch;
                  const overdueInRoom = entries.filter((e) => e.overdue).length;
                  return (
                    <motion.section layout key={room.id} exit={{ opacity: 0, height: 0, overflow: 'hidden' }}>
                      <header className="px-5 py-2.5 bg-[var(--surface-subtle)]/70 border-b border-[var(--border)] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-6 h-6 rounded flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                            style={{ backgroundColor: swatch }}
                          >
                            {getClientMonogram(room.clientName)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs">
                              <span className="font-semibold text-[var(--foreground)] truncate">
                                {room.title}
                              </span>
                              <span className="text-[var(--muted)] font-mono-tabular shrink-0">
                                {entries.length}
                              </span>
                              {overdueInRoom > 0 && (
                                <span className="text-[11px] font-mono-tabular text-red-700 dark:text-red-400 shrink-0">
                                  · {overdueInRoom} overdue
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[var(--muted)] truncate">
                              {room.clientName}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenRoom(room);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <FolderOpen className="w-3 h-3" />
                          Open room
                        </button>
                      </header>
                      <div className="divide-y divide-[var(--border)]">
                        <AnimatePresence initial={false}>
                          {entries.map((entry) => renderEntryRow(entry, true))}
                        </AnimatePresence>
                      </div>
                    </motion.section>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
