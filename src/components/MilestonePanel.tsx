import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, Reorder, useDragControls } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  FileText,
  FolderSearch,
  GripVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  MILESTONE_STATUS_META,
  resolveEffectiveStatus,
  SIGNOFF_META,
  STATUS_META,
} from '../lib/classify';
import {
  LIMITS,
  type ApprovalMode,
  type DeliverableSignoff,
  type DriveItem,
  type FileMeta,
  type Milestone,
  type MilestoneStatus,
  type RoomMember,
} from '../types';

interface MilestonePanelProps {
  milestones: Milestone[];
  items: DriveItem[];
  allRoomFiles?: DriveItem[];
  roomFilesLoading?: boolean;
  fileMeta: Record<string, FileMeta>;
  reviewerEmails?: string[];
  members?: RoomMember[];
  approvalMode?: ApprovalMode;
  signoffsByFileId?: Record<string, DeliverableSignoff[]>;
  isOwner: boolean;
  presentationMode?: boolean;
  onLoadRoomFiles?: () => Promise<void>;
  onAddMilestone: (input: {
    title: string;
    dueDate: string;
    status: MilestoneStatus;
    linkedFileIds: string[];
  }) => Promise<void>;
  onUpdateMilestone: (
    milestone: Milestone,
    input: {
      title: string;
      dueDate: string;
      status: MilestoneStatus;
      linkedFileIds: string[];
    }
  ) => Promise<void>;
  onReorderMilestones?: (ordered: Milestone[]) => Promise<void>;
  onDeleteMilestone: (milestone: Milestone) => void;
  onOpenLinkedFile: (fileId: string) => void;
  onCopyMilestoneReminder?: (milestone: Milestone, pendingEmails: string[]) => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function MilestonePanel({
  milestones,
  items,
  allRoomFiles = [],
  roomFilesLoading = false,
  fileMeta,
  reviewerEmails = [],
  members = [],
  approvalMode = 'single_status',
  signoffsByFileId = {},
  isOwner,
  presentationMode,
  onLoadRoomFiles,
  onAddMilestone,
  onUpdateMilestone,
  onReorderMilestones,
  onDeleteMilestone,
  onOpenLinkedFile,
  onCopyMilestoneReminder,
}: MilestonePanelProps) {
  const [expanded, setExpanded] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('folioroom_milestones_expanded');
      return saved === 'false' ? false : true;
    } catch {
      return true;
    }
  });
  const toggleExpanded = () => {
    setExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('folioroom_milestones_expanded', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [editing, setEditing] = useState<Milestone | null>(null);
  const [creating, setCreating] = useState(false);
  const [expandedQuorumIds, setExpandedQuorumIds] = useState<Set<string>>(new Set());

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<MilestoneStatus>('pending');
  const [linkedIds, setLinkedIds] = useState<string[]>([]);
  const [fileFilter, setFileFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [orderedMilestones, setOrderedMilestones] = useState<Milestone[]>(milestones);

  useEffect(() => {
    setOrderedMilestones(milestones);
  }, [milestones]);

  const normalizedReviewers = useMemo(
    () =>
      Array.from(
        new Set(reviewerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
      ),
    [reviewerEmails]
  );

  const nameForEmail = (email: string) =>
    members.find((m) => m.email.toLowerCase() === email)?.displayName || email;

  const toggleQuorumDetails = (milestoneId: string) => {
    setExpandedQuorumIds((prev) => {
      const next = new Set(prev);
      if (next.has(milestoneId)) next.delete(milestoneId);
      else next.add(milestoneId);
      return next;
    });
  };

  // Merge current folder files + lazily fetched cross-subfolder files without duplicates
  const { fileOptions, fileMap } = useMemo(() => {
    const map = new Map<string, DriveItem>();
    for (const f of items) {
      if (f.category !== 'folder') map.set(f.id, f);
    }
    for (const f of allRoomFiles) {
      if (f.category !== 'folder' && !map.has(f.id)) map.set(f.id, f);
    }
    return {
      fileOptions: Array.from(map.values()).sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true })
      ),
      fileMap: map,
    };
  }, [items, allRoomFiles]);

  const filteredFileOptions = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return fileOptions;
    return fileOptions.filter((f) => f.name.toLowerCase().includes(q));
  }, [fileOptions, fileFilter]);

  const todayIso = getTodayIso();
  const completedCount = milestones.filter((m) => m.status === 'completed').length;
  const overdueCount = milestones.filter(
    (m) => m.dueDate && m.status !== 'completed' && m.dueDate < todayIso
  ).length;

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDueDate('');
    setStatus('pending');
    setLinkedIds([]);
    setFileFilter('');
    setCreating(true);
    setExpanded(true);
    if (onLoadRoomFiles && allRoomFiles.length === 0) {
      void onLoadRoomFiles();
    }
  };

  const openEdit = (m: Milestone) => {
    setCreating(false);
    setEditing(m);
    setTitle(m.title);
    setDueDate(m.dueDate);
    setStatus(m.status);
    setLinkedIds(m.linkedFileIds);
    setFileFilter('');
    setExpanded(true);
    if (onLoadRoomFiles && allRoomFiles.length === 0) {
      void onLoadRoomFiles();
    }
  };

  const closeEditor = () => {
    setCreating(false);
    setEditing(null);
    setFileFilter('');
  };

  const toggleLinked = (fileId: string) => {
    setLinkedIds((prev) => {
      if (prev.includes(fileId)) return prev.filter((id) => id !== fileId);
      if (prev.length >= LIMITS.MAX_MILESTONE_LINKS) return prev;
      return [...prev, fileId];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        dueDate: dueDate.trim(),
        status,
        linkedFileIds: linkedIds,
      };
      if (editing) {
        await onUpdateMilestone(editing, payload);
      } else {
        await onAddMilestone(payload);
      }
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const cycleStatus = async (m: Milestone) => {
    if (!isOwner) return;
    const next: MilestoneStatus =
      m.status === 'pending'
        ? 'in_review'
        : m.status === 'in_review'
          ? 'completed'
          : 'pending';
    await onUpdateMilestone(m, {
      title: m.title,
      dueDate: m.dueDate,
      status: next,
      linkedFileIds: m.linkedFileIds,
    });
  };

  const markComplete = async (m: Milestone) => {
    if (!isOwner) return;
    await onUpdateMilestone(m, {
      title: m.title,
      dueDate: m.dueDate,
      status: 'completed',
      linkedFileIds: m.linkedFileIds,
    });
  };

  const handleMove = async (idx: number, dir: -1 | 1) => {
    if (!onReorderMilestones || reordering) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= orderedMilestones.length) return;
    const next = [...orderedMilestones];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setOrderedMilestones(next);
    setReordering(true);
    try {
      await onReorderMilestones(next);
    } finally {
      setReordering(false);
    }
  };

  const commitDragReorder = async () => {
    if (!onReorderMilestones || reordering) return;
    const prevIds = milestones.map((m) => m.id).join('|');
    const nextIds = orderedMilestones.map((m) => m.id).join('|');
    if (prevIds === nextIds) return;
    setReordering(true);
    try {
      await onReorderMilestones(orderedMilestones);
    } catch {
      setOrderedMilestones(milestones);
    } finally {
      setReordering(false);
    }
  };

  const canDragReorder = Boolean(isOwner && !presentationMode && onReorderMilestones && orderedMilestones.length > 1);

  if (milestones.length === 0 && !isOwner) return null;
  if (milestones.length === 0 && presentationMode) return null;

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
      <div className="px-5 py-3.5 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={toggleExpanded}
          className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left cursor-pointer"
          aria-expanded={expanded}
        >
          <motion.span
            animate={{ rotate: expanded ? 0 : -90 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="inline-flex text-[var(--muted)]"
          >
            <ChevronDown className="w-4 h-4" />
          </motion.span>
          <span className="text-sm font-semibold text-[var(--foreground)]">
            Milestones
          </span>
          <span className="text-xs font-mono-tabular text-[var(--muted)]">
            {completedCount}/{milestones.length} complete
          </span>
          {overdueCount > 0 && (
            <span className="text-xs font-medium text-red-700 dark:text-red-400">
              · {overdueCount} overdue
            </span>
          )}
          {normalizedReviewers.length > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-mono-tabular text-[var(--muted)]">
              <span aria-hidden="true">·</span>
              <Users className="w-3 h-3" />
              {normalizedReviewers.length} {normalizedReviewers.length === 1 ? 'reviewer' : 'reviewers'}
            </span>
          )}
        </button>

        {isOwner && !presentationMode && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add milestone
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-t border-[var(--border)]"
          >
          {(creating || editing) && (
            <form
              onSubmit={handleSave}
              className="p-5 bg-[var(--surface-subtle)]/50 border-b border-[var(--border)] space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--foreground)]">
                  {editing ? 'Edit milestone' : 'New milestone'}
                </span>
                <button
                  type="button"
                  onClick={closeEditor}
                  className="p-1 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <input
                  type="text"
                  required
                  maxLength={LIMITS.MILESTONE_TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Executive kickoff deck sign-off"
                  className="sm:col-span-6 px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="sm:col-span-3 px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as MilestoneStatus)}
                  className="sm:col-span-3 px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="pending">Upcoming</option>
                  <option value="in_review">In review</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[var(--muted)]">
                    Link deliverables across room ({linkedIds.length}/
                    {LIMITS.MAX_MILESTONE_LINKS})
                  </span>
                  {onLoadRoomFiles && (
                    <button
                      type="button"
                      disabled={roomFilesLoading}
                      onClick={() => void onLoadRoomFiles()}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      <FolderSearch className="w-3 h-3" />
                      {roomFilesLoading ? 'Scanning subfolders…' : 'Refresh all subfolders'}
                    </button>
                  )}
                </div>

                {fileOptions.length > 6 && (
                  <div className="relative max-w-xs">
                    <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={fileFilter}
                      onChange={(e) => setFileFilter(e.target.value)}
                      placeholder="Filter deliverables…"
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                    />
                  </div>
                )}

                {filteredFileOptions.length === 0 ? (
                  <p className="text-[11px] text-[var(--muted)]">
                    {roomFilesLoading
                      ? 'Loading deliverables from subfolders…'
                      : 'No matching deliverables found in this room.'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {filteredFileOptions.map((file) => {
                      const active = linkedIds.includes(file.id);
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => toggleLinked(file.id)}
                          className={`px-2.5 py-1 text-xs rounded-md border transition-colors truncate max-w-[240px] cursor-pointer ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {file.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeEditor}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving…' : 'Save milestone'}
                </button>
              </div>
            </form>
          )}

          {milestones.length === 0 ? (
            <p className="px-5 py-4 text-xs text-[var(--muted)]">
              Add milestones to track key client sign-offs and link them directly to deliverables.
            </p>
          ) : (
            <Reorder.Group
              axis="y"
              values={orderedMilestones}
              onReorder={setOrderedMilestones}
              as="div"
              className="divide-y divide-[var(--border)]"
            >
              {orderedMilestones.map((m, idx) => {
                const meta = MILESTONE_STATUS_META[m.status];
                const isOverdue = Boolean(
                  m.dueDate && m.status !== 'completed' && m.dueDate < todayIso
                );
                const linkedStatuses = m.linkedFileIds.map((fid) =>
                  resolveEffectiveStatus(fid, fileMeta)
                );
                const approvedLinkedCount = linkedStatuses.filter(
                  (s) => s === 'approved'
                ).length;
                const changesLinkedCount = linkedStatuses.filter(
                  (s) => s === 'changes_requested'
                ).length;
                const allLinkedApproved =
                  m.linkedFileIds.length > 0 &&
                  approvedLinkedCount === m.linkedFileIds.length &&
                  m.status !== 'completed';

                // Real-time reviewer quorum computation across linked deliverables
                const totalLinked = m.linkedFileIds.length;
                const extraReviewerEmails = new Set<string>();
                for (const fid of m.linkedFileIds) {
                  for (const s of signoffsByFileId[fid] ?? []) {
                    const em = s.reviewerEmail.trim().toLowerCase();
                    if (em && !normalizedReviewers.includes(em)) extraReviewerEmails.add(em);
                  }
                }
                const quorumPool =
                  normalizedReviewers.length > 0
                    ? normalizedReviewers
                    : Array.from(extraReviewerEmails);
                const hasQuorumSection =
                  totalLinked > 0 &&
                  (approvalMode === 'per_reviewer' ||
                    approvalMode === 'owner_final' ||
                    extraReviewerEmails.size > 0);

                const reviewerStates = quorumPool.map((email) => {
                  let approvedCount = 0;
                  let changesCount = 0;
                  let recommendedCount = 0;
                  let respondedCount = 0;
                  for (const fid of m.linkedFileIds) {
                    const vote = (signoffsByFileId[fid] ?? []).find(
                      (s) => s.reviewerEmail.trim().toLowerCase() === email
                    );
                    if (!vote) continue;
                    respondedCount += 1;
                    if (vote.decision === 'approved') approvedCount += 1;
                    else if (vote.decision === 'changes_requested') changesCount += 1;
                    else if (vote.decision === 'recommended') recommendedCount += 1;
                  }
                  const statusKind:
                    | 'approved'
                    | 'changes_requested'
                    | 'recommended'
                    | 'partial'
                    | 'pending' =
                    changesCount > 0
                      ? 'changes_requested'
                      : approvedCount === totalLinked && totalLinked > 0
                        ? 'approved'
                        : recommendedCount === totalLinked && totalLinked > 0
                          ? 'recommended'
                          : respondedCount > 0
                            ? 'partial'
                            : 'pending';
                  return {
                    email,
                    name: nameForEmail(email),
                    statusKind,
                    respondedCount,
                    approvedCount,
                    changesCount,
                    recommendedCount,
                  };
                });

                const signedOffReviewers = reviewerStates.filter(
                  (r) => r.statusKind !== 'pending'
                );
                const pendingReviewers = reviewerStates.filter(
                  (r) => r.statusKind === 'pending'
                );
                const fullApprovedReviewers = reviewerStates.filter(
                  (r) => r.statusKind === 'approved'
                ).length;
                const changesReviewers = reviewerStates.filter(
                  (r) => r.statusKind === 'changes_requested'
                ).length;
                const recommendedOrPartial = reviewerStates.filter(
                  (r) => r.statusKind === 'recommended' || r.statusKind === 'partial'
                ).length;
                const quorumDenominator = Math.max(1, quorumPool.length);
                const quorumReached =
                  quorumPool.length > 0 &&
                  pendingReviewers.length === 0 &&
                  changesReviewers === 0 &&
                  reviewerStates.every(
                    (r) => r.statusKind === 'approved' || r.statusKind === 'recommended'
                  );
                const showQuorumDetails = expandedQuorumIds.has(m.id);

                return (
                  <MilestoneReorderItem
                    key={m.id}
                    milestone={m}
                    canDrag={canDragReorder}
                    onDragEnd={() => void commitDragReorder()}
                  >
                    {(dragControls) => (
                    <div className="px-5 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 bg-[var(--surface)]">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {canDragReorder && (
                        <button
                          type="button"
                          onPointerDown={(e) => dragControls.start(e)}
                          aria-label={`Drag to reorder ${m.title}`}
                          title="Drag to reorder"
                          className="mt-0.5 p-0.5 -ml-1 rounded text-[var(--muted)]/60 hover:text-[var(--foreground)] cursor-grab active:cursor-grabbing touch-none shrink-0"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!isOwner || presentationMode}
                        onClick={() => void cycleStatus(m)}
                        className={`mt-0.5 shrink-0 ${meta.textClass} ${
                          isOwner && !presentationMode ? 'cursor-pointer' : 'cursor-default'
                        }`}
                        title={isOwner ? 'Advance milestone status' : meta.label}
                        aria-label={`Milestone status: ${meta.label}`}
                      >
                        {m.status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : m.status === 'in_review' ? (
                          <Clock className="w-4 h-4" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                          <span
                            className={`font-medium ${
                              m.status === 'completed'
                                ? 'text-[var(--muted)] line-through'
                                : 'text-[var(--foreground)]'
                            }`}
                          >
                            {m.title}
                          </span>
                          <span className={`text-xs ${meta.textClass}`}>{meta.label}</span>
                          {m.dueDate && (
                            <span
                              className={`text-xs font-mono-tabular ${
                                isOverdue
                                  ? 'text-red-700 dark:text-red-400 font-medium'
                                  : 'text-[var(--muted)]'
                              }`}
                            >
                              · {isOverdue ? 'Overdue ' : 'Due '}
                              {m.dueDate}
                            </span>
                          )}
                          {m.linkedFileIds.length > 0 && (
                            <span
                              className={`text-xs font-mono-tabular ${
                                changesLinkedCount > 0
                                  ? 'text-red-700 dark:text-red-400'
                                  : approvedLinkedCount === m.linkedFileIds.length
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-[var(--muted)]'
                              }`}
                            >
                              · {approvedLinkedCount}/{m.linkedFileIds.length} approved
                            </span>
                          )}
                          {allLinkedApproved && isOwner && !presentationMode && (
                            <button
                              type="button"
                              onClick={() => void markComplete(m)}
                              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              · Mark complete
                            </button>
                          )}
                        </div>

                        {/* Real-time Reviewer Quorum Progress Tally */}
                        {hasQuorumSection && quorumPool.length > 0 && (
                          <div className="mt-2 max-w-xl space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() => toggleQuorumDetails(m.id)}
                                className="inline-flex items-center gap-1.5 text-[var(--foreground-secondary)] hover:text-[var(--foreground)] cursor-pointer font-mono-tabular"
                              >
                                <Users className="w-3 h-3 text-[var(--muted)]" />
                                <span
                                  className={
                                    quorumReached
                                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                      : changesReviewers > 0
                                        ? 'text-red-700 dark:text-red-400 font-medium'
                                        : ''
                                  }
                                >
                                  {quorumReached
                                    ? `Quorum reached (${quorumPool.length}/${quorumPool.length})`
                                    : `${signedOffReviewers.length}/${quorumPool.length} signed off`}
                                </span>
                                {pendingReviewers.length > 0 && (
                                  <span className="text-amber-700 dark:text-amber-400">
                                    · {pendingReviewers.length} pending
                                  </span>
                                )}
                                {changesReviewers > 0 && (
                                  <span className="text-red-700 dark:text-red-400">
                                    · {changesReviewers} changes
                                  </span>
                                )}
                                {showQuorumDetails ? (
                                  <ChevronDown className="w-3 h-3 text-[var(--muted)]" />
                                ) : (
                                  <ChevronRight className="w-3 h-3 text-[var(--muted)]" />
                                )}
                              </button>

                              {isOwner &&
                                !presentationMode &&
                                pendingReviewers.length > 0 &&
                                onCopyMilestoneReminder && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onCopyMilestoneReminder(
                                        m,
                                        pendingReviewers.map((r) => r.email)
                                      )
                                    }
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3" />
                                    Remind pending
                                  </button>
                                )}
                            </div>

                            <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden flex">
                              {fullApprovedReviewers > 0 && (
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{
                                    width: `${(fullApprovedReviewers / quorumDenominator) * 100}%`,
                                  }}
                                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                                  className="h-full bg-emerald-600 dark:bg-emerald-500"
                                />
                              )}
                              {recommendedOrPartial > 0 && (
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{
                                    width: `${(recommendedOrPartial / quorumDenominator) * 100}%`,
                                  }}
                                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                                  className="h-full bg-[var(--accent)]"
                                />
                              )}
                              {changesReviewers > 0 && (
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{
                                    width: `${(changesReviewers / quorumDenominator) * 100}%`,
                                  }}
                                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                                  className="h-full bg-red-600 dark:bg-red-500"
                                />
                              )}
                            </div>

                            <AnimatePresence initial={false}>
                              {showQuorumDetails && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                                  className="overflow-hidden"
                                >
                                  <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                                <div className="space-y-1">
                                  <p className="font-semibold text-[var(--foreground-secondary)]">
                                    Signed off ({signedOffReviewers.length})
                                  </p>
                                  {signedOffReviewers.length === 0 ? (
                                    <p className="text-[var(--muted)]">No sign-offs recorded yet.</p>
                                  ) : (
                                    signedOffReviewers.map((r) => (
                                      <div
                                        key={r.email}
                                        className="flex items-center justify-between gap-2"
                                      >
                                        <span className="truncate text-[var(--foreground)]">
                                          {r.name}
                                        </span>
                                        <span
                                          className={`shrink-0 font-mono-tabular ${
                                            r.statusKind === 'approved'
                                              ? SIGNOFF_META.approved.textClass
                                              : r.statusKind === 'changes_requested'
                                                ? SIGNOFF_META.changes_requested.textClass
                                                : 'text-[var(--accent)]'
                                          }`}
                                        >
                                          {r.statusKind === 'approved'
                                            ? 'Approved'
                                            : r.statusKind === 'changes_requested'
                                              ? `${r.changesCount} changes`
                                              : r.statusKind === 'recommended'
                                                ? 'Recommended'
                                                : `${r.respondedCount}/${totalLinked}`}
                                        </span>
                                      </div>
                                    ))
                                  )}
                                </div>
                                <div className="space-y-1 sm:border-l sm:border-[var(--border)] sm:pl-3">
                                  <p className="font-semibold text-[var(--foreground-secondary)]">
                                    Still pending ({pendingReviewers.length})
                                  </p>
                                  {pendingReviewers.length === 0 ? (
                                    <p className="text-emerald-700 dark:text-emerald-400">
                                      All invited reviewers have responded.
                                    </p>
                                  ) : (
                                    pendingReviewers.map((r) => (
                                      <div
                                        key={r.email}
                                        className="flex items-center justify-between gap-2 text-[var(--muted)]"
                                      >
                                        <span className="truncate">{r.name}</span>
                                        <span className="shrink-0 text-amber-700 dark:text-amber-400">
                                          Waiting
                                        </span>
                                      </div>
                                    ))
                                  )}
                                </div>
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        )}

                        {m.linkedFileIds.length > 0 && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
                            {m.linkedFileIds.map((fid) => {
                              const file = fileMap.get(fid);
                              const fStatus = resolveEffectiveStatus(fid, fileMeta);
                              const fMeta = STATUS_META[fStatus];
                              const fSignoffs = signoffsByFileId[fid] ?? [];
                              const fResponded =
                                normalizedReviewers.length > 0
                                  ? normalizedReviewers.filter((em) =>
                                      fSignoffs.some(
                                        (s) => s.reviewerEmail.trim().toLowerCase() === em
                                      )
                                    ).length
                                  : fSignoffs.length;
                              return (
                                <button
                                  key={fid}
                                  type="button"
                                  onClick={() => onOpenLinkedFile(fid)}
                                  className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline truncate max-w-[280px] cursor-pointer"
                                  title={`${file?.name || 'Deliverable'} · ${fMeta.label}`}
                                >
                                  <FileText className="w-3 h-3 shrink-0" />
                                  <span className="truncate">
                                    {file?.name || 'Open linked file'}
                                  </span>
                                  {fStatus !== 'draft' && (
                                    <span className={`text-[10px] ${fMeta.textClass} shrink-0`}>
                                      ({fMeta.label})
                                    </span>
                                  )}
                                  {hasQuorumSection && normalizedReviewers.length > 0 && (
                                    <span className="text-[10px] font-mono-tabular text-[var(--muted)] shrink-0">
                                      {fResponded}/{normalizedReviewers.length}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {isOwner && !presentationMode && (
                      <div className="flex items-center gap-0.5 shrink-0 self-start sm:self-center">
                        {onReorderMilestones && milestones.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0 || reordering}
                              onClick={() => void handleMove(idx, -1)}
                              className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--foreground)] disabled:opacity-30 cursor-pointer"
                              title="Move up"
                              aria-label={`Move ${m.title} up`}
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === milestones.length - 1 || reordering}
                              onClick={() => void handleMove(idx, 1)}
                              className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--foreground)] disabled:opacity-30 cursor-pointer"
                              title="Move down"
                              aria-label={`Move ${m.title} down`}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                          aria-label={`Edit ${m.title}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMilestone(m)}
                          className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                          aria-label={`Delete ${m.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    </div>
                    )}
                  </MilestoneReorderItem>
                );
              })}
            </Reorder.Group>
          )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function MilestoneReorderItem({
  milestone,
  canDrag,
  onDragEnd,
  children,
}: {
  milestone: Milestone;
  canDrag: boolean;
  onDragEnd: () => void;
  children: (dragControls: ReturnType<typeof useDragControls>) => React.ReactNode;
}) {
  const dragControls = useDragControls();
  if (!canDrag) {
    return <div>{children(dragControls)}</div>;
  }
  return (
    <Reorder.Item
      as="div"
      value={milestone}
      dragListener={false}
      dragControls={dragControls}
      onDragEnd={onDragEnd}
      whileDrag={{
        scale: 1.01,
        boxShadow: '0 10px 28px -8px rgba(0, 0, 0, 0.22)',
        zIndex: 20,
      }}
      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
      className="relative"
    >
      {children(dragControls)}
    </Reorder.Item>
  );
}
