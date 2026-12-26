import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  GanttChart,
} from 'lucide-react';
import {
  MILESTONE_STATUS_META,
  PHASE_META,
  resolveEffectivePhase,
  resolveEffectiveStatus,
  STATUS_META,
} from '../lib/classify';
import type {
  DeliverableStatus,
  DriveItem,
  FileMeta,
  Milestone,
  PhaseRule,
} from '../types';

type TimelineSubView = 'calendar' | 'schedule';

interface TimelineEntry {
  id: string;
  kind: 'milestone' | 'deliverable';
  title: string;
  dueDate: string; // YYYY-MM-DD
  daysDiff: number;
  overdue: boolean;
  completed: boolean;
  statusLabel: string;
  statusToneClass: string;
  dotClass: string;
  phaseLabel?: string;
  linkedCount?: number;
  item?: DriveItem;
  milestone?: Milestone;
}

interface TimelineViewProps {
  items: DriveItem[];
  fileMeta: Record<string, FileMeta>;
  phaseRules: PhaseRule[];
  milestones: Milestone[];
  isOwner: boolean;
  presentationMode?: boolean;
  onPreviewFile: (item: DriveItem) => void;
  onOpenLinkedFile: (fileId: string) => void;
  onCompleteMilestone?: (milestone: Milestone) => Promise<void>;
  onUpdateDueDate?: (item: DriveItem, dueDate: string) => Promise<void>;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function getDaysDiff(isoDate: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return 9999;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function formatDayBadge(daysDiff: number, completed: boolean): string {
  if (completed) return 'Completed';
  if (daysDiff < 0) return `Overdue ${Math.abs(daysDiff)}d`;
  if (daysDiff === 0) return 'Today';
  if (daysDiff === 1) return 'Tomorrow';
  return `In ${daysDiff}d`;
}

function statusDotClass(status: DeliverableStatus): string {
  if (status === 'approved') return 'bg-emerald-500';
  if (status === 'changes_requested') return 'bg-red-500';
  if (status === 'in_review') return 'bg-amber-500';
  return 'bg-slate-400 dark:bg-slate-500';
}

export function TimelineView({
  items,
  fileMeta,
  phaseRules,
  milestones,
  isOwner,
  presentationMode,
  onPreviewFile,
  onOpenLinkedFile,
  onCompleteMilestone,
  onUpdateDueDate,
}: TimelineViewProps) {
  const [subView, setSubView] = useState<TimelineSubView>('schedule');
  const [kindFilter, setKindFilter] = useState<'all' | 'milestone' | 'deliverable'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const todayIso = useMemo(() => getTodayIso(), []);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());

  const files = useMemo(() => items.filter((i) => i.category !== 'folder'), [items]);

  const { entries, unscheduledFiles } = useMemo(() => {
    const list: TimelineEntry[] = [];
    const unscheduled: DriveItem[] = [];

    for (const ms of milestones) {
      if (!ms.dueDate) continue;
      const daysDiff = getDaysDiff(ms.dueDate);
      const completed = ms.status === 'completed';
      const overdue = !completed && daysDiff < 0;
      list.push({
        id: `ms-${ms.id}`,
        kind: 'milestone',
        title: ms.title,
        dueDate: ms.dueDate.slice(0, 10),
        daysDiff,
        overdue,
        completed,
        statusLabel: MILESTONE_STATUS_META[ms.status].label,
        statusToneClass: overdue
          ? 'text-red-700 dark:text-red-400'
          : MILESTONE_STATUS_META[ms.status].textClass,
        dotClass: completed
          ? 'bg-emerald-500'
          : overdue
            ? 'bg-red-500'
            : 'bg-[var(--accent)]',
        linkedCount: ms.linkedFileIds.length,
        milestone: ms,
      });
    }

    for (const file of files) {
      const dd = fileMeta[file.id]?.dueDate;
      if (!dd) {
        unscheduled.push(file);
        continue;
      }
      const st = resolveEffectiveStatus(file.id, fileMeta);
      const ph = resolveEffectivePhase(file, fileMeta, phaseRules);
      const daysDiff = getDaysDiff(dd);
      const completed = st === 'approved';
      const overdue = !completed && daysDiff < 0;
      list.push({
        id: `file-${file.id}`,
        kind: 'deliverable',
        title: file.name,
        dueDate: dd.slice(0, 10),
        daysDiff,
        overdue,
        completed,
        statusLabel: STATUS_META[st].label,
        statusToneClass: overdue ? 'text-red-700 dark:text-red-400' : STATUS_META[st].textClass,
        dotClass: overdue ? 'bg-red-500' : statusDotClass(st),
        phaseLabel: PHASE_META[ph].label.split(' ')[0],
        item: file,
      });
    }

    list.sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.kind !== b.kind) return a.kind === 'milestone' ? -1 : 1;
      return a.title.localeCompare(b.title);
    });

    return { entries: list, unscheduledFiles: unscheduled };
  }, [milestones, files, fileMeta, phaseRules]);

  const filteredEntries = useMemo(
    () =>
      kindFilter === 'all' ? entries : entries.filter((e) => e.kind === kindFilter),
    [entries, kindFilter]
  );

  const byDate = useMemo(() => {
    const map = new Map<string, TimelineEntry[]>();
    for (const e of filteredEntries) {
      const list = map.get(e.dueDate);
      if (list) list.push(e);
      else map.set(e.dueDate, [e]);
    }
    return map;
  }, [filteredEntries]);

  const scheduleGroups = useMemo(() => {
    const overdue: TimelineEntry[] = [];
    const today: TimelineEntry[] = [];
    const week: TimelineEntry[] = [];
    const later: TimelineEntry[] = [];
    const completed: TimelineEntry[] = [];

    for (const e of filteredEntries) {
      if (e.completed) completed.push(e);
      else if (e.daysDiff < 0) overdue.push(e);
      else if (e.daysDiff === 0) today.push(e);
      else if (e.daysDiff <= 7) week.push(e);
      else later.push(e);
    }

    return [
      { id: 'overdue', label: 'Overdue', toneClass: 'text-red-700 dark:text-red-400', items: overdue },
      { id: 'today', label: 'Due today', toneClass: 'text-amber-700 dark:text-amber-400', items: today },
      { id: 'week', label: 'Next 7 days', toneClass: 'text-[var(--accent)]', items: week },
      { id: 'later', label: 'Upcoming', toneClass: 'text-[var(--foreground-secondary)]', items: later },
      { id: 'done', label: 'Completed & approved', toneClass: 'text-emerald-700 dark:text-emerald-400', items: completed },
    ].filter((g) => g.items.length > 0);
  }, [filteredEntries]);

  const calendarDays = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: { iso: string; day: number; inMonth: boolean }[] = [];

    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const dt = new Date(viewYear, viewMonth - 1, d);
      cells.push({
        iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        day: d,
        inMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        day: d,
        inMonth: true,
      });
    }
    while (cells.length % 7 !== 0) {
      const nextDay = cells.length - (firstDayOfWeek + daysInMonth) + 1;
      const dt = new Date(viewYear, viewMonth + 1, nextDay);
      cells.push({
        iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`,
        day: nextDay,
        inMonth: false,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleEntryClick = (entry: TimelineEntry) => {
    if (entry.item) {
      onPreviewFile(entry.item);
    } else if (entry.milestone && entry.milestone.linkedFileIds.length > 0) {
      onOpenLinkedFile(entry.milestone.linkedFileIds[0]);
    }
  };

  const handleComplete = async (ms: Milestone) => {
    if (!onCompleteMilestone || busyId) return;
    setBusyId(`ms-${ms.id}`);
    try {
      await onCompleteMilestone(ms);
    } finally {
      setBusyId(null);
    }
  };

  const overdueTotal = entries.filter((e) => e.overdue).length;
  const upcomingWeekTotal = entries.filter(
    (e) => !e.completed && e.daysDiff >= 0 && e.daysDiff <= 7
  ).length;

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="font-mono-tabular text-[var(--foreground)] font-medium">
            {entries.length} scheduled
          </span>
          {overdueTotal > 0 && (
            <span className="font-mono-tabular text-red-700 dark:text-red-400 font-medium">
              {overdueTotal} overdue
            </span>
          )}
          {upcomingWeekTotal > 0 && (
            <span className="font-mono-tabular text-amber-700 dark:text-amber-400">
              {upcomingWeekTotal} due within 7d
            </span>
          )}
          <span className="font-mono-tabular text-[var(--muted)]">
            {unscheduledFiles.length} unscheduled
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1" role="group" aria-label="Filter schedule items">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'milestone', label: 'Milestones' },
                { id: 'deliverable', label: 'Deliverables' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={kindFilter === opt.id}
                onClick={() => setKindFilter(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                  kindFilter === opt.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]">
            {(
              [
                { id: 'schedule', label: 'Schedule', icon: GanttChart },
                { id: 'calendar', label: 'Calendar', icon: CalendarDays },
              ] as const
            ).map((tab) => {
              const active = subView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubView(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer transition-colors ${
                    active
                      ? 'text-[var(--foreground)]'
                      : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="timeline-subview-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-md bg-[var(--surface)] shadow-sm pointer-events-none"
                    />
                  )}
                  <tab.icon className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {subView === 'calendar' ? (
        /* Month Calendar View */
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setViewYear(now.getFullYear());
                  setViewMonth(now.getMonth());
                }}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer mr-1"
              >
                Today
              </button>
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="Previous month"
                className="p-1.5 rounded-md border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label="Next month"
                className="p-1.5 rounded-md border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-[var(--border)] bg-[var(--surface-subtle)]/60">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="px-2 py-2 text-[11px] font-medium text-[var(--muted)] text-center"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-[var(--border)]/70">
            {calendarDays.map((cell) => {
              const dayEntries = byDate.get(cell.iso) ?? [];
              const isToday = cell.iso === todayIso;
              return (
                <div
                  key={cell.iso}
                  className={`min-h-[104px] p-1.5 flex flex-col gap-1 transition-colors ${
                    cell.inMonth
                      ? isToday
                        ? 'bg-[var(--accent-soft)]/45'
                        : 'bg-[var(--surface)]'
                      : 'bg-[var(--surface-subtle)]/40 opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between px-1">
                    <span
                      className={`text-[11px] font-mono-tabular ${
                        isToday
                          ? 'w-5 h-5 rounded-full bg-[var(--accent)] text-white inline-flex items-center justify-center font-semibold'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayEntries.length > 3 && (
                      <span className="text-[10px] font-mono-tabular text-[var(--muted)]">
                        +{dayEntries.length - 3}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 flex-1">
                    {dayEntries.slice(0, 3).map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => handleEntryClick(e)}
                        title={`${e.kind === 'milestone' ? 'Milestone' : 'Deliverable'}: ${e.title} (${e.statusLabel})`}
                        className={`w-full px-1.5 py-1 rounded text-left text-[10.5px] leading-tight flex items-center gap-1.5 transition-colors cursor-pointer truncate border ${
                          e.overdue
                            ? 'border-red-500/35 bg-red-500/10 text-red-800 dark:text-red-300'
                            : e.kind === 'milestone'
                              ? 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                              : e.completed
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                                : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${e.dotClass}`} />
                        <span className="truncate">{e.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Schedule Runway View */
        <div className="space-y-5">
          {scheduleGroups.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-[var(--muted)] mx-auto" />
              <h3 className="font-display text-lg font-medium text-[var(--foreground)]">
                No scheduled due dates yet
              </h3>
              <p className="text-xs text-[var(--muted)] max-w-sm mx-auto">
                Add due dates to milestones or deliverables below to map your client review runway.
              </p>
            </div>
          ) : (
            scheduleGroups.map((group) => (
              <section
                key={group.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
              >
                <header className="px-4 py-2.5 bg-[var(--surface-subtle)]/65 border-b border-[var(--border)] flex items-center justify-between">
                  <h3 className={`text-xs font-semibold uppercase tracking-wider ${group.toneClass}`}>
                    {group.label}
                  </h3>
                  <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                    {group.items.length}
                  </span>
                </header>
                <div className="divide-y divide-[var(--border)]">
                  {group.items.map((entry) => {
                    const isBusy = busyId === entry.id;
                    const urgencyPct = entry.completed
                      ? 100
                      : entry.overdue
                        ? 100
                        : Math.max(10, Math.min(95, Math.round(100 - entry.daysDiff * 5)));
                    return (
                      <div
                        key={entry.id}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--surface-subtle)]/50 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handleEntryClick(entry)}
                          className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          {entry.kind === 'milestone' ? (
                            entry.completed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                              <Clock
                                className={`w-4 h-4 shrink-0 mt-0.5 ${
                                  entry.overdue
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-[var(--accent)]'
                                }`}
                              />
                            )
                          ) : (
                            <FileText className="w-4 h-4 text-[var(--muted)] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                              <span
                                className={`font-medium group-hover:text-[var(--accent)] transition-colors truncate ${
                                  entry.completed
                                    ? 'text-[var(--muted)] line-through'
                                    : 'text-[var(--foreground)]'
                                }`}
                              >
                                {entry.title}
                              </span>
                              <span className="text-[11px] text-[var(--muted)]">
                                {entry.kind === 'milestone' ? 'Milestone' : entry.phaseLabel}
                              </span>
                              <span className={`text-[11px] font-medium ${entry.statusToneClass}`}>
                                · {entry.statusLabel}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2 max-w-xs">
                              <div className="h-1 flex-1 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${urgencyPct}%` }}
                                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                  className={`h-full rounded-full ${entry.dotClass}`}
                                />
                              </div>
                              <span className="text-[10.5px] font-mono-tabular text-[var(--muted)] shrink-0">
                                {entry.dueDate}
                              </span>
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-2.5 shrink-0 pl-7 sm:pl-0">
                          {entry.kind === 'milestone' &&
                            entry.milestone &&
                            !entry.completed &&
                            isOwner &&
                            !presentationMode &&
                            onCompleteMilestone && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleComplete(entry.milestone!)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-[var(--border)] bg-[var(--background)] text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-50 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                {isBusy ? 'Saving…' : 'Done'}
                              </button>
                            )}
                          <span
                            className={`text-xs font-mono-tabular whitespace-nowrap ${
                              entry.overdue
                                ? 'text-red-700 dark:text-red-400 font-medium'
                                : entry.completed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[var(--muted)]'
                            }`}
                          >
                            {formatDayBadge(entry.daysDiff, entry.completed)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}

          {/* Unscheduled deliverables quick-assign strip */}
          {unscheduledFiles.length > 0 && kindFilter !== 'milestone' && !presentationMode && (
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
              <header className="px-4 py-2.5 bg-[var(--surface-subtle)]/50 border-b border-[var(--border)] flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                  Unscheduled deliverables
                </h3>
                <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                  {unscheduledFiles.length}
                </span>
              </header>
              <div className="divide-y divide-[var(--border)] max-h-[260px] overflow-y-auto">
                {unscheduledFiles.slice(0, 12).map((file) => (
                  <div
                    key={file.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-[var(--surface-subtle)]/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onPreviewFile(file)}
                      className="flex items-center gap-2 min-w-0 text-left text-[var(--foreground-secondary)] hover:text-[var(--accent)] cursor-pointer truncate max-w-md"
                    >
                      <FileText className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                      <span className="truncate font-medium">{file.name}</span>
                    </button>
                    {isOwner && onUpdateDueDate && (
                      <input
                        type="date"
                        aria-label={`Assign due date for ${file.name}`}
                        onChange={(e) => {
                          if (e.target.value) void onUpdateDueDate(file, e.target.value);
                        }}
                        className="px-2 py-1 text-[11px] rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] cursor-pointer"
                      />
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
