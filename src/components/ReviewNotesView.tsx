import { useMemo, useState } from 'react';
import {
  CheckCheck,
  CheckCircle2,
  Circle,
  CornerDownRight,
  Download,
  FolderOpen,
  List,
  Loader2,
  MessageSquareText,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateTime } from '../lib/classify';
import type { DealRoom, EffectiveRole, ReviewComment } from '../types';

interface ReviewNotesViewProps {
  activeRoom: DealRoom | null;
  role: EffectiveRole;
  currentUserId: string;
  comments: ReviewComment[];
  onReplyToFile?: (fileId: string, fileName: string, body: string) => Promise<void>;
  onToggleStatus: (comment: ReviewComment) => Promise<void>;
  onResolveAllForFile: (
    fileId: string,
    fileName: string,
    openCommentIds: string[]
  ) => Promise<void>;
  onDeleteComment: (comment: ReviewComment) => void;
  onOpenFileById: (fileId: string, fileName: string) => void;
  onGoToRooms: () => void;
}

export function ReviewNotesView({
  activeRoom,
  role,
  currentUserId,
  comments,
  onReplyToFile,
  onToggleStatus,
  onResolveAllForFile,
  onDeleteComment,
  onOpenFileById,
  onGoToRooms,
}: ReviewNotesViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'most_open' | 'newest' | 'oldest'>('most_open');
  const [searchQuery, setSearchQuery] = useState('');
  const [groupByFile, setGroupByFile] = useState(true);
  const [resolvingFileId, setResolvingFileId] = useState<string | null>(null);
  const [replyTargetKey, setReplyTargetKey] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [postingReply, setPostingReply] = useState(false);

  const isOwner = role === 'owner';
  const canReview = role === 'owner' || role === 'reviewer';

  const openCount = useMemo(
    () => comments.filter((c) => c.status === 'open').length,
    [comments]
  );
  const resolvedCount = useMemo(
    () => comments.filter((c) => c.status === 'resolved').length,
    [comments]
  );

  const authorOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const c of comments) {
      const key = (c.authorEmail || c.authorUid || c.authorName).toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          key,
          label: c.authorName || c.authorEmail || 'Reviewer',
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [comments]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return comments.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (authorFilter !== 'all') {
        const key = (c.authorEmail || c.authorUid || c.authorName).toLowerCase();
        if (key !== authorFilter) return false;
      }
      if (!q) return true;
      return (
        c.body.toLowerCase().includes(q) ||
        c.fileName.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        c.authorEmail.toLowerCase().includes(q)
      );
    });
  }, [comments, statusFilter, authorFilter, searchQuery]);

  const sortedFiltered = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      const ta = a.createdAt?.getTime() ?? 0;
      const tb = b.createdAt?.getTime() ?? 0;
      if (sortBy === 'oldest') return ta - tb;
      if (sortBy === 'most_open') {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return tb - ta;
      }
      return tb - ta;
    });
    return copy;
  }, [filtered, sortBy]);

  const groupedByFile = useMemo(() => {
    const map = new Map<
      string,
      {
        fileId: string;
        fileName: string;
        comments: ReviewComment[];
        openIds: string[];
        newestMs: number;
        oldestMs: number;
      }
    >();
    for (const c of sortedFiltered) {
      const ts = c.createdAt?.getTime() ?? 0;
      const existing = map.get(c.fileId);
      if (existing) {
        existing.comments.push(c);
        if (c.status === 'open') existing.openIds.push(c.id);
        if (ts > existing.newestMs) existing.newestMs = ts;
        if (ts > 0 && (existing.oldestMs === 0 || ts < existing.oldestMs)) {
          existing.oldestMs = ts;
        }
      } else {
        map.set(c.fileId, {
          fileId: c.fileId,
          fileName: c.fileName,
          comments: [c],
          openIds: c.status === 'open' ? [c.id] : [],
          newestMs: ts,
          oldestMs: ts,
        });
      }
    }
    const groups = Array.from(map.values());
    groups.sort((a, b) => {
      if (sortBy === 'oldest') return (a.oldestMs || 0) - (b.oldestMs || 0);
      if (sortBy === 'newest') return b.newestMs - a.newestMs;
      if (b.openIds.length !== a.openIds.length) return b.openIds.length - a.openIds.length;
      return b.newestMs - a.newestMs;
    });
    return groups;
  }, [sortedFiltered, sortBy]);

  const escapeCsvCell = (value: string) => {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleExportCsv = () => {
    if (!activeRoom || sortedFiltered.length === 0) return;
    const headers = ['File', 'Author', 'Email', 'Status', 'Created', 'Note'];
    const rows = sortedFiltered.map((c) => [
      c.fileName,
      c.authorName,
      c.authorEmail,
      c.status,
      c.createdAt ? c.createdAt.toISOString() : '',
      c.body,
    ]);
    const csv = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = activeRoom.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    link.href = url;
    link.download = `${slug || 'room'}-review-notes.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!activeRoom) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center animate-fade-up">
        <MessageSquareText className="w-9 h-9 text-[var(--muted)] mx-auto mb-3" />
        <h1 className="font-display text-2xl font-medium text-[var(--foreground)] mb-2">
          Select a deal room to view notes
        </h1>
        <p className="text-sm text-[var(--muted)] max-w-md mx-auto mb-6">
          Review notes are organized inside each saved client deal room and synced live across
          collaborators.
        </p>
        <button
          type="button"
          onClick={onGoToRooms}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] cursor-pointer"
        >
          Open Rooms Directory
        </button>
      </div>
    );
  }

  const handleResolveAll = async (
    fileId: string,
    fileName: string,
    openIds: string[]
  ) => {
    if (openIds.length === 0) return;
    setResolvingFileId(fileId);
    try {
      await onResolveAllForFile(fileId, fileName, openIds);
    } finally {
      setResolvingFileId(null);
    }
  };

  const openInlineReply = (key: string, mentionName?: string) => {
    if (replyTargetKey === key) {
      setReplyTargetKey(null);
      setReplyText('');
      return;
    }
    setReplyTargetKey(key);
    setReplyText(mentionName ? `@${mentionName} ` : '');
  };

  const handleSubmitReply = async (fileId: string, fileName: string) => {
    if (!onReplyToFile) return;
    const trimmed = replyText.trim();
    if (!trimmed) return;
    setPostingReply(true);
    try {
      await onReplyToFile(fileId, fileName, trimmed);
      setReplyText('');
      setReplyTargetKey(null);
    } finally {
      setPostingReply(false);
    }
  };

  const renderInlineComposer = (fileId: string, fileName: string) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmitReply(fileId, fileName);
      }}
      className="px-5 py-3.5 bg-[var(--background)] border-t border-[var(--border)] flex flex-col sm:flex-row gap-2.5"
    >
      <textarea
        rows={2}
        autoFocus
        value={replyText}
        onChange={(e) => setReplyText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setReplyTargetKey(null);
            setReplyText('');
          } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void handleSubmitReply(fileId, fileName);
          }
        }}
        placeholder={`Write a reply on “${fileName}”… (⌘+Enter to send)`}
        className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] resize-none"
      />
      <div className="flex sm:flex-col justify-end gap-1.5 shrink-0">
        <button
          type="submit"
          disabled={postingReply || !replyText.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
        >
          {postingReply ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          Send
        </button>
        <button
          type="button"
          onClick={() => {
            setReplyTargetKey(null);
            setReplyText('');
          }}
          className="px-3 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--foreground)] rounded-md border border-[var(--border)] cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </form>
  );

  const renderCommentRow = (comment: ReviewComment, hideFileLink = false) => {
    const resolved = comment.status === 'resolved';
    const canDelete = isOwner || comment.authorUid === currentUserId;
    const rowReplyKey = `comment:${comment.id}`;
    const isReplyingHere = replyTargetKey === rowReplyKey;
    return (
      <div key={comment.id}>
        <article className="p-5 flex flex-col sm:flex-row gap-4 justify-between">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--muted)]">
              {!hideFileLink && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenFileById(comment.fileId, comment.fileName)}
                    className="font-semibold text-[var(--accent)] hover:underline truncate max-w-[300px] cursor-pointer"
                  >
                    {comment.fileName}
                  </button>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="font-medium text-[var(--foreground-secondary)]">
                {comment.authorName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{formatDateTime(comment.createdAt)}</span>
            </div>
            <p
              className={`text-sm leading-relaxed whitespace-pre-wrap ${
                resolved ? 'text-[var(--muted)]' : 'text-[var(--foreground)]'
              }`}
            >
              {comment.body}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
            {onReplyToFile && canReview && (
              <button
                type="button"
                onClick={() =>
                  openInlineReply(
                    rowReplyKey,
                    comment.authorUid !== currentUserId ? comment.authorName : undefined
                  )
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isReplyingHere
                    ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <CornerDownRight className="w-3.5 h-3.5" />
                Reply
              </button>
            )}
            {canReview && (
              <button
                type="button"
                onClick={() => void onToggleStatus(comment)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer whitespace-nowrap ${
                  resolved
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-[var(--foreground-secondary)]'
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
                    Mark resolved
                  </>
                )}
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onDeleteComment(comment)}
                className="p-1.5 rounded-md border border-[var(--border)] text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                aria-label="Delete comment"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </article>
        {isReplyingHere && renderInlineComposer(comment.fileId, comment.fileName)}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[var(--border)]">
        <div>
          <p className="text-xs font-medium text-[var(--muted)] mb-1">
            {activeRoom.clientName} · {activeRoom.title}
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[var(--foreground)]">
            Review notes
          </h1>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)] self-start">
          {(
            [
              { id: 'all', label: `All (${comments.length})` },
              { id: 'open', label: `Open (${openCount})` },
              { id: 'resolved', label: `Resolved (${resolvedCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                statusFilter === tab.id
                  ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search, Author Filter & Grouping Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes, authors, or files…"
              aria-label="Search review notes"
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

          {authorOptions.length > 0 && (
            <select
              value={authorFilter}
              onChange={(e) => setAuthorFilter(e.target.value)}
              aria-label="Filter by reviewer or author"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
            >
              <option value="all">All authors ({authorOptions.length})</option>
              {authorOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'most_open' | 'newest' | 'oldest')
            }
            aria-label="Sort review notes"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
          >
            <option value="most_open">Most open</option>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            disabled={sortedFiltered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-45 cursor-pointer whitespace-nowrap"
            title="Export filtered review notes as CSV"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]">
            <button
              type="button"
              onClick={() => setGroupByFile(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                groupByFile
                  ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              By file
            </button>
            <button
              type="button"
              onClick={() => setGroupByFile(false)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                !groupByFile
                  ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Timeline
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center">
          <p className="text-sm text-[var(--muted)]">
            {comments.length === 0
              ? 'No review notes added in this room yet. Open any deliverable to leave a note.'
              : 'No review notes match your current filter or search.'}
          </p>
        </div>
      ) : groupByFile ? (
        <div className="space-y-4">
          {groupedByFile.map((group) => {
            const groupReplyKey = `file:${group.fileId}`;
            const isReplyingGroup = replyTargetKey === groupReplyKey;
            return (
              <section
                key={group.fileId}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
              >
                <header className="px-5 py-3 bg-[var(--surface-subtle)]/70 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenFileById(group.fileId, group.fileName)}
                      className="text-sm font-semibold text-[var(--accent)] hover:underline truncate cursor-pointer"
                    >
                      {group.fileName}
                    </button>
                    <span className="text-xs text-[var(--muted)] font-mono-tabular whitespace-nowrap shrink-0">
                      {group.openIds.length} open · {group.comments.length} total
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {onReplyToFile && canReview && (
                      <button
                        type="button"
                        onClick={() => openInlineReply(groupReplyKey)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                          isReplyingGroup
                            ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        <CornerDownRight className="w-3.5 h-3.5" />
                        Add note
                      </button>
                    )}
                    {canReview && group.openIds.length > 0 && (
                      <button
                        type="button"
                        disabled={resolvingFileId === group.fileId}
                        onClick={() =>
                          void handleResolveAll(group.fileId, group.fileName, group.openIds)
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        {resolvingFileId === group.fileId
                          ? 'Resolving…'
                          : `Resolve all (${group.openIds.length})`}
                      </button>
                    )}
                  </div>
                </header>
                <div className="divide-y divide-[var(--border)]">
                  {group.comments.map((comment) => renderCommentRow(comment, true))}
                </div>
                {isReplyingGroup && renderInlineComposer(group.fileId, group.fileName)}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)]">
          {sortedFiltered.map((comment) => renderCommentRow(comment, false))}
        </div>
      )}
    </div>
  );
}
