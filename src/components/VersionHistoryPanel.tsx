import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns2,
  Download,
  ExternalLink,
  Eye,
  GitCompare,
  History,
  Loader2,
  Pin,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { formatDateTime, formatFileSize, formatRelativeTime } from '../lib/classify';
import {
  downloadDriveRevision,
  isRevisionTextDiffable,
  isRevisionVisuallyComparable,
  listFileRevisions,
  uploadDriveFileVersion,
} from '../lib/drive';
import type {
  ApprovalMode,
  DeliverableSignoff,
  DriveItem,
  DriveRevision,
  EffectiveRole,
  SignoffDecision,
} from '../types';
import { RevisionTextDiffModal } from './RevisionTextDiffModal';
import { VisualRevisionCompareModal } from './VisualRevisionCompareModal';

interface VersionHistoryPanelProps {
  item: DriveItem;
  token: string;
  lastReviewAt?: Date | null;
  lastReviewLabel?: string;
  canUploadVersion?: boolean;
  onVersionUploaded?: (updatedItem: DriveItem) => void;
  hasSavedRoom?: boolean;
  role?: EffectiveRole;
  approvalMode?: ApprovalMode;
  mySignoff?: DeliverableSignoff | null;
  onSaveSignoff?: (
    item: DriveItem,
    decision: SignoffDecision,
    note: string
  ) => Promise<void>;
  onAddComment?: (item: DriveItem, body: string) => Promise<void>;
}

function formatDurationDiff(ms: number): string {
  const absMs = Math.abs(ms);
  const totalSeconds = Math.floor(absMs / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) {
    const secs = totalSeconds % 60;
    return secs > 0 && totalMinutes < 10 ? `${totalMinutes}m ${secs}s` : `${totalMinutes}m`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (totalHours < 24) {
    return mins > 0 ? `${totalHours}h ${mins}m` : `${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

function formatSizeDelta(currentBytes: number, previousBytes: number): string {
  const delta = currentBytes - previousBytes;
  if (delta === 0) return 'Same size';
  const sign = delta > 0 ? '+' : '-';
  return `${sign}${formatFileSize(String(Math.abs(delta)))}`;
}

function getRevisionAuthor(rev: DriveRevision): string {
  return (
    rev.lastModifyingUser?.displayName ||
    rev.lastModifyingUser?.emailAddress ||
    'Google Drive collaborator'
  );
}

function getWorkspaceExportLink(rev: DriveRevision): { label: string; url: string } | null {
  if (!rev.exportLinks) return null;
  if (rev.exportLinks['application/pdf']) {
    return { label: 'PDF snapshot', url: rev.exportLinks['application/pdf'] };
  }
  const firstEntry = Object.entries(rev.exportLinks)[0];
  if (!firstEntry) return null;
  return { label: 'Open export', url: firstEntry[1] };
}

function isGoogleWorkspaceMime(mimeType: string): boolean {
  return mimeType.startsWith('application/vnd.google-apps.');
}

export function VersionHistoryPanel({
  item,
  token,
  lastReviewAt,
  lastReviewLabel,
  canUploadVersion = false,
  onVersionUploaded,
  hasSavedRoom = false,
  role = 'viewer',
  approvalMode = 'single_status',
  mySignoff = null,
  onSaveSignoff,
  onAddComment,
}: VersionHistoryPanelProps) {
  const [open, setOpen] = useState(false);
  const [revisions, setRevisions] = useState<DriveRevision[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [uploadingVersion, setUploadingVersion] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [visualCompareOpen, setVisualCompareOpen] = useState(false);
  const versionInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setOpen(false);
    setRevisions([]);
    setError(null);
    setDownloadError(null);
    setLoadedForId(null);
    setCompareIds([]);
    setDiffModalOpen(false);
    setVisualCompareOpen(false);
    setUploadingVersion(false);
    setUploadProgress(0);
  }, [item.id]);

  const fetchRevisions = async () => {
    setLoading(true);
    setError(null);
    setDownloadError(null);
    try {
      const list = await listFileRevisions(token, item.id);
      setRevisions(list);
      setLoadedForId(item.id);
      setCompareIds((prev) => prev.filter((id) => list.some((r) => r.id === id)));
    } catch {
      setError(
        'Version history is unavailable for this file type or your current Google Drive access level.'
      );
      setRevisions([]);
      setLoadedForId(item.id);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleOpen = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && loadedForId !== item.id) {
      void fetchRevisions();
    }
  };

  const handleToggleCompare = (revId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(revId)) {
        return prev.filter((id) => id !== revId);
      }
      if (prev.length >= 2) {
        return [prev[1], revId];
      }
      return [...prev, revId];
    });
  };

  const handleCompareLatestVsPrev = () => {
    if (revisions.length < 2) return;
    setCompareIds([revisions[1].id, revisions[0].id]);
  };

  const handleDownloadRevision = async (rev: DriveRevision, versionNumber: number) => {
    setDownloadingId(rev.id);
    setDownloadError(null);
    try {
      const baseName = rev.originalFilename || item.name;
      await downloadDriveRevision(token, item.id, rev.id, `v${versionNumber}-${baseName}`);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Could not download this revision.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleVersionFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingVersion(true);
    setUploadProgress(0);
    setDownloadError(null);
    try {
      const updatedItem = await uploadDriveFileVersion(token, item.id, file, setUploadProgress);
      onVersionUploaded?.(updatedItem);
      await fetchRevisions();
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Could not upload a new version.'
      );
    } finally {
      setUploadingVersion(false);
      setUploadProgress(0);
    }
  };

  const comparison = useMemo(() => {
    if (compareIds.length !== 2) return null;
    const idxA = revisions.findIndex((r) => r.id === compareIds[0]);
    const idxB = revisions.findIndex((r) => r.id === compareIds[1]);
    if (idxA === -1 || idxB === -1) return null;
    // Ensure older is left, newer is right (revisions array is newest first)
    const olderIdx = Math.max(idxA, idxB);
    const newerIdx = Math.min(idxA, idxB);
    const older = revisions[olderIdx];
    const newer = revisions[newerIdx];
    const olderVersion = revisions.length - olderIdx;
    const newerVersion = revisions.length - newerIdx;
    const olderTime = older.modifiedTime ? new Date(older.modifiedTime).getTime() : null;
    const newerTime = newer.modifiedTime ? new Date(newer.modifiedTime).getTime() : null;
    const timeDiffMs =
      olderTime !== null && newerTime !== null ? newerTime - olderTime : null;
    const olderSize = older.size ? Number(older.size) : null;
    const newerSize = newer.size ? Number(newer.size) : null;
    const sizeDelta =
      olderSize !== null && newerSize !== null && Number.isFinite(olderSize) && Number.isFinite(newerSize)
        ? newerSize - olderSize
        : null;
    const sizePct =
      sizeDelta !== null && olderSize && olderSize > 0
        ? Math.round((sizeDelta / olderSize) * 100)
        : null;
    return {
      older,
      newer,
      olderVersion,
      newerVersion,
      olderAuthor: getRevisionAuthor(older),
      newerAuthor: getRevisionAuthor(newer),
      timeDiffMs,
      sizeDelta,
      sizePct,
      sameAuthor: getRevisionAuthor(older) === getRevisionAuthor(newer),
    };
  }, [compareIds, revisions]);

  const timelineSummary = useMemo(() => {
    if (revisions.length === 0) return null;
    const newest = revisions[0];
    const oldest = revisions[revisions.length - 1];
    const newestTime = newest.modifiedTime ? new Date(newest.modifiedTime).getTime() : null;
    const oldestTime = oldest.modifiedTime ? new Date(oldest.modifiedTime).getTime() : null;
    const spanMs =
      newestTime !== null && oldestTime !== null && revisions.length > 1
        ? newestTime - oldestTime
        : null;
    const reviewMs = lastReviewAt ? lastReviewAt.getTime() : null;
    const updatedAfterReviewCount =
      reviewMs !== null
        ? revisions.filter(
            (r) => r.modifiedTime && new Date(r.modifiedTime).getTime() > reviewMs + 1000
          ).length
        : 0;
    return { spanMs, updatedAfterReviewCount };
  }, [revisions, lastReviewAt]);

  const canDownloadBinary = !isGoogleWorkspaceMime(item.mimeType);
  const canVisualCompare = useMemo(
    () => isRevisionVisuallyComparable(item, revisions),
    [item, revisions]
  );

  const openVisualCompareLatest = () => {
    if (revisions.length < 2) return;
    if (compareIds.length !== 2) {
      setCompareIds([revisions[1].id, revisions[0].id]);
    }
    setVisualCompareOpen(true);
  };

  return (
    <section className="border-b border-[var(--border)] pb-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggleOpen}
          aria-expanded={open}
          className="flex-1 flex items-center justify-between gap-2 text-left py-1 text-xs font-semibold text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-[var(--muted)]" />
            Version history
            {loadedForId === item.id && revisions.length > 0 && (
              <span className="font-mono-tabular font-normal text-[var(--muted)]">
                {revisions.length}
              </span>
            )}
            {timelineSummary && timelineSummary.updatedAfterReviewCount > 0 && (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                · Updated since review
              </span>
            )}
          </span>
          {open ? (
            <ChevronUp className="w-4 h-4 text-[var(--muted)]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[var(--muted)]" />
          )}
        </button>

        {open && (
          <div className="flex items-center gap-1.5 shrink-0">
            {canUploadVersion && canDownloadBinary && (
              <>
                <input
                  ref={versionInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => void handleVersionFileSelected(e)}
                />
                <button
                  type="button"
                  disabled={uploadingVersion}
                  onClick={() => versionInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border)] text-[11px] font-medium text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  title="Upload a new file revision in place (keeps sign-offs & comments attached)"
                >
                  {uploadingVersion ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Upload className="w-3 h-3" />
                  )}
                  {uploadingVersion ? `${uploadProgress}%` : 'Upload new version'}
                </button>
              </>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchRevisions()}
              className="p-1 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer"
              title="Refresh version history"
              aria-label="Refresh version history"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-3">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-[var(--muted)] py-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Loading Google Drive revisions…
            </div>
          ) : error ? (
            <p className="text-xs text-[var(--muted)] py-1 leading-relaxed">{error}</p>
          ) : revisions.length === 0 ? (
            <p className="text-xs text-[var(--muted)] py-1">
              No previous versions recorded for this file in Google Drive.
            </p>
          ) : (
            <>
              {/* Compact summary bar & quick compare */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tabular">
                  <span>
                    {revisions.length} revision{revisions.length === 1 ? '' : 's'}
                  </span>
                  {timelineSummary?.spanMs !== null && timelineSummary?.spanMs !== undefined && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Span {formatDurationDiff(timelineSummary.spanMs)}</span>
                    </>
                  )}
                  {timelineSummary && timelineSummary.updatedAfterReviewCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 dark:text-amber-400">
                        {timelineSummary.updatedAfterReviewCount} newer than{' '}
                        {lastReviewLabel || 'last review'}
                      </span>
                    </>
                  )}
                </div>

                {revisions.length >= 2 && (
                  <div className="flex items-center gap-2.5">
                    {canVisualCompare && (
                      <button
                        type="button"
                        onClick={openVisualCompareLatest}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Visual compare
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={
                        comparison ? () => setCompareIds([]) : handleCompareLatestVsPrev
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--foreground-secondary)] hover:text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      <GitCompare className="w-3 h-3" />
                      {comparison ? 'Clear diff' : 'Compare latest'}
                    </button>
                  </div>
                )}
              </div>

              {/* Selected Two-Revision Diff Panel */}
              {comparison ? (
                <div className="rounded-lg border border-[var(--accent)]/35 bg-[var(--surface-subtle)]/70 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--foreground)] font-mono-tabular">
                      <span>v{comparison.olderVersion}</span>
                      <ArrowRight className="w-3 h-3 text-[var(--muted)]" />
                      <span>v{comparison.newerVersion}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCompareIds([])}
                      className="text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                      aria-label="Close revision comparison"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div className="space-y-0.5">
                      <p className="text-[var(--muted)] font-mono-tabular">
                        v{comparison.olderVersion} · {formatDateTime(comparison.older.modifiedTime)}
                      </p>
                      <p className="text-[var(--foreground-secondary)] truncate">
                        {comparison.olderAuthor}
                        {comparison.older.size
                          ? ` · ${formatFileSize(comparison.older.size)}`
                          : ''}
                      </p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[var(--muted)] font-mono-tabular">
                        v{comparison.newerVersion} · {formatDateTime(comparison.newer.modifiedTime)}
                      </p>
                      <p className="text-[var(--foreground-secondary)] truncate">
                        {comparison.newerAuthor}
                        {comparison.newer.size
                          ? ` · ${formatFileSize(comparison.newer.size)}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-[var(--border)] text-[11px] font-mono-tabular">
                    {comparison.timeDiffMs !== null && (
                      <span className="inline-flex items-center gap-1 text-[var(--foreground)] font-medium">
                        <Clock className="w-3 h-3 text-[var(--accent)]" />
                        +{formatDurationDiff(comparison.timeDiffMs)} apart
                      </span>
                    )}
                    {comparison.sizeDelta !== null &&
                      comparison.older.size &&
                      comparison.newer.size && (
                        <span
                          className={
                            comparison.sizeDelta > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : comparison.sizeDelta < 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-[var(--muted)]'
                          }
                        >
                          {formatSizeDelta(
                            Number(comparison.newer.size),
                            Number(comparison.older.size)
                          )}
                          {comparison.sizePct !== null && comparison.sizeDelta !== 0
                            ? ` (${comparison.sizePct > 0 ? '+' : ''}${comparison.sizePct}%)`
                            : ''}
                        </span>
                      )}
                    <span className="text-[var(--muted)]">
                      {comparison.sameAuthor ? 'Same editor' : 'Different editors'}
                    </span>
                  </div>

                  {(() => {
                    const newerMs = comparison.newer.modifiedTime
                      ? new Date(comparison.newer.modifiedTime).getTime()
                      : null;
                    const isNewerAfterReview = Boolean(
                      lastReviewAt &&
                        newerMs !== null &&
                        newerMs > lastReviewAt.getTime() + 1000
                    );
                    return isNewerAfterReview ? (
                      <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-500/12 border border-amber-500/30 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        <Clock className="w-3 h-3" />
                        v{comparison.newerVersion} was uploaded after {lastReviewLabel || 'last review'}
                      </div>
                    ) : null;
                  })()}

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    {canVisualCompare && (
                      <button
                        type="button"
                        onClick={() => setVisualCompareOpen(true)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] text-white text-[11px] font-medium hover:opacity-95 transition-opacity cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Visual compare
                      </button>
                    )}

                    {(isRevisionTextDiffable(item, comparison.newer) ||
                      isRevisionTextDiffable(item, comparison.older)) && (
                      <button
                        type="button"
                        onClick={() => setDiffModalOpen(true)}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium transition-opacity cursor-pointer ${
                          canVisualCompare
                            ? 'border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)]'
                            : 'bg-[var(--accent)] text-white hover:opacity-95'
                        }`}
                      >
                        <Columns2 className="w-3.5 h-3.5" />
                        Side-by-side text diff
                      </button>
                    )}
                  </div>

                  {!canVisualCompare &&
                    !isRevisionTextDiffable(item, comparison.newer) &&
                    !isRevisionTextDiffable(item, comparison.older) && (
                      <p className="text-[11px] text-[var(--muted)] pt-1">
                        Inline diff is supported for images, PDFs, Google Docs/Slides/Sheets snapshots, Markdown, CSV, JSON, and code files.
                      </p>
                    )}
                </div>
              ) : compareIds.length === 1 ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-[var(--border-strong)] text-[11px] text-[var(--muted)]">
                  <span>Select one more revision to diff timestamps &amp; size.</span>
                  <button
                    type="button"
                    onClick={() => setCompareIds([])}
                    className="text-[var(--foreground)] hover:underline cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : null}

              {downloadError && (
                <div
                  role="alert"
                  className="flex items-start gap-1.5 text-[11px] text-red-700 dark:text-red-400 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-[var(--background)]"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{downloadError}</span>
                </div>
              )}

              {/* Revision Timeline */}
              <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--background)] max-h-72 overflow-y-auto">
                {revisions.map((rev, idx) => {
                  const versionNumber = revisions.length - idx;
                  const previousRev = revisions[idx + 1] ?? null;
                  const author = getRevisionAuthor(rev);
                  const currentMs = rev.modifiedTime ? new Date(rev.modifiedTime).getTime() : null;
                  const prevMs = previousRev?.modifiedTime
                    ? new Date(previousRev.modifiedTime).getTime()
                    : null;
                  const diffFromPrevMs =
                    currentMs !== null && prevMs !== null ? currentMs - prevMs : null;
                  const sizeDeltaStr =
                    rev.size && previousRev?.size
                      ? formatSizeDelta(Number(rev.size), Number(previousRev.size))
                      : null;
                  const isNewerThanReview = Boolean(
                    lastReviewAt &&
                      currentMs !== null &&
                      currentMs > lastReviewAt.getTime() + 1000
                  );
                  const isSelectedForCompare = compareIds.includes(rev.id);
                  const exportLink = getWorkspaceExportLink(rev);

                  return (
                    <div
                      key={rev.id}
                      className={`px-3.5 py-2.5 text-xs transition-colors ${
                        isSelectedForCompare ? 'bg-[var(--accent)]/6' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span className="font-mono-tabular font-semibold text-[var(--foreground)]">
                              v{versionNumber}
                            </span>
                            {idx === 0 && (
                              <span className="text-[11px] font-medium text-[var(--accent)]">
                                Current
                              </span>
                            )}
                            {rev.keepForever && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[11px] text-[var(--muted)]"
                                title="Pinned forever in Google Drive"
                              >
                                <Pin className="w-2.5 h-2.5" />
                                Kept
                              </span>
                            )}
                            {isNewerThanReview && (
                              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                · After review
                              </span>
                            )}
                            <span className="text-[var(--muted)]" aria-hidden="true">
                              ·
                            </span>
                            <span className="truncate text-[var(--foreground-secondary)]">
                              {author}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular text-[var(--muted)] mt-0.5">
                            <span>{formatDateTime(rev.modifiedTime)}</span>
                            {rev.modifiedTime && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{formatRelativeTime(rev.modifiedTime)}</span>
                              </>
                            )}
                          </div>

                          {(diffFromPrevMs !== null || sizeDeltaStr) && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular text-[var(--muted)] mt-1">
                              {diffFromPrevMs !== null && previousRev && (
                                <span className="text-[var(--foreground-secondary)]">
                                  +{formatDurationDiff(diffFromPrevMs)} after v
                                  {versionNumber - 1}
                                </span>
                              )}
                              {sizeDeltaStr && (
                                <>
                                  {diffFromPrevMs !== null && (
                                    <span aria-hidden="true">·</span>
                                  )}
                                  <span>{sizeDeltaStr}</span>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          {rev.size && (
                            <span className="font-mono-tabular text-[11px] text-[var(--muted)]">
                              {formatFileSize(rev.size)}
                            </span>
                          )}
                          <div className="flex items-center gap-2">
                            {revisions.length >= 2 && (
                              <button
                                type="button"
                                onClick={() => handleToggleCompare(rev.id)}
                                className={`text-[11px] font-medium cursor-pointer ${
                                  isSelectedForCompare
                                    ? 'text-[var(--accent)] underline'
                                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                                }`}
                                title="Select revision to compare timestamps"
                              >
                                {isSelectedForCompare ? 'Selected' : 'Diff'}
                              </button>
                            )}
                            {exportLink ? (
                              <a
                                href={exportLink.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)] hover:text-[var(--accent)]"
                                title={exportLink.label}
                                aria-label={`Open ${exportLink.label} for v${versionNumber}`}
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : canDownloadBinary ? (
                              <button
                                type="button"
                                disabled={downloadingId === rev.id}
                                onClick={() => void handleDownloadRevision(rev, versionNumber)}
                                className="inline-flex items-center text-[var(--muted)] hover:text-[var(--accent)] disabled:opacity-50 cursor-pointer"
                                title={`Download v${versionNumber}`}
                                aria-label={`Download v${versionNumber}`}
                              >
                                {downloadingId === rev.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Download className="w-3 h-3" />
                                )}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {comparison && (
        <RevisionTextDiffModal
          open={diffModalOpen}
          file={item}
          token={token}
          older={comparison.older}
          newer={comparison.newer}
          olderVersion={comparison.olderVersion}
          newerVersion={comparison.newerVersion}
          elapsedLabel={
            comparison.timeDiffMs !== null
              ? formatDurationDiff(comparison.timeDiffMs)
              : null
          }
          onClose={() => setDiffModalOpen(false)}
        />
      )}

      {revisions.length >= 2 && canVisualCompare && (
        <VisualRevisionCompareModal
          open={visualCompareOpen}
          file={item}
          token={token}
          revisions={revisions}
          initialOlderId={comparison ? comparison.older.id : revisions[1].id}
          initialNewerId={comparison ? comparison.newer.id : revisions[0].id}
          lastReviewAt={lastReviewAt}
          lastReviewLabel={lastReviewLabel}
          hasSavedRoom={hasSavedRoom}
          role={role}
          approvalMode={approvalMode}
          mySignoff={mySignoff}
          onSaveSignoff={onSaveSignoff}
          onAddComment={onAddComment}
          onClose={() => setVisualCompareOpen(false)}
        />
      )}
    </section>
  );
}
