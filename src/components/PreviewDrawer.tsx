import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Download,
  ExternalLink,
  FolderInput,
  Link2,
  Pencil,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  APPROVAL_MODE_META,
  canEmbedPreview,
  CATEGORY_LABELS,
  formatDateTime,
  formatFileSize,
  getEmbedPreviewUrl,
  getGoogleWorkspaceExportLabel,
  PHASE_LIST,
  PHASE_META,
  resolveEffectivePhase,
  resolveEffectiveStatus,
  SIGNOFF_META,
  STATUS_LIST,
  STATUS_META,
} from '../lib/classify';
import {
  LIMITS,
  type ApprovalMode,
  type DeliverablePhase,
  type DeliverableSignoff,
  type DeliverableStatus,
  type DriveItem,
  type EffectiveRole,
  type FileMeta,
  type PhaseRule,
  type ReviewComment,
  type RoomMember,
  type SignoffDecision,
} from '../types';
import { VersionHistoryPanel } from './VersionHistoryPanel';
import { CategoryIcon } from './WorkspaceViews';

interface PreviewDrawerProps {
  item: DriveItem | null;
  token?: string | null;
  hasSavedRoom: boolean;
  role: EffectiveRole;
  approvalMode: ApprovalMode;
  phaseRules: PhaseRule[];
  featured: boolean;
  meta: FileMeta | null;
  signoffs: DeliverableSignoff[];
  reviewerEmails?: string[];
  members?: RoomMember[];
  currentUserId: string;
  comments: ReviewComment[];
  canPrev: boolean;
  canNext: boolean;
  presentationMode?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onCopyFileLink?: (item: DriveItem) => void;
  onDownloadFile?: (item: DriveItem) => Promise<void>;
  onCopyReminder?: (item: DriveItem, pendingEmails: string[]) => void;
  onToggleFeatured: (fileId: string) => void;
  onVersionUploaded?: (updatedItem: DriveItem) => void;
  onSaveMeta: (
    item: DriveItem,
    phase: DeliverablePhase,
    summaryNote: string,
    status: DeliverableStatus,
    dueDate?: string
  ) => Promise<void>;
  onUpdateStatus: (item: DriveItem, status: DeliverableStatus) => Promise<void>;
  onSaveSignoff: (
    item: DriveItem,
    decision: SignoffDecision,
    note: string
  ) => Promise<void>;
  onAddComment: (item: DriveItem, body: string) => Promise<void>;
  onToggleCommentStatus: (comment: ReviewComment) => Promise<void>;
  onResolveAllComments?: (
    fileId: string,
    fileName: string,
    openCommentIds: string[]
  ) => Promise<void>;
  onDeleteComment: (comment: ReviewComment) => void;
  onRenameItem: (item: DriveItem) => void;
  onMoveItem: (item: DriveItem) => void;
  onTrashItem: (item: DriveItem) => void;
}

export function PreviewDrawer(props: PreviewDrawerProps) {
  return (
    <AnimatePresence>
      {props.item && (
        <PreviewDrawerInner key="preview-drawer-shell" {...props} item={props.item} />
      )}
    </AnimatePresence>
  );
}

function PreviewDrawerInner({
  item,
  token,
  hasSavedRoom,
  role,
  approvalMode,
  phaseRules,
  featured,
  meta,
  signoffs,
  reviewerEmails = [],
  members = [],
  currentUserId,
  comments,
  canPrev,
  canNext,
  presentationMode,
  onPrev,
  onNext,
  onClose,
  onCopyFileLink,
  onDownloadFile,
  onCopyReminder,
  onToggleFeatured,
  onVersionUploaded,
  onSaveMeta,
  onUpdateStatus,
  onSaveSignoff,
  onAddComment,
  onToggleCommentStatus,
  onResolveAllComments,
  onDeleteComment,
  onRenameItem,
  onMoveItem,
  onTrashItem,
}: Omit<PreviewDrawerProps, 'item'> & { item: DriveItem }) {
  const [phase, setPhase] = useState<DeliverablePhase>('deliverables');
  const [status, setStatus] = useState<DeliverableStatus>('draft');
  const [summaryNote, setSummaryNote] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [downloadingFile, setDownloadingFile] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);

  const [signoffNote, setSignoffNote] = useState('');
  const [savingSignoff, setSavingSignoff] = useState(false);

  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const isOwner = role === 'owner';
  const canReview = role === 'owner' || role === 'reviewer';
  const canChangeDirectStatus =
    isOwner || (canReview && approvalMode === 'single_status');

  useEffect(() => {
    if (item) {
      setPhase(
        meta?.phase ??
          resolveEffectivePhase(item, meta ? { [item.id]: meta } : {}, phaseRules)
      );
      setStatus(resolveEffectiveStatus(item.id, meta ? { [item.id]: meta } : {}));
      setSummaryNote(meta?.summaryNote ?? '');
      setDueDate(meta?.dueDate ?? '');
      setCommentBody('');
      const mySignoff = signoffs.find((s) => s.reviewerUid === currentUserId);
      setSignoffNote(mySignoff?.note ?? '');
    }
  }, [item, meta, phaseRules, signoffs, currentUserId]);

  let lastReviewAt: Date | null = meta?.lastStatusAt ?? null;
  let lastReviewLabel = meta?.lastStatusAt ? 'last status update' : '';
  for (const s of signoffs) {
    if (s.updatedAt && (!lastReviewAt || s.updatedAt.getTime() > lastReviewAt.getTime())) {
      lastReviewAt = s.updatedAt;
      lastReviewLabel = 'last signoff';
    }
  }

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (e.key === 'Escape') onClose();
      if (!inInput && e.key === 'ArrowLeft' && canPrev) onPrev();
      if (!inInput && e.key === 'ArrowRight' && canNext) onNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose, onPrev, onNext, canPrev, canNext]);

  const fileComments = comments.filter((c) => c.fileId === item.id);
  const embedAllowed = canEmbedPreview(item.mimeType);
  const mySignoff = signoffs.find((s) => s.reviewerUid === currentUserId);
  const statusMeta = STATUS_META[status];

  const handlePhaseChange = async (nextPhase: DeliverablePhase) => {
    setPhase(nextPhase);
    if (!hasSavedRoom || !isOwner) return;
    setSavingMeta(true);
    try {
      await onSaveMeta(item, nextPhase, summaryNote, status, dueDate);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleStatusChange = async (nextStatus: DeliverableStatus) => {
    setStatus(nextStatus);
    if (!hasSavedRoom || !canChangeDirectStatus) return;
    setSavingMeta(true);
    try {
      await onUpdateStatus(item, nextStatus);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSummaryBlur = async () => {
    if (!hasSavedRoom || !isOwner) return;
    const trimmed = summaryNote.trim();
    if (trimmed === (meta?.summaryNote ?? '')) return;
    setSavingMeta(true);
    try {
      await onSaveMeta(item, phase, trimmed, status, dueDate);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDueDateChange = async (nextDue: string) => {
    setDueDate(nextDue);
    if (!hasSavedRoom || !isOwner) return;
    setSavingMeta(true);
    try {
      await onSaveMeta(item, phase, summaryNote.trim(), status, nextDue);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDirectDownload = async () => {
    if (!onDownloadFile) return;
    setDownloadingFile(true);
    try {
      await onDownloadFile(item);
    } finally {
      setDownloadingFile(false);
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const isOverdue = Boolean(dueDate && dueDate < todayIso && status !== 'approved');
  const isBinaryFile = !item.mimeType.startsWith('application/vnd.google-apps.');

  const handleSignoff = async (decision: SignoffDecision) => {
    if (!hasSavedRoom || !canReview) return;
    setSavingSignoff(true);
    try {
      await onSaveSignoff(item, decision, signoffNote.trim());
    } finally {
      setSavingSignoff(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentBody.trim();
    if (!trimmed || !hasSavedRoom || !canReview) return;
    setPostingComment(true);
    try {
      await onAddComment(item, trimmed);
      setCommentBody('');
    } finally {
      setPostingComment(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${item.name}`}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 360, damping: 36, mass: 0.85 }}
        className={`relative z-10 w-full h-full bg-[var(--surface)] border-l border-[var(--border)] shadow-[var(--shadow-drawer)] flex flex-col ${
          presentationMode ? 'max-w-4xl' : 'max-w-[640px]'
        }`}
      >
        {/* Header with Prev / Next navigation */}
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div className="min-w-0 flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center shrink-0 text-[var(--accent)] mt-0.5">
              <CategoryIcon category={item.category} className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                className="font-display text-lg font-medium text-[var(--foreground)] leading-snug break-words"
                title={item.name}
              >
                {item.name}
              </h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                {getGoogleWorkspaceExportLabel(item.mimeType)} ·{' '}
                {CATEGORY_LABELS[item.category]}
                {item.size ? ` · ${formatFileSize(item.size)}` : ''} ·{' '}
                <span className={`font-medium ${statusMeta.textClass}`}>
                  {statusMeta.label}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!canPrev}
              onClick={onPrev}
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] disabled:opacity-30 cursor-pointer"
              title="Previous deliverable (←)"
              aria-label="Previous deliverable"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canNext}
              onClick={onNext}
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] disabled:opacity-30 cursor-pointer"
              title="Next deliverable (→)"
              aria-label="Next deliverable"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer ml-1"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Quick action strip */}
          {!presentationMode && (
            <div className="flex flex-wrap items-center gap-2">
              {item.webViewLink && (
                <a
                  href={item.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in Drive
                </a>
              )}
              {onCopyFileLink && (
                <button
                  type="button"
                  onClick={() => onCopyFileLink(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Copy link
                </button>
              )}
              {item.webContentLink ? (
                <a
                  href={item.webContentLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              ) : isBinaryFile && onDownloadFile ? (
                <button
                  type="button"
                  disabled={downloadingFile}
                  onClick={() => void handleDirectDownload()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingFile ? 'Downloading…' : 'Download'}
                </button>
              ) : null}
              {hasSavedRoom && isOwner && (
                <button
                  type="button"
                  onClick={() => onToggleFeatured(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] whitespace-nowrap cursor-pointer ${
                    featured
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-[var(--foreground-secondary)]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${featured ? 'fill-current' : ''}`} />
                  {featured ? 'Pinned' : 'Pin Start Here'}
                </button>
              )}
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => onRenameItem(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveItem(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap cursor-pointer"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                    Move
                  </button>
                  <button
                    type="button"
                    onClick={() => onTrashItem(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--danger)] hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Trash
                  </button>
                </>
              )}
            </div>
          )}

          {/* Embedded Google Drive preview */}
          {embedAllowed && (
            <div className="rounded-lg border border-[var(--border)] overflow-hidden bg-[var(--surface-subtle)]">
              <div className={presentationMode ? 'aspect-[16/10] w-full' : 'aspect-[4/3] w-full'}>
                <iframe
                  src={getEmbedPreviewUrl(item.id)}
                  title={`Preview of ${item.name}`}
                  className="w-full h-full border-0"
                  allow="autoplay"
                />
              </div>
              <div className="px-3 py-2 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-between text-[11px] text-[var(--muted)]">
                <span>Live Google Drive preview · ← / → to browse</span>
                {item.webViewLink && (
                  <a
                    href={item.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--accent)] hover:underline"
                  >
                    Open full screen
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Deliverable metadata */}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 py-4 border-y border-[var(--border)] text-xs">
            <div>
              <dt className="text-[var(--muted)] mb-0.5">Modified</dt>
              <dd className="text-[var(--foreground)] font-mono-tabular">
                {formatDateTime(item.modifiedTime)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)] mb-0.5">Size</dt>
              <dd className="text-[var(--foreground)] font-mono-tabular">
                {item.size ? formatFileSize(item.size) : 'Google Workspace file'}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)] mb-0.5">Owner</dt>
              <dd className="text-[var(--foreground)] truncate">
                {item.owners?.[0]?.displayName || item.owners?.[0]?.emailAddress || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)] mb-0.5">Last status update</dt>
              <dd className="text-[var(--foreground)] truncate">
                {meta?.lastStatusBy
                  ? `${meta.lastStatusBy}${
                      meta.lastStatusAt ? ` · ${formatDateTime(meta.lastStatusAt)}` : ''
                    }`
                  : 'Not reviewed yet'}
              </dd>
            </div>
          </dl>

          {/* Google Drive Version History & Visual/Text Revision Diff Viewer */}
          {token && !presentationMode && (
            <VersionHistoryPanel
              item={item}
              token={token}
              lastReviewAt={lastReviewAt}
              lastReviewLabel={lastReviewLabel}
              canUploadVersion={Boolean(isOwner)}
              onVersionUploaded={onVersionUploaded}
              hasSavedRoom={hasSavedRoom}
              role={role}
              approvalMode={approvalMode}
              mySignoff={mySignoff ?? null}
              onSaveSignoff={onSaveSignoff}
              onAddComment={onAddComment}
            />
          )}

          {/* Status & Approval Policy */}
          {hasSavedRoom && !presentationMode && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--foreground)]">
                  Approval &amp; curation
                </h3>
                <span className="text-[11px] text-[var(--muted)]">
                  {savingMeta ? 'Saving…' : APPROVAL_MODE_META[approvalMode].label}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                    Deliverable status
                  </label>
                  <select
                    disabled={!canChangeDirectStatus}
                    value={status}
                    onChange={(e) =>
                      void handleStatusChange(e.target.value as DeliverableStatus)
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] disabled:opacity-60"
                  >
                    {STATUS_LIST.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_META[s].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                    Project phase
                  </label>
                  <select
                    disabled={!isOwner}
                    value={phase}
                    onChange={(e) =>
                      void handlePhaseChange(e.target.value as DeliverablePhase)
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] disabled:opacity-60"
                  >
                    {PHASE_LIST.map((p) => (
                      <option key={p} value={p}>
                        {PHASE_META[p].order}. {PHASE_META[p].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isOwner && (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="deliverable-due-date"
                        className="block text-xs font-medium text-[var(--muted)]"
                      >
                        Deliverable due date
                      </label>
                      {isOverdue && (
                        <span className="text-[11px] font-medium text-red-700 dark:text-red-400">
                          Overdue
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="deliverable-due-date"
                        type="date"
                        value={dueDate}
                        onChange={(e) => void handleDueDateChange(e.target.value)}
                        className="flex-1 px-3 py-1.5 text-xs font-mono-tabular rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      />
                      {dueDate && (
                        <button
                          type="button"
                          onClick={() => void handleDueDateChange('')}
                          className="px-2.5 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--foreground)] rounded-lg border border-[var(--border)] cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                      Curated summary note
                    </label>
                    <textarea
                      rows={2}
                      maxLength={LIMITS.SUMMARY_NOTE_MAX}
                      value={summaryNote}
                      onChange={(e) => setSummaryNote(e.target.value)}
                      onBlur={() => void handleSummaryBlur()}
                      placeholder="Context displayed beneath this deliverable on cards…"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                  </div>
                </div>
              )}
              {!isOwner && dueDate && (
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[var(--muted)]">Due date</span>
                  <span
                    className={`font-mono-tabular ${
                      isOverdue
                        ? 'text-red-700 dark:text-red-400 font-medium'
                        : 'text-[var(--foreground)]'
                    }`}
                  >
                    {isOverdue ? `Overdue · ${dueDate}` : dueDate}
                  </span>
                </div>
              )}

              {/* Per-Reviewer Sign-Offs / Owner-Final Recommendations */}
              {(approvalMode === 'per_reviewer' ||
                approvalMode === 'owner_final' ||
                signoffs.length > 0) && (() => {
                const normalizedReviewers = Array.from(
                  new Set(reviewerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
                );
                const respondedSet = new Set(
                  signoffs.map((s) => s.reviewerEmail.trim().toLowerCase()).filter(Boolean)
                );
                const pendingEmails = normalizedReviewers.filter(
                  (email) => !respondedSet.has(email)
                );
                const approvedTally = signoffs.filter((s) => s.decision === 'approved').length;
                const recommendedTally = signoffs.filter(
                  (s) => s.decision === 'recommended'
                ).length;
                const changesTally = signoffs.filter(
                  (s) => s.decision === 'changes_requested'
                ).length;
                const invitedResponded = normalizedReviewers.filter((email) =>
                  respondedSet.has(email)
                ).length;
                const totalDenominator =
                  normalizedReviewers.length > 0
                    ? normalizedReviewers.length
                    : Math.max(signoffs.length, 1);
                const quorumPct =
                  normalizedReviewers.length > 0
                    ? Math.min(100, Math.round((invitedResponded / totalDenominator) * 100))
                    : signoffs.length > 0
                      ? 100
                      : 0;
                const quorumReached =
                  normalizedReviewers.length > 0 &&
                  pendingEmails.length === 0 &&
                  changesTally === 0;
                const nameForEmail = (email: string) =>
                  members.find((m) => m.email.toLowerCase() === email)?.displayName || email;
                const initialsFor = (label: string) => {
                  const clean = label.trim();
                  const parts = clean.split(/[\s.@]+/).filter(Boolean);
                  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
                  return (clean.slice(0, 2) || 'RV').toUpperCase();
                };

                return (
                  <div className="pt-3 border-t border-[var(--border)] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--foreground)]">
                        {approvalMode === 'owner_final'
                          ? 'Reviewer recommendations'
                          : 'Reviewer quorum'}
                      </span>
                      <span
                        className={`text-xs font-mono-tabular ${
                          quorumReached
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {normalizedReviewers.length > 0
                          ? quorumReached
                            ? `Quorum reached · ${invitedResponded}/${normalizedReviewers.length}`
                            : `${invitedResponded} of ${normalizedReviewers.length} signed off (${quorumPct}%)`
                          : `${signoffs.length} recorded`}
                      </span>
                    </div>

                    {(normalizedReviewers.length > 0 || signoffs.length > 0) && (
                      <div className="space-y-2">
                        <div className="h-2 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden flex">
                          {approvedTally > 0 && (
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{
                                width: `${Math.min(100, (approvedTally / totalDenominator) * 100)}%`,
                              }}
                              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                              className="h-full bg-emerald-600 dark:bg-emerald-500"
                              title={`${approvedTally} approved`}
                            />
                          )}
                          {recommendedTally > 0 && (
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{
                                width: `${Math.min(100, (recommendedTally / totalDenominator) * 100)}%`,
                              }}
                              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                              className="h-full bg-[var(--accent)]"
                              title={`${recommendedTally} recommended`}
                            />
                          )}
                          {changesTally > 0 && (
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{
                                width: `${Math.min(100, (changesTally / totalDenominator) * 100)}%`,
                              }}
                              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                              className="h-full bg-red-600 dark:bg-red-500"
                              title={`${changesTally} changes requested`}
                            />
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                            {approvedTally > 0 && (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {approvedTally} approved
                              </span>
                            )}
                            {recommendedTally > 0 && (
                              <span className="text-[var(--accent)]">
                                {recommendedTally} recommended
                              </span>
                            )}
                            {changesTally > 0 && (
                              <span className="text-red-700 dark:text-red-400">
                                {changesTally} changes requested
                              </span>
                            )}
                            {pendingEmails.length > 0 && (
                              <span className="text-amber-700 dark:text-amber-400">
                                {pendingEmails.length} pending
                              </span>
                            )}
                          </div>
                          {isOwner && pendingEmails.length > 0 && onCopyReminder && (
                            <button
                              type="button"
                              onClick={() => onCopyReminder(item, pendingEmails)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
                            >
                              <Copy className="w-3 h-3" />
                              Copy reminder draft
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {canReview && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          maxLength={LIMITS.SIGNOFF_NOTE_MAX}
                          value={signoffNote}
                          onChange={(e) => setSignoffNote(e.target.value)}
                          placeholder="Optional decision note…"
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                        />
                        <div className="flex flex-wrap gap-2">
                          {approvalMode === 'owner_final' && !isOwner ? (
                            <button
                              type="button"
                              disabled={savingSignoff}
                              onClick={() => void handleSignoff('recommended')}
                              className="px-3 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
                            >
                              {mySignoff?.decision === 'recommended'
                                ? 'Update recommendation'
                                : 'Recommend approval'}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={savingSignoff}
                                onClick={() => void handleSignoff('approved')}
                                className="px-3 py-1.5 text-xs font-medium rounded-md border border-emerald-600/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50 cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={savingSignoff}
                                onClick={() => void handleSignoff('changes_requested')}
                                className="px-3 py-1.5 text-xs font-medium rounded-md border border-red-600/40 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                              >
                                Request changes
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {(signoffs.length > 0 || pendingEmails.length > 0) && (
                      <div className="rounded-lg border border-[var(--border)] overflow-hidden divide-y divide-[var(--border)]">
                        {signoffs.length > 0 && (
                          <div className="bg-[var(--surface-subtle)]/40">
                            <div className="px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)] border-b border-[var(--border)]">
                              Signed off ({signoffs.length})
                            </div>
                            <div className="divide-y divide-[var(--border)]">
                              {signoffs.map((s) => (
                                <div key={s.id} className="px-3 py-2 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className={`w-5 h-5 rounded-full text-[9px] font-semibold text-white flex items-center justify-center shrink-0 ${
                                          s.decision === 'approved'
                                            ? 'bg-emerald-600'
                                            : s.decision === 'changes_requested'
                                              ? 'bg-red-600'
                                              : 'bg-[var(--accent)]'
                                        }`}
                                      >
                                        {initialsFor(s.reviewerName || s.reviewerEmail)}
                                      </span>
                                      <div className="min-w-0">
                                        <span className="font-medium text-[var(--foreground)] truncate block">
                                          {s.reviewerName}
                                        </span>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      {s.updatedAt && (
                                        <span className="text-[10.5px] font-mono-tabular text-[var(--muted)]">
                                          {formatDateTime(s.updatedAt)}
                                        </span>
                                      )}
                                      <span
                                        className={`font-medium ${SIGNOFF_META[s.decision].textClass}`}
                                      >
                                        {SIGNOFF_META[s.decision].label}
                                      </span>
                                    </div>
                                  </div>
                                  {s.note && (
                                    <p className="text-[var(--muted)] mt-1 pl-7">{s.note}</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {pendingEmails.length > 0 && (
                          <div>
                            <div className="px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)] bg-[var(--surface-subtle)]/25 border-b border-[var(--border)]">
                              Still pending ({pendingEmails.length})
                            </div>
                            <div className="divide-y divide-[var(--border)]">
                              {pendingEmails.map((email) => {
                                const displayName = nameForEmail(email);
                                return (
                                  <div
                                    key={email}
                                    className="px-3 py-2 text-xs flex items-center justify-between gap-2 text-[var(--muted)]"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="w-5 h-5 rounded-full text-[9px] font-semibold border border-dashed border-[var(--border-strong)] text-[var(--muted)] flex items-center justify-center shrink-0">
                                        {initialsFor(displayName)}
                                      </span>
                                      <span className="truncate">{displayName}</span>
                                    </div>
                                    <span className="shrink-0 text-amber-700 dark:text-amber-400">
                                      Awaiting review
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          )}

          {/* Review Notes Thread */}
          {!presentationMode && (
            <section className="space-y-4 pt-4 border-t border-[var(--border)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--foreground)]">
                    Review notes
                  </h3>
                  <span className="text-xs font-mono-tabular text-[var(--muted)]">
                    {fileComments.length}
                  </span>
                </div>
                {canReview &&
                  onResolveAllComments &&
                  fileComments.some((c) => c.status === 'open') && (
                    <button
                      type="button"
                      onClick={() => {
                        const openIds = fileComments
                          .filter((c) => c.status === 'open')
                          .map((c) => c.id);
                        void onResolveAllComments(item.id, item.name, openIds);
                      }}
                      className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Resolve all ({fileComments.filter((c) => c.status === 'open').length})
                    </button>
                  )}
              </div>

              {!hasSavedRoom ? (
                <p className="text-xs text-[var(--muted)]">
                  Save this folder as a deal room to attach review comments.
                </p>
              ) : (
                <>
                  {canReview ? (
                    <form onSubmit={handlePostComment} className="space-y-2">
                      <textarea
                        rows={2}
                        maxLength={LIMITS.COMMENT_BODY_MAX}
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        placeholder="Leave a review note or decision on this deliverable…"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--muted)] font-mono-tabular">
                          {commentBody.length}/{LIMITS.COMMENT_BODY_MAX}
                        </span>
                        <button
                          type="submit"
                          disabled={postingComment || !commentBody.trim()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {postingComment ? 'Posting…' : 'Post note'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-xs text-[var(--muted)]">
                      You have Viewer access to this room. Reviewers and owners can post notes.
                    </p>
                  )}

                  {fileComments.length === 0 ? (
                    <p className="text-xs text-[var(--muted)] py-2">
                      No review notes for this file yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--border)]">
                      {fileComments.map((comment) => {
                        const resolved = comment.status === 'resolved';
                        const canDelete = isOwner || comment.authorUid === currentUserId;
                        return (
                          <div key={comment.id} className="py-3 first:pt-0">
                            <div className="flex items-start justify-between gap-2 mb-1">
                              <div className="text-xs">
                                <span className="font-medium text-[var(--foreground)]">
                                  {comment.authorName}
                                </span>
                                <span className="text-[var(--muted)] mx-1.5" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-[var(--muted)] font-mono-tabular">
                                  {formatDateTime(comment.createdAt)}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {canReview && (
                                  <button
                                    type="button"
                                    onClick={() => void onToggleCommentStatus(comment)}
                                    className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded hover:bg-[var(--surface-subtle)] cursor-pointer ${
                                      resolved
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                                    }`}
                                  >
                                    {resolved ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Resolved
                                      </>
                                    ) : (
                                      <>
                                        <Circle className="w-3.5 h-3.5" />
                                        Resolve
                                      </>
                                    )}
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteComment(comment)}
                                    className="p-1 rounded text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                                    aria-label="Delete review note"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <p
                              className={`text-sm leading-relaxed whitespace-pre-wrap ${
                                resolved
                                  ? 'text-[var(--muted)] line-through decoration-[var(--border-strong)]'
                                  : 'text-[var(--foreground-secondary)]'
                              }`}
                            >
                              {comment.body}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      </motion.aside>
    </div>
  );
}
