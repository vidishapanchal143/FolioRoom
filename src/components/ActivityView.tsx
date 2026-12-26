import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Mail,
  MessageSquareText,
  Search,
  ShieldCheck,
  Upload,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  formatClockTime,
  formatDateTime,
  formatFileSize,
  formatRelativeTime,
  resolveEffectiveStatus,
} from '../lib/classify';
import type {
  AuditEvent,
  AuditEventType,
  DealRoom,
  DriveItem,
  EffectiveRole,
  FileMeta,
  ReviewComment,
  RoomMember,
} from '../types';

type AuditFilterChipId =
  | 'approvals'
  | 'file_views'
  | 'room_visits'
  | 'comments'
  | 'uploads'
  | 'access';
type RoleFilter = 'all' | 'reviewer' | 'viewer' | 'owner';
type DateRangeFilter = 'all' | 'today' | '7d' | '30d';

function getActorFilterKey(ev: AuditEvent): string {
  return (ev.actorEmail || ev.actorName || '').trim().toLowerCase();
}

interface ActivityViewProps {
  activeRoom: DealRoom | null;
  items: DriveItem[];
  fileMeta: Record<string, FileMeta>;
  members: RoomMember[];
  comments: ReviewComment[];
  auditEvents: AuditEvent[];
  auditLoading: boolean;
  auditError: string | null;
  auditFromCache: boolean;
  auditLimit: number;
  viewCounts: Record<string, number>;
  lastVisitByEmail: Record<string, Date>;
  isOwner?: boolean;
  onOpenDigestModal?: () => void;
  onLoadMore: () => void;
  onPreviewItem: (item: DriveItem) => void;
  onOpenFileById: (fileId: string, fileName: string) => void;
  onGoToRooms: () => void;
}

const FILTER_CHIPS: {
  id: AuditFilterChipId;
  label: string;
  types: AuditEventType[];
  Icon: typeof CheckCircle2;
}[] = [
  {
    id: 'approvals',
    label: 'Approvals',
    types: ['signoff_decision', 'status_change'],
    Icon: CheckCircle2,
  },
  {
    id: 'file_views',
    label: 'File views',
    types: ['file_view'],
    Icon: Eye,
  },
  {
    id: 'room_visits',
    label: 'Room visits',
    types: ['room_visit'],
    Icon: Clock,
  },
  {
    id: 'comments',
    label: 'Comments',
    types: ['comment_added', 'comment_resolved'],
    Icon: MessageSquareText,
  },
  {
    id: 'uploads',
    label: 'Uploads',
    types: ['file_uploaded', 'file_created'],
    Icon: Upload,
  },
  {
    id: 'access',
    label: 'Access',
    types: ['member_invited', 'member_removed'],
    Icon: UserPlus,
  },
];

const ROLE_LABELS: Record<EffectiveRole, string> = {
  owner: 'Owner',
  reviewer: 'Reviewer',
  viewer: 'Viewer',
};

function matchesSelectedChips(
  type: AuditEventType,
  selected: Set<AuditFilterChipId>
): boolean {
  if (selected.size === 0) return true;
  for (const chip of FILTER_CHIPS) {
    if (selected.has(chip.id) && chip.types.includes(type)) {
      return true;
    }
  }
  return false;
}

function getEventCopy(type: AuditEventType): {
  verb: string;
  categoryLabel: string;
  toneClass: string;
} {
  switch (type) {
    case 'room_visit':
      return {
        verb: 'visited the deal room',
        categoryLabel: 'Visit',
        toneClass: 'text-[var(--accent)]',
      };
    case 'file_view':
      return {
        verb: 'previewed',
        categoryLabel: 'File view',
        toneClass: 'text-[var(--accent)]',
      };
    case 'signoff_decision':
      return {
        verb: 'recorded a signoff decision on',
        categoryLabel: 'Signoff',
        toneClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'status_change':
      return {
        verb: 'updated status on',
        categoryLabel: 'Status',
        toneClass: 'text-amber-700 dark:text-amber-400',
      };
    case 'file_uploaded':
      return {
        verb: 'uploaded',
        categoryLabel: 'Upload',
        toneClass: 'text-[var(--foreground)]',
      };
    case 'file_created':
      return {
        verb: 'created',
        categoryLabel: 'Created',
        toneClass: 'text-[var(--foreground)]',
      };
    case 'comment_added':
      return {
        verb: 'left a review note on',
        categoryLabel: 'Note',
        toneClass: 'text-[var(--muted)]',
      };
    case 'comment_resolved':
      return {
        verb: 'updated review note on',
        categoryLabel: 'Note',
        toneClass: 'text-[var(--muted)]',
      };
    case 'member_invited':
      return {
        verb: 'invited',
        categoryLabel: 'Access',
        toneClass: 'text-[var(--foreground)]',
      };
    case 'member_removed':
      return {
        verb: 'removed',
        categoryLabel: 'Access',
        toneClass: 'text-red-700 dark:text-red-400',
      };
  }
}

function EventIcon({ type }: { type: AuditEventType }) {
  const cls = 'w-4 h-4';
  switch (type) {
    case 'room_visit':
    case 'file_view':
      return <Eye className={`${cls} text-[var(--accent)]`} />;
    case 'signoff_decision':
      return <CheckCircle2 className={`${cls} text-emerald-700 dark:text-emerald-400`} />;
    case 'status_change':
      return <ShieldCheck className={`${cls} text-amber-700 dark:text-amber-400`} />;
    case 'file_uploaded':
      return <Upload className={`${cls} text-[var(--foreground-secondary)]`} />;
    case 'file_created':
      return <FilePlus2 className={`${cls} text-[var(--foreground-secondary)]`} />;
    case 'comment_added':
    case 'comment_resolved':
      return <MessageSquareText className={`${cls} text-[var(--muted)]`} />;
    case 'member_invited':
      return <UserPlus className={`${cls} text-[var(--foreground-secondary)]`} />;
    case 'member_removed':
      return <UserMinus className={`${cls} text-red-700 dark:text-red-400`} />;
  }
}

function getDayGroupLabel(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return 'Recent';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  }).format(date);
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function ActivityView({
  activeRoom,
  items,
  fileMeta,
  members,
  comments,
  auditEvents,
  auditLoading,
  auditError,
  auditFromCache,
  auditLimit,
  viewCounts,
  lastVisitByEmail,
  isOwner = false,
  onOpenDigestModal,
  onLoadMore,
  onPreviewItem,
  onOpenFileById,
  onGoToRooms,
}: ActivityViewProps) {
  const [selectedChips, setSelectedChips] = useState<Set<AuditFilterChipId>>(
    () => new Set()
  );
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [dateRangeFilter, setDateRangeFilter] = useState<DateRangeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showInsights, setShowInsights] = useState(true);

  const engagement = useMemo(() => {
    const files = items.filter((it) => it.category !== 'folder');
    const mostViewed = files
      .map((f) => ({ item: f, views: viewCounts[f.id] ?? 0 }))
      .filter((x) => x.views > 0)
      .sort((a, b) => b.views - a.views)
      .slice(0, 4);

    const neverOpened = files.filter((f) => {
      const status = resolveEffectiveStatus(f.id, fileMeta);
      const isKey =
        status === 'in_review' ||
        Boolean(activeRoom?.featuredFileIds.includes(f.id));
      return isKey && (viewCounts[f.id] ?? 0) === 0;
    });

    const signedOffEmailsByFile = new Map<string, Set<string>>();
    for (const ev of auditEvents) {
      if (ev.type === 'signoff_decision' && ev.targetId && ev.actorEmail) {
        const set = signedOffEmailsByFile.get(ev.targetId) ?? new Set<string>();
        set.add(ev.actorEmail.toLowerCase());
        signedOffEmailsByFile.set(ev.targetId, set);
      }
    }

    const reviewers = members.filter((m) => m.role === 'reviewer');
    const pendingSignoffs =
      reviewers.length === 0
        ? []
        : files
            .filter((f) => resolveEffectiveStatus(f.id, fileMeta) === 'in_review')
            .map((f) => {
              const done = signedOffEmailsByFile.get(f.id) ?? new Set<string>();
              const waiting = reviewers.filter(
                (r) => !done.has(r.email.toLowerCase())
              );
              return { item: f, waiting };
            })
            .filter((x) => x.waiting.length > 0)
            .slice(0, 4);

    return { mostViewed, neverOpened: neverOpened.slice(0, 4), pendingSignoffs };
  }, [items, fileMeta, members, viewCounts, auditEvents, activeRoom]);

  const toggleChip = (chipId: AuditFilterChipId) => {
    setSelectedChips((prev) => {
      const next = new Set(prev);
      if (next.has(chipId)) next.delete(chipId);
      else next.add(chipId);
      return next;
    });
  };

  const clearAllFilters = () => {
    setSelectedChips(new Set());
    setRoleFilter('all');
    setActorFilter('all');
    setDateRangeFilter('all');
    setSearchQuery('');
  };

  const hasActiveFilters =
    selectedChips.size > 0 ||
    roleFilter !== 'all' ||
    actorFilter !== 'all' ||
    dateRangeFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const actorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const ev of auditEvents) {
      const key = getActorFilterKey(ev);
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, ev.actorName || ev.actorEmail);
      }
    }
    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [auditEvents]);

  const { counts, chipCounts } = useMemo(() => {
    let visits = 0;
    let signoffs = 0;
    let uploads = 0;
    const perChip: Record<AuditFilterChipId, number> = {
      approvals: 0,
      file_views: 0,
      room_visits: 0,
      comments: 0,
      uploads: 0,
      access: 0,
    };
    for (const ev of auditEvents) {
      if (ev.type === 'room_visit' || ev.type === 'file_view') visits += 1;
      else if (ev.type === 'signoff_decision' || ev.type === 'status_change') signoffs += 1;
      else if (ev.type === 'file_uploaded' || ev.type === 'file_created') uploads += 1;

      for (const chip of FILTER_CHIPS) {
        if (chip.types.includes(ev.type)) {
          perChip[chip.id] += 1;
        }
      }
    }
    return {
      counts: {
        total: auditEvents.length,
        visits,
        signoffs,
        uploads,
      },
      chipCounts: perChip,
    };
  }, [auditEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    let cutoffMs = 0;
    if (dateRangeFilter === 'today') {
      cutoffMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    } else if (dateRangeFilter === '7d') {
      cutoffMs = now.getTime() - 7 * 86_400_000;
    } else if (dateRangeFilter === '30d') {
      cutoffMs = now.getTime() - 30 * 86_400_000;
    }

    return auditEvents.filter((ev) => {
      if (!matchesSelectedChips(ev.type, selectedChips)) return false;
      if (roleFilter !== 'all' && ev.actorRole !== roleFilter) return false;
      if (actorFilter !== 'all' && getActorFilterKey(ev) !== actorFilter) return false;
      if (cutoffMs > 0) {
        const ts = ev.createdAt?.getTime() ?? 0;
        if (!ts || ts < cutoffMs) return false;
      }
      if (!q) return true;
      return (
        ev.actorName.toLowerCase().includes(q) ||
        ev.actorEmail.toLowerCase().includes(q) ||
        ev.targetName.toLowerCase().includes(q) ||
        ev.detail.toLowerCase().includes(q) ||
        getEventCopy(ev.type).categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [auditEvents, selectedChips, roleFilter, actorFilter, dateRangeFilter, searchQuery]);

  const groupedEvents = useMemo(() => {
    const groups: { label: string; events: AuditEvent[] }[] = [];
    for (const ev of filteredEvents) {
      const label = getDayGroupLabel(ev.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.events.push(ev);
      } else {
        groups.push({ label, events: [ev] });
      }
    }
    return groups;
  }, [filteredEvents]);

  const breakdown = useMemo(() => {
    const total = filteredEvents.length;
    const segments = [
      {
        id: 'views',
        label: 'Visits & views',
        count: filteredEvents.filter((e) => e.type === 'room_visit' || e.type === 'file_view').length,
        barClass: 'bg-[var(--accent)]',
        dotClass: 'bg-[var(--accent)]',
      },
      {
        id: 'signoffs',
        label: 'Signoffs & status',
        count: filteredEvents.filter((e) => e.type === 'signoff_decision' || e.type === 'status_change').length,
        barClass: 'bg-emerald-500',
        dotClass: 'bg-emerald-500',
      },
      {
        id: 'comments',
        label: 'Notes',
        count: filteredEvents.filter((e) => e.type === 'comment_added' || e.type === 'comment_resolved').length,
        barClass: 'bg-amber-500',
        dotClass: 'bg-amber-500',
      },
      {
        id: 'uploads',
        label: 'Uploads & created',
        count: filteredEvents.filter((e) => e.type === 'file_uploaded' || e.type === 'file_created').length,
        barClass: 'bg-slate-500 dark:bg-slate-400',
        dotClass: 'bg-slate-500 dark:bg-slate-400',
      },
      {
        id: 'access',
        label: 'Access',
        count: filteredEvents.filter((e) => e.type === 'member_invited' || e.type === 'member_removed').length,
        barClass: 'bg-rose-500/80',
        dotClass: 'bg-rose-500/80',
      },
    ];
    return { total, segments: segments.filter((s) => s.count > 0) };
  }, [filteredEvents]);

  const collaboratorEngagement = useMemo(() => {
    const map = new Map<
      string,
      {
        email: string;
        name: string;
        role: EffectiveRole;
        views: number;
        comments: number;
        signoffs: number;
        lastSeen: Date | null;
      }
    >();

    for (const m of members) {
      const key = m.email.toLowerCase();
      map.set(key, {
        email: m.email,
        name: m.displayName || m.email,
        role: m.role,
        views: 0,
        comments: 0,
        signoffs: 0,
        lastSeen: lastVisitByEmail[key] ?? null,
      });
    }

    for (const ev of auditEvents) {
      const key = (ev.actorEmail || '').trim().toLowerCase();
      if (!key) continue;
      let row = map.get(key);
      if (!row) {
        row = {
          email: ev.actorEmail,
          name: ev.actorName || ev.actorEmail,
          role: ev.actorRole,
          views: 0,
          comments: 0,
          signoffs: 0,
          lastSeen: null,
        };
        map.set(key, row);
      }
      if (ev.type === 'file_view' || ev.type === 'room_visit') row.views += 1;
      else if (ev.type === 'comment_added') row.comments += 1;
      else if (ev.type === 'signoff_decision') row.signoffs += 1;
      if (ev.createdAt && (!row.lastSeen || ev.createdAt > row.lastSeen)) {
        row.lastSeen = ev.createdAt;
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      const aScore = a.signoffs * 10 + a.comments * 3 + a.views;
      const bScore = b.signoffs * 10 + b.comments * 3 + b.views;
      if (bScore !== aScore) return bScore - aScore;
      return (b.lastSeen?.getTime() ?? 0) - (a.lastSeen?.getTime() ?? 0);
    });
  }, [members, auditEvents, lastVisitByEmail]);

  const handleExportCsv = () => {
    if (!activeRoom || filteredEvents.length === 0) return;
    const headers = [
      'Timestamp',
      'Category',
      'Event Type',
      'Actor Name',
      'Actor Email',
      'Role',
      'Target',
      'Details',
    ];
    const rows = filteredEvents.map((ev) => [
      ev.createdAt ? ev.createdAt.toISOString() : '',
      getEventCopy(ev.type).categoryLabel,
      ev.type,
      ev.actorName,
      ev.actorEmail,
      ev.actorRole,
      ev.targetName,
      ev.detail,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(String(cell))).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = activeRoom.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    link.href = url;
    link.download = `${slug || 'deal-room'}-audit-log.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!activeRoom && items.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center animate-fade-up">
        <Clock className="w-9 h-9 text-[var(--muted)] mx-auto mb-3" />
        <h1 className="font-display text-2xl font-medium text-[var(--foreground)] mb-2">
          Select a deal room to view audit activity
        </h1>
        <p className="text-sm text-[var(--muted)] max-w-md mx-auto mb-6">
          Open a saved deal room to stream real-time client review visits, signoff decisions, and
          file uploads.
        </p>
        <button
          type="button"
          onClick={onGoToRooms}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
        >
          Open Rooms Directory
        </button>
      </div>
    );
  }

  // Fallback read-only Drive activity view when browsing an ad-hoc Drive folder without a saved deal room
  if (!activeRoom) {
    const driveEntries = [
      ...items
        .filter((it) => Boolean(it.modifiedTime))
        .map((it) => ({
          id: `file-${it.id}`,
          timestamp: new Date(it.modifiedTime!).getTime(),
          dateLabel: formatDateTime(it.modifiedTime),
          title: it.name,
          detail: `${CATEGORY_LABELS[it.category]} updated${
            it.owners?.[0]?.displayName ? ` by ${it.owners[0].displayName}` : ''
          }${it.size ? ` · ${formatFileSize(it.size)}` : ''}`,
          item: it,
        })),
      ...comments.map((c) => ({
        id: `comment-${c.id}`,
        timestamp: c.createdAt?.getTime() ?? 0,
        dateLabel: formatDateTime(c.createdAt),
        title: c.fileName,
        detail: `Review note (${c.status}) by ${c.authorName}: ${c.body}`,
        item: undefined as DriveItem | undefined,
      })),
    ]
      .filter((e) => !Number.isNaN(e.timestamp))
      .sort((a, b) => b.timestamp - a.timestamp);

    return (
      <div className="space-y-6 animate-fade-up">
        <div className="pb-4 border-b border-[var(--border)]">
          <p className="text-xs font-medium text-[var(--muted)] mb-1">Ad-hoc Drive folder</p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[var(--foreground)]">
            Recent activity
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1.5">
            Save this folder as a deal room to enable real-time client visit, signoff, and upload
            audit logging.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
          {driveEntries.length === 0 ? (
            <div className="px-6 py-14 text-center text-sm text-[var(--muted)]">
              No recent file modifications in this folder.
            </div>
          ) : (
            driveEntries.slice(0, 50).map((entry) => (
              <div key={entry.id} className="px-5 py-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-md bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center shrink-0 text-[var(--muted)] mt-0.5">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    {entry.item ? (
                      <button
                        type="button"
                        onClick={() => onPreviewItem(entry.item!)}
                        className="text-sm font-medium text-[var(--foreground)] hover:text-[var(--accent)] truncate block text-left max-w-full cursor-pointer"
                      >
                        {entry.title}
                      </button>
                    ) : (
                      <p className="text-sm font-medium text-[var(--foreground)] truncate">
                        {entry.title}
                      </p>
                    )}
                    <p className="text-xs text-[var(--muted)] mt-0.5 line-clamp-2">
                      {entry.detail}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono-tabular text-[var(--muted)] whitespace-nowrap shrink-0">
                  {entry.dateLabel}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="pb-5 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--muted)] mb-1 truncate">
            {activeRoom.clientName} · {activeRoom.title}
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[var(--foreground)]">
            Activity audit log
          </h1>
          <p className="text-xs text-[var(--muted)] mt-1.5 font-mono-tabular">
            {auditLoading
              ? 'Connecting to live stream…'
              : auditFromCache
                ? `Synced from cache · ${counts.total} recorded`
                : `Live · ${counts.total} recorded · Append-only`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isOwner && onOpenDigestModal && (
            <button
              type="button"
              onClick={onOpenDigestModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email digest</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredEvents.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <p className="text-xs text-[var(--muted)]">Total events</p>
          <p className="font-display text-2xl font-medium text-[var(--foreground)] font-mono-tabular mt-0.5">
            {counts.total}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--muted)]">Visits &amp; views</p>
          <p className="font-display text-2xl font-medium text-[var(--accent)] font-mono-tabular mt-0.5">
            {counts.visits}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--muted)]">Signoffs &amp; status</p>
          <p className="font-display text-2xl font-medium text-emerald-700 dark:text-emerald-400 font-mono-tabular mt-0.5">
            {counts.signoffs}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--muted)]">Uploads &amp; created</p>
          <p className="font-display text-2xl font-medium text-[var(--foreground)] font-mono-tabular mt-0.5">
            {counts.uploads}
          </p>
        </div>
      </div>

      {/* Event-type proportional breakdown strip */}
      {breakdown.total > 0 && (
        <div className="space-y-2">
          <div
            className="h-2 w-full rounded-full overflow-hidden flex bg-[var(--surface-subtle)] border border-[var(--border)]/60"
            role="img"
            aria-label={`Event breakdown across ${breakdown.total} events`}
          >
            {breakdown.segments.map((seg) => (
              <motion.div
                key={seg.id}
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(2, (seg.count / breakdown.total) * 100)}%` }}
                transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                className={`${seg.barClass} h-full`}
                title={`${seg.label}: ${seg.count} (${Math.round((seg.count / breakdown.total) * 100)}%)`}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--muted)]">
            {breakdown.segments.map((seg) => (
              <span key={seg.id} className="inline-flex items-center gap-1.5 font-mono-tabular">
                <span className={`w-2 h-2 rounded-full ${seg.dotClass}`} />
                <span className="text-[var(--foreground-secondary)]">{seg.label}</span>
                <span>{seg.count}</span>
                <span className="opacity-70">
                  ({Math.round((seg.count / breakdown.total) * 100)}%)
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible Client Engagement Insights */}
      {(members.length > 0 ||
        engagement.mostViewed.length > 0 ||
        engagement.neverOpened.length > 0 ||
        engagement.pendingSignoffs.length > 0) && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowInsights((prev) => !prev)}
            className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-subtle)]/50 transition-colors cursor-pointer"
          >
            <span className="text-xs font-semibold text-[var(--foreground)]">
              Engagement &amp; follow-up insights
            </span>
            <span className="text-[11px] text-[var(--muted)]">
              {showInsights ? 'Hide' : 'Show'}
            </span>
          </button>

          <AnimatePresence initial={false}>
            {showInsights && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden border-t border-[var(--border)] divide-y divide-[var(--border)]"
              >
              {/* Reviewer & collaborator engagement summary table */}
              {collaboratorEngagement.length > 0 && (
                <div className="px-5 py-3.5 overflow-x-auto">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)] mb-2">
                    Reviewer engagement summary
                  </h3>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="text-[11px] text-[var(--muted)] border-b border-[var(--border)]">
                        <th className="py-1.5 pr-3 font-medium">Collaborator</th>
                        <th className="py-1.5 px-2 font-medium hidden sm:table-cell">Role</th>
                        <th className="py-1.5 px-2 font-medium text-right">Views</th>
                        <th className="py-1.5 px-2 font-medium text-right">Notes</th>
                        <th className="py-1.5 px-2 font-medium text-right">Signoffs</th>
                        <th className="py-1.5 pl-2 font-medium text-right">Last seen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]/60">
                      {collaboratorEngagement.slice(0, 8).map((row) => (
                        <tr key={row.email}>
                          <td className="py-2 pr-3 max-w-[220px]">
                            <p className="truncate font-medium text-[var(--foreground)]">
                              {row.name}
                            </p>
                            {row.name !== row.email && (
                              <p className="truncate text-[11px] text-[var(--muted)]">
                                {row.email}
                              </p>
                            )}
                          </td>
                          <td className="py-2 px-2 text-[var(--muted)] hidden sm:table-cell">
                            {ROLE_LABELS[row.role]}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-[var(--foreground-secondary)]">
                            {row.views}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-[var(--foreground-secondary)]">
                            {row.comments}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular">
                            <span
                              className={
                                row.signoffs > 0
                                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                  : 'text-[var(--muted)]'
                              }
                            >
                              {row.signoffs}
                            </span>
                          </td>
                          <td className="py-2 pl-2 text-right font-mono-tabular text-[var(--muted)] whitespace-nowrap">
                            {row.lastSeen ? formatRelativeTime(row.lastSeen) : 'Never'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-2 gap-5">

              {/* Most viewed & Never opened */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Most viewed &amp; unopened
                </h3>
                {engagement.mostViewed.length === 0 &&
                engagement.neverOpened.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">
                    Preview counts appear as clients open files.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {engagement.mostViewed.map(({ item, views }) => (
                      <li
                        key={`mv-${item.id}`}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onPreviewItem(item)}
                          className="truncate text-[var(--foreground-secondary)] hover:text-[var(--accent)] text-left cursor-pointer"
                        >
                          {item.name}
                        </button>
                        <span className="font-mono-tabular text-[var(--muted)] whitespace-nowrap shrink-0">
                          {views} {views === 1 ? 'view' : 'views'}
                        </span>
                      </li>
                    ))}
                    {engagement.neverOpened.map((item) => (
                      <li
                        key={`no-${item.id}`}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onPreviewItem(item)}
                          className="truncate text-[var(--foreground-secondary)] hover:text-[var(--accent)] text-left cursor-pointer"
                        >
                          {item.name}
                        </button>
                        <span className="text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                          Not opened
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Pending signoff reminders */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Pending signoffs
                </h3>
                {engagement.pendingSignoffs.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">
                    No overdue reviewer signoffs on in-review items.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {engagement.pendingSignoffs.map(({ item, waiting }) => (
                      <li key={`ps-${item.id}`} className="text-xs">
                        <button
                          type="button"
                          onClick={() => onPreviewItem(item)}
                          className="font-medium text-[var(--foreground)] hover:text-[var(--accent)] truncate block text-left max-w-full cursor-pointer"
                        >
                          {item.name}
                        </button>
                        <p className="text-[11px] text-[var(--muted)] truncate">
                          Waiting on {waiting.map((w) => w.displayName || w.email).join(', ')}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {/* Controls: Instant Event-Type Filter Chips + Role Filter + Search */}
      <div className="space-y-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter audit events by type"
        >
          <button
            type="button"
            aria-pressed={selectedChips.size === 0}
            onClick={() => setSelectedChips(new Set())}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedChips.size === 0
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]'
            }`}
          >
            <span>All</span>
            <span
              className={`font-mono-tabular text-[11px] ${
                selectedChips.size === 0 ? 'text-white/85' : 'text-[var(--muted)]'
              }`}
            >
              {counts.total}
            </span>
          </button>

          {FILTER_CHIPS.map(({ id, label, Icon }) => {
            const active = selectedChips.has(id);
            const count = chipCounts[id];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleChip(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
                <span
                  className={`font-mono-tabular text-[11px] ${
                    active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter actor, file, detail…"
                aria-label="Search audit events"
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
              aria-label="Filter by role"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
            >
              <option value="all">All roles</option>
              <option value="reviewer">Reviewers</option>
              <option value="viewer">Viewers</option>
              <option value="owner">Owner</option>
            </select>

            {actorOptions.length > 0 && (
              <select
                value={actorFilter}
                onChange={(e) => setActorFilter(e.target.value)}
                aria-label="Filter by collaborator"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] focus:outline-none focus:border-[var(--accent)] max-w-[180px] cursor-pointer"
              >
                <option value="all">All collaborators</option>
                {actorOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            <select
              value={dateRangeFilter}
              onChange={(e) => setDateRangeFilter(e.target.value as DateRangeFilter)}
              aria-label="Filter by date range"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
            >
              <option value="all">All time</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center gap-2 text-xs text-[var(--muted)] whitespace-nowrap shrink-0">
              <span className="font-mono-tabular">
                Showing {filteredEvents.length} of {counts.total}
              </span>
              <button
                type="button"
                onClick={clearAllFilters}
                className="font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Error State */}
      {auditError && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Unable to stream audit log</p>
            <p className="text-xs opacity-90 mt-0.5">
              Make sure your account has a verified email and current collaborator access to this
              room.
            </p>
          </div>
        </div>
      )}

      {/* Timeline Content */}
      {auditLoading ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-md skeleton-shimmer shrink-0" />
                <div className="space-y-2 flex-1 max-w-md">
                  <div className="h-3.5 rounded skeleton-shimmer w-3/4" />
                  <div className="h-3 rounded skeleton-shimmer w-1/2" />
                </div>
              </div>
              <div className="h-3 w-16 rounded skeleton-shimmer shrink-0" />
            </div>
          ))}
        </div>
      ) : groupedEvents.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center">
          <Clock className="w-7 h-7 text-[var(--muted)] mx-auto mb-2.5" />
          <p className="text-sm font-medium text-[var(--foreground)]">
            {auditEvents.length === 0
              ? 'No audit events recorded yet'
              : 'No events match your current filters'}
          </p>
          <p className="text-xs text-[var(--muted)] mt-1 max-w-sm mx-auto">
            {auditEvents.length === 0
              ? 'Client room visits, deliverable previews, signoff decisions, status updates, and file uploads appear here live as they happen.'
              : 'Try toggling off a filter chip or clearing your search query.'}
          </p>
          {auditEvents.length > 0 && hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-4 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Reset all filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedEvents.map((group) => (
            <section key={group.label} className="space-y-2">
              <h2 className="text-xs font-medium text-[var(--muted)] uppercase tracking-wider px-1">
                {group.label}
              </h2>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
                {group.events.map((ev) => {
                  const copy = getEventCopy(ev.type);
                  const isFileTarget =
                    Boolean(ev.targetId) &&
                    ev.type !== 'room_visit' &&
                    ev.type !== 'member_invited' &&
                    ev.type !== 'member_removed';

                  return (
                    <div
                      key={ev.id}
                      role={isFileTarget ? 'button' : undefined}
                      tabIndex={isFileTarget ? 0 : undefined}
                      onClick={
                        isFileTarget
                          ? () => onOpenFileById(ev.targetId, ev.targetName)
                          : undefined
                      }
                      onKeyDown={
                        isFileTarget
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onOpenFileById(ev.targetId, ev.targetName);
                              }
                            }
                          : undefined
                      }
                      className={`group px-5 py-4 flex items-start justify-between gap-4 transition-colors ${
                        isFileTarget
                          ? 'hover:bg-[var(--surface-subtle)]/70 focus-visible:outline-none focus-visible:bg-[var(--surface-subtle)] cursor-pointer'
                          : 'hover:bg-[var(--surface-subtle)]/40'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-md bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center shrink-0 mt-0.5">
                          <EventIcon type={ev.type} />
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm text-[var(--foreground-secondary)] leading-snug">
                            <span className="font-medium text-[var(--foreground)]">
                              {ev.actorName}
                            </span>{' '}
                            <span className="text-[var(--muted)]">{copy.verb}</span>{' '}
                            {ev.targetName &&
                              (isFileTarget ? (
                                <span className="font-medium text-[var(--foreground)] group-hover:text-[var(--accent)] transition-colors">
                                  {ev.targetName}
                                </span>
                              ) : (
                                <span className="font-medium text-[var(--foreground)]">
                                  {ev.targetName}
                                </span>
                              ))}
                          </p>

                          <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed break-words">
                            <span className={copy.toneClass}>{copy.categoryLabel}</span>
                            {' · '}
                            <span>{ROLE_LABELS[ev.actorRole]}</span>
                            {ev.actorEmail && ev.actorEmail !== ev.actorName && (
                              <>
                                {' · '}
                                <span>{ev.actorEmail}</span>
                              </>
                            )}
                            {ev.detail && (
                              <>
                                {' · '}
                                <span className="text-[var(--foreground-secondary)]">
                                  {ev.detail}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div
                          className="text-right whitespace-nowrap shrink-0 font-mono-tabular"
                          title={formatDateTime(ev.createdAt)}
                        >
                          <p className="text-xs text-[var(--foreground-secondary)]">
                            {formatRelativeTime(ev.createdAt)}
                          </p>
                          <p className="text-[11px] text-[var(--muted)] mt-0.5">
                            {formatClockTime(ev.createdAt)}
                          </p>
                        </div>
                        {isFileTarget && (
                          <ChevronRight className="w-4 h-4 text-[var(--muted)] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity shrink-0" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          {auditEvents.length >= auditLimit && auditLimit < 300 && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={onLoadMore}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              >
                Load older events
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
