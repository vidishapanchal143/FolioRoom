import { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Palette,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  APPROVAL_MODE_META,
  formatDateTime,
  formatRelativeTime,
  MILESTONE_STATUS_META,
  resolveEffectiveStatus,
  SIGNOFF_META,
  STATUS_META,
} from '../lib/classify';
import { listRoomSignoffs } from '../lib/firebase';
import {
  deletePdfBrandPreset,
  exportDeliverablesCsv,
  exportReportPdf,
  exportSignoffsCsv,
  getDefaultPdfCustomization,
  loadPdfBrandPresets,
  loadPdfCustomization,
  PDF_ACCENT_THEMES,
  savePdfBrandPreset,
  savePdfCustomization,
  type PdfAccentThemeId,
  type PdfBrandPreset,
  type PdfCustomization,
  type PdfPageOrientation,
  type PdfPageSize,
  type PdfReportStyle,
  type ReportExportData,
} from '../lib/reportExport';
import type {
  AuditEvent,
  DealRoom,
  DeliverableSignoff,
  DriveItem,
  FileMeta,
  Milestone,
  ReviewComment,
  RoomMember,
} from '../types';

interface RoomReportModalProps {
  open: boolean;
  room: DealRoom | null;
  items: DriveItem[];
  allRoomFiles?: DriveItem[];
  roomFilesLoading?: boolean;
  fileMeta: Record<string, FileMeta>;
  milestones: Milestone[];
  comments: ReviewComment[];
  members: RoomMember[];
  auditEvents?: AuditEvent[];
  viewCounts: Record<string, number>;
  lastVisitByEmail: Record<string, Date>;
  onLoadRoomFiles?: () => Promise<void>;
  onClose: () => void;
  onToast: (tone: 'info' | 'success' | 'error', text: string) => void;
}

type ReportScope = 'folder' | 'room';
type ReportTab = 'export' | 'customize';

export function RoomReportModal({
  open,
  room,
  items,
  allRoomFiles = [],
  roomFilesLoading = false,
  fileMeta,
  milestones,
  comments,
  members,
  auditEvents = [],
  viewCounts,
  lastVisitByEmail,
  onLoadRoomFiles,
  onClose,
  onToast,
}: RoomReportModalProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>('export');
  const [scope, setScope] = useState<ReportScope>('folder');
  const [copied, setCopied] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [signoffsLoading, setSignoffsLoading] = useState(false);
  const [signoffsByFile, setSignoffsByFile] = useState<Record<string, DeliverableSignoff[]>>({});
  const [includeMilestones, setIncludeMilestones] = useState(true);
  const [includeSignoffs, setIncludeSignoffs] = useState(true);
  const [includeMembers, setIncludeMembers] = useState(true);
  const [includeComments, setIncludeComments] = useState(true);
  const [includeAuditSummary, setIncludeAuditSummary] = useState(true);
  const [pdfPrefs, setPdfPrefs] = useState<PdfCustomization | null>(null);
  const [logoPreviewError, setLogoPreviewError] = useState(false);
  const [brandPresets, setBrandPresets] = useState<PdfBrandPreset[]>([]);
  const [presetNameInput, setPresetNameInput] = useState('');

  const roomId = room?.id ?? null;

  useEffect(() => {
    if (!open || !room) return;
    setPdfPrefs(loadPdfCustomization(room));
    setBrandPresets(loadPdfBrandPresets());
    setPresetNameInput('');
    setLogoPreviewError(false);
    setActiveTab('export');
  }, [open, roomId]); // eslint-disable-line react-hooks/exhaustive-deps

  const updatePdfPref = <K extends keyof PdfCustomization>(
    key: K,
    value: PdfCustomization[K]
  ) => {
    if (!room) return;
    if (key === 'logoUrl') setLogoPreviewError(false);
    setPdfPrefs((prev) => {
      const base = prev ?? getDefaultPdfCustomization(room);
      const next = { ...base, [key]: value };
      savePdfCustomization(room.id, next);
      return next;
    });
  };

  const handleResetPdfPrefs = () => {
    if (!room) return;
    const defaults = getDefaultPdfCustomization(room);
    setPdfPrefs(defaults);
    setLogoPreviewError(false);
    savePdfCustomization(room.id, defaults);
    onToast('info', 'Reset PDF branding and layout to defaults.');
  };

  const handleSavePreset = () => {
    if (!room) return;
    const name = presetNameInput.trim();
    if (!name) return;
    const base = pdfPrefs ?? getDefaultPdfCustomization(room);
    const updated = savePdfBrandPreset(name, base);
    setBrandPresets(updated);
    setPresetNameInput('');
    onToast('success', `Saved PDF brand preset "${name}" for all rooms.`);
  };

  const handleApplyPreset = (preset: PdfBrandPreset) => {
    if (!room) return;
    setLogoPreviewError(false);
    setPdfPrefs((prev) => {
      const base = prev ?? getDefaultPdfCustomization(room);
      const next: PdfCustomization = {
        ...base,
        ...preset.style,
      };
      savePdfCustomization(room.id, next);
      return next;
    });
    onToast('success', `Applied "${preset.name}" to this room's report.`);
  };

  const handleDeletePreset = (preset: PdfBrandPreset) => {
    const updated = deletePdfBrandPreset(preset.id);
    setBrandPresets(updated);
    onToast('info', `Removed preset "${preset.name}".`);
  };

  const folderFiles = useMemo(
    () => items.filter((item) => item.category !== 'folder'),
    [items]
  );

  const roomFiles = useMemo(
    () => allRoomFiles.filter((item) => item.category !== 'folder'),
    [allRoomFiles]
  );

  const files = scope === 'room' && roomFiles.length > 0 ? roomFiles : folderFiles;
  const scopeLabel = scope === 'room' ? 'Entire room (all subfolders)' : 'Current folder';

  // Fetch individual reviewer signoffs across deliverables when modal opens or scope changes
  useEffect(() => {
    if (!open || !room) return;
    let cancelled = false;
    const candidateIds = Array.from(
      new Set([...files.map((f) => f.id), ...Object.keys(fileMeta)])
    );
    if (candidateIds.length === 0) {
      setSignoffsByFile({});
      return;
    }
    setSignoffsLoading(true);
    void listRoomSignoffs(room.id, candidateIds)
      .then((map) => {
        if (!cancelled) setSignoffsByFile(map);
      })
      .catch(() => {
        if (!cancelled) setSignoffsByFile({});
      })
      .finally(() => {
        if (!cancelled) setSignoffsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, room, files, fileMeta]);

  const handleSelectScope = (nextScope: ReportScope) => {
    setScope(nextScope);
    if (nextScope === 'room' && roomFiles.length === 0 && onLoadRoomFiles) {
      void onLoadRoomFiles();
    }
  };

  const openNotesByFile = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of comments) {
      if (c.status === 'open') {
        map[c.fileId] = (map[c.fileId] ?? 0) + 1;
      }
    }
    return map;
  }, [comments]);

  const fileNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of files) map.set(f.id, f.name);
    for (const f of folderFiles) map.set(f.id, f.name);
    return map;
  }, [files, folderFiles]);

  const flattenedSignoffs = useMemo(() => {
    const list: Array<DeliverableSignoff & { fileName: string }> = [];
    for (const file of files) {
      for (const s of signoffsByFile[file.id] ?? []) {
        list.push({ ...s, fileName: file.name });
      }
    }
    return list.sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
  }, [files, signoffsByFile]);

  const summary = useMemo(() => {
    if (!room) {
      return {
        approved: 0,
        inReview: 0,
        changesRequested: 0,
        draft: 0,
        openNotes: 0,
        completedMilestones: 0,
        totalViews: 0,
        signoffCount: 0,
      };
    }
    let approved = 0;
    let inReview = 0;
    let changesRequested = 0;
    let draft = 0;
    let totalViews = 0;
    for (const file of files) {
      const s = resolveEffectiveStatus(file.id, fileMeta);
      if (s === 'approved') approved += 1;
      else if (s === 'in_review') inReview += 1;
      else if (s === 'changes_requested') changesRequested += 1;
      else draft += 1;
      totalViews += viewCounts[file.id] ?? 0;
    }
    return {
      approved,
      inReview,
      changesRequested,
      draft,
      openNotes: comments.filter((c) => c.status === 'open').length,
      completedMilestones: milestones.filter((m) => m.status === 'completed').length,
      totalViews,
      signoffCount: flattenedSignoffs.length,
    };
  }, [room, files, fileMeta, comments, milestones, viewCounts, flattenedSignoffs]);

  if (!open || !room) return null;

  const currentPrefs = pdfPrefs ?? getDefaultPdfCustomization(room);
  const generatedLabel = formatDateTime(new Date());

  const reportData: ReportExportData = {
    room,
    scopeLabel,
    files,
    fileMeta,
    milestones,
    comments,
    members,
    signoffsByFile,
    auditEvents,
    viewCounts,
    lastVisitByEmail,
  };

  const buildPlainTextDigest = (): string => {
    const lines: string[] = [
      `${currentPrefs.eyebrowLabel || room.clientName} — ${currentPrefs.reportTitle || room.title}`,
      `Review & signoff report · ${scopeLabel} · ${generatedLabel}`,
      `Approval mode: ${APPROVAL_MODE_META[room.approvalMode].label}`,
      '',
      'Summary',
      `- Approved deliverables: ${summary.approved}`,
      `- In review: ${summary.inReview}`,
      `- Changes requested: ${summary.changesRequested}`,
      `- Draft: ${summary.draft}`,
      `- Recorded reviewer signoffs: ${summary.signoffCount}`,
      `- Open review notes: ${summary.openNotes}`,
      `- Milestones completed: ${summary.completedMilestones}/${milestones.length}`,
      `- Recorded deliverable views: ${summary.totalViews}`,
    ];

    if (milestones.length > 0) {
      lines.push('', 'Milestones');
      for (const m of milestones) {
        lines.push(
          `- [${MILESTONE_STATUS_META[m.status].label}] ${m.title}${
            m.dueDate ? ` (Due ${m.dueDate})` : ''
          }`
        );
      }
    }

    const needsAttention = files.filter((f) => {
      const s = resolveEffectiveStatus(f.id, fileMeta);
      return s === 'in_review' || s === 'changes_requested';
    });
    if (needsAttention.length > 0) {
      lines.push('', 'Awaiting Review / Action');
      for (const f of needsAttention) {
        const s = STATUS_META[resolveEffectiveStatus(f.id, fileMeta)].label;
        const openN = openNotesByFile[f.id] ?? 0;
        const views = viewCounts[f.id] ?? 0;
        lines.push(
          `- ${f.name} — ${s} · ${views} view${views === 1 ? '' : 's'}${
            openN > 0 ? ` · ${openN} open note${openN === 1 ? '' : 's'}` : ''
          }`
        );
      }
    }

    if (flattenedSignoffs.length > 0) {
      lines.push('', 'Reviewer Signoffs');
      for (const s of flattenedSignoffs.slice(0, 20)) {
        lines.push(
          `- ${fileNameById.get(s.fileId) ?? s.fileName}: ${s.reviewerName || s.reviewerEmail} — ${
            SIGNOFF_META[s.decision].label
          }${s.note ? ` ("${s.note}")` : ''}`
        );
      }
    }

    const approvedFiles = files.filter(
      (f) => resolveEffectiveStatus(f.id, fileMeta) === 'approved'
    );
    if (approvedFiles.length > 0) {
      lines.push('', 'Approved Deliverables');
      for (const f of approvedFiles) {
        const by = fileMeta[f.id]?.lastStatusBy;
        lines.push(`- ${f.name}${by ? ` (approved by ${by})` : ''}`);
      }
    }

    if (members.length > 0) {
      lines.push('', 'Stakeholder Visits');
      for (const member of members) {
        const visited = lastVisitByEmail[member.email.toLowerCase()];
        lines.push(
          `- ${member.displayName || member.email} (${member.role}): ${
            visited ? `Last visited ${formatDateTime(visited)}` : 'Not visited yet'
          }`
        );
      }
    }

    return lines.join('\n');
  };

  const handleCopyDigest = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextDigest());
      setCopied(true);
      onToast('success', 'Copied client status digest to clipboard.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onToast('error', 'Could not access clipboard.');
    }
  };

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    try {
      const result = await exportReportPdf(reportData, {
        includeMilestones,
        includeSignoffs,
        includeMembers,
        includeComments,
        includeAuditSummary,
        customization: currentPrefs,
      });
      if (currentPrefs.logoUrl.trim() && !result.logoLoaded) {
        onToast(
          'info',
          'Downloaded PDF report (the logo URL blocked cross-origin embedding, so text header was used).'
        );
      } else {
        onToast('success', 'Downloaded customized PDF review & signoff report.');
      }
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not generate PDF report.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadSummaryCsv = () => {
    const count = exportDeliverablesCsv(reportData);
    onToast(
      'success',
      `Exported ${count} deliverable${count === 1 ? '' : 's'} to CSV review summary.`
    );
  };

  const handleDownloadSignoffsCsv = () => {
    const count = exportSignoffsCsv(reportData);
    if (count === 0) {
      onToast('info', 'No reviewer signoffs or pending reviewers found in this scope.');
      return;
    }
    onToast(
      'success',
      `Exported ${count} signoff record${count === 1 ? '' : 's'} to CSV.`
    );
  };

  const busy = exportingPdf || roomFilesLoading || signoffsLoading;
  const previewAccent =
    currentPrefs.templateStyle === 'minimal' ? '#1e222a' : currentPrefs.accentHex;
  const previewProgress =
    milestones.length > 0
      ? Math.round((summary.completedMilestones / milestones.length) * 100)
      : files.length > 0
        ? Math.round((summary.approved / files.length) * 100)
        : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-4 pb-0 border-b border-[var(--border)]">
          <div className="flex items-start justify-between gap-4 pb-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--muted)] truncate">
                {room.clientName} · {room.title}
              </p>
              <h2 className="font-display text-2xl font-medium text-[var(--foreground)] mt-0.5">
                Review &amp; signoff report
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              aria-label="Close report modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Modal Tabs */}
          <div className="flex items-center gap-5 -mb-px text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className={`pb-2.5 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'export'
                  ? 'border-[var(--accent)] text-[var(--foreground)]'
                  : 'border-transparent text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              Export &amp; preview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('customize')}
              className={`pb-2.5 border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'customize'
                  ? 'border-[var(--accent)] text-[var(--foreground)]'
                  : 'border-transparent text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              PDF branding &amp; layout
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {activeTab === 'export' ? (
            <>
              {/* Scope Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => handleSelectScope('folder')}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                      scope === 'folder'
                        ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    Current folder ({folderFiles.length})
                  </button>
                  {onLoadRoomFiles && (
                    <button
                      type="button"
                      onClick={() => handleSelectScope('room')}
                      className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                        scope === 'room'
                          ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                          : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {roomFilesLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                      Entire room{roomFiles.length > 0 ? ` (${roomFiles.length})` : ''}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('customize')}
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/15"
                    style={{ backgroundColor: previewAccent }}
                  />
                  <span className="capitalize">{currentPrefs.templateStyle}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{currentPrefs.orientation}</span>
                  <span aria-hidden="true">·</span>
                  <span className="uppercase">{currentPrefs.pageSize}</span>
                </button>
              </div>

              {/* Summary KPI strip */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 pb-5 border-b border-[var(--border)]">
                <div>
                  <p className="text-[11px] text-[var(--muted)]">Approved</p>
                  <p className="font-display text-xl font-medium text-emerald-700 dark:text-emerald-400 font-mono-tabular">
                    {summary.approved}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--muted)]">In review</p>
                  <p className="font-display text-xl font-medium text-amber-700 dark:text-amber-400 font-mono-tabular">
                    {summary.inReview}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--muted)]">Changes</p>
                  <p className="font-display text-xl font-medium text-red-700 dark:text-red-400 font-mono-tabular">
                    {summary.changesRequested}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--muted)]">Signoffs</p>
                  <p className="font-display text-xl font-medium text-[var(--accent)] font-mono-tabular">
                    {summary.signoffCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--muted)]">Open notes</p>
                  <p className="font-display text-xl font-medium text-[var(--foreground)] font-mono-tabular">
                    {summary.openNotes}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--muted)]">Milestones</p>
                  <p className="font-display text-xl font-medium text-[var(--foreground)] font-mono-tabular">
                    {summary.completedMilestones}/{milestones.length}
                  </p>
                </div>
              </div>

              {/* Primary Download Actions */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownloadPdf()}
                    className="p-4 rounded-xl border border-transparent text-white hover:opacity-95 disabled:opacity-60 transition-opacity text-left cursor-pointer space-y-1.5"
                    style={{ backgroundColor: previewAccent }}
                  >
                    <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                      <span className="inline-flex items-center gap-2">
                        {exportingPdf ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        Download PDF report
                      </span>
                      <span className="text-[11px] font-mono opacity-80">.pdf</span>
                    </div>
                    <p className="text-xs text-white/85 leading-relaxed">
                      Formatted {currentPrefs.templateStyle} report in {currentPrefs.orientation}{' '}
                      {currentPrefs.pageSize.toUpperCase()} layout.
                    </p>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={roomFilesLoading}
                      onClick={handleDownloadSummaryCsv}
                      className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:border-[var(--accent)] hover:bg-[var(--surface-subtle)]/60 disabled:opacity-60 transition-colors text-left cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span>Summary CSV</span>
                      </div>
                      <p className="text-[11px] text-[var(--muted)] leading-snug">
                        Deliverables, statuses, counts &amp; notes.
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDownloadSignoffsCsv}
                      className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:border-[var(--accent)] hover:bg-[var(--surface-subtle)]/60 disabled:opacity-60 transition-colors text-left cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                        <span>Signoffs CSV</span>
                      </div>
                      <p className="text-[11px] text-[var(--muted)] leading-snug">
                        One row per reviewer decision &amp; pending.
                      </p>
                    </button>
                  </div>
                </div>

                {/* PDF Section Checkboxes */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--foreground-secondary)] pt-1">
                  <span className="text-[11px] font-medium text-[var(--muted)]">
                    Include in PDF:
                  </span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeMilestones}
                      onChange={(e) => setIncludeMilestones(e.target.checked)}
                      className="rounded border-[var(--border)] accent-[var(--accent)]"
                    />
                    <span>Milestones</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeSignoffs}
                      onChange={(e) => setIncludeSignoffs(e.target.checked)}
                      className="rounded border-[var(--border)] accent-[var(--accent)]"
                    />
                    <span>Reviewer signoffs</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeMembers}
                      onChange={(e) => setIncludeMembers(e.target.checked)}
                      className="rounded border-[var(--border)] accent-[var(--accent)]"
                    />
                    <span>Collaborator visits</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeComments}
                      onChange={(e) => setIncludeComments(e.target.checked)}
                      className="rounded border-[var(--border)] accent-[var(--accent)]"
                    />
                    <span>Review notes</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeAuditSummary}
                      onChange={(e) => setIncludeAuditSummary(e.target.checked)}
                      className="rounded border-[var(--border)] accent-[var(--accent)]"
                    />
                    <span>
                      Audit summary{auditEvents.length > 0 ? ` (${auditEvents.length})` : ''}
                    </span>
                  </label>
                </div>
              </div>

              {/* Individual Reviewer Signoffs Preview */}
              {flattenedSignoffs.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                      Recorded reviewer signoffs ({flattenedSignoffs.length})
                    </h3>
                    <button
                      type="button"
                      onClick={handleDownloadSignoffsCsv}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      Export CSV
                    </button>
                  </div>
                  <div className="rounded-lg border border-[var(--border)] divide-y divide-[var(--border)] max-h-44 overflow-y-auto">
                    {flattenedSignoffs.slice(0, 25).map((s) => (
                      <div
                        key={`${s.fileId}-${s.id}`}
                        className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--foreground)] truncate">
                            {s.fileName}
                          </p>
                          <p className="text-[var(--muted)] truncate">
                            {s.reviewerName || s.reviewerEmail}
                            {s.note ? ` · “${s.note}”` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`font-medium ${SIGNOFF_META[s.decision].textClass}`}>
                            {SIGNOFF_META[s.decision].label}
                          </p>
                          {s.updatedAt && (
                            <p className="text-[11px] font-mono-tabular text-[var(--muted)]">
                              {formatRelativeTime(s.updatedAt)}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Collaborator Visit Summary */}
              {members.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                    Collaborator engagement
                  </h3>
                  <div className="rounded-lg border border-[var(--border)] divide-y divide-[var(--border)]">
                    {members.map((member) => {
                      const visited = lastVisitByEmail[member.email.toLowerCase()];
                      return (
                        <div
                          key={member.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-[var(--foreground)]">
                              {member.displayName || member.email}
                            </span>
                            <span className="text-[var(--muted)] ml-2">{member.role}</span>
                          </div>
                          <span className="font-mono-tabular text-[var(--muted)] whitespace-nowrap shrink-0">
                            {visited ? `Visited ${formatRelativeTime(visited)}` : 'Not visited yet'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Digest Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Plain-text digest
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleCopyDigest()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copied ? 'Copied' : 'Copy text digest'}
                  </button>
                </div>
                <pre className="p-4 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]/70 text-xs text-[var(--foreground-secondary)] font-mono whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto">
                  {buildPlainTextDigest()}
                </pre>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              {/* Live Mini Page Preview */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    Live header &amp; layout preview
                  </span>
                  <button
                    type="button"
                    onClick={handleResetPdfPrefs}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset defaults
                  </button>
                </div>

                <div
                  className={`mx-auto rounded-md border border-slate-200 bg-white text-[#16181d] shadow-sm overflow-hidden transition-all ${
                    currentPrefs.orientation === 'landscape' ? 'max-w-full' : 'max-w-[440px]'
                  }`}
                >
                  {currentPrefs.templateStyle !== 'minimal' && (
                    <div className="h-1.5 w-full" style={{ backgroundColor: previewAccent }} />
                  )}
                  <div
                    className={`px-4 ${currentPrefs.templateStyle === 'compact' ? 'py-2.5' : 'py-3.5'}`}
                    style={
                      currentPrefs.templateStyle === 'executive' && currentPrefs.showHeaderBanner
                        ? { backgroundColor: `${previewAccent}12` }
                        : undefined
                    }
                  >
                    {currentPrefs.templateStyle === 'minimal' && (
                      <div className="h-[1.5px] bg-[#1e222a] mb-2.5" />
                    )}
                    <div className="flex items-start gap-3">
                      {currentPrefs.logoUrl.trim() && !logoPreviewError && (
                        <img
                          src={currentPrefs.logoUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={() => setLogoPreviewError(true)}
                          className="w-8 h-8 object-contain rounded border border-slate-200 bg-white shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-[8px] tracking-wider uppercase">
                          <span className="font-bold truncate" style={{ color: previewAccent }}>
                            {currentPrefs.eyebrowLabel || room.clientName}
                          </span>
                          <span className="text-slate-500 shrink-0">
                            {currentPrefs.preparedBy.trim()
                              ? `Prepared by ${currentPrefs.preparedBy.trim()}`
                              : 'Review & Signoff Report'}
                          </span>
                        </div>
                        <p
                          className={`font-semibold text-[#16181d] truncate mt-0.5 ${
                            currentPrefs.templateStyle === 'minimal' ? 'font-serif text-base' : 'text-sm'
                          }`}
                        >
                          {currentPrefs.reportTitle || room.title}
                        </p>
                        <p className="text-[8px] text-slate-500 mt-0.5 truncate">
                          {currentPrefs.pageSize.toUpperCase()} · {currentPrefs.orientation} ·{' '}
                          {currentPrefs.templateStyle}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 py-2.5 space-y-2">
                    {currentPrefs.introNote.trim() && (
                      <p className="text-[9px] text-slate-600 line-clamp-2 leading-snug">
                        {currentPrefs.introNote}
                      </p>
                    )}

                    {currentPrefs.showKpiStrip && (
                      <div
                        className={`grid grid-cols-6 gap-1 px-2 py-1.5 text-[7px] ${
                          currentPrefs.templateStyle === 'minimal'
                            ? 'border-y border-slate-200'
                            : 'rounded bg-slate-50 border border-slate-200'
                        }`}
                      >
                        <div>
                          <div className="text-slate-500">APPR.</div>
                          <div className="font-semibold text-emerald-700 text-[10px]">
                            {summary.approved}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">REV.</div>
                          <div className="font-semibold text-amber-700 text-[10px]">
                            {summary.inReview}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">CHG.</div>
                          <div className="font-semibold text-red-700 text-[10px]">
                            {summary.changesRequested}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">DRF.</div>
                          <div className="font-semibold text-slate-600 text-[10px]">
                            {summary.draft}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">NOTES</div>
                          <div className="font-semibold text-slate-900 text-[10px]">
                            {summary.openNotes}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">SIGN.</div>
                          <div
                            className="font-semibold text-[10px]"
                            style={{ color: previewAccent }}
                          >
                            {summary.signoffCount}
                          </div>
                        </div>
                      </div>
                    )}

                    {currentPrefs.showProgressBar && (
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[7px] text-slate-500">
                          <span>Overall completion</span>
                          <span>{previewProgress}%</span>
                        </div>
                        <div className="h-1 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${previewProgress}%`,
                              backgroundColor: previewAccent,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-[7px] text-slate-500">
                      <span className="truncate">
                        {currentPrefs.showConfidentialFooter && currentPrefs.footerNote.trim()
                          ? currentPrefs.footerNote
                          : `${currentPrefs.eyebrowLabel || room.clientName} · ${
                              currentPrefs.reportTitle || room.title
                            }`}
                      </span>
                      <span className="shrink-0 ml-2">Page 1 of 1</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Saved Brand Presets (cross-room) */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]/40 p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--foreground)]">
                      Saved brand presets
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      Reuse theme, logo, footer &amp; layout across any deal room.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={presetNameInput}
                      onChange={(e) => setPresetNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSavePreset();
                        }
                      }}
                      placeholder="Preset name…"
                      aria-label="New PDF brand preset name"
                      className="w-36 px-2.5 py-1.5 text-xs rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={handleSavePreset}
                      disabled={!presetNameInput.trim()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </div>

                {brandPresets.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {brandPresets.map((preset) => {
                      const dotColor =
                        preset.style.templateStyle === 'minimal'
                          ? '#1e222a'
                          : preset.style.accentHex;
                      return (
                        <div
                          key={preset.id}
                          className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)] overflow-hidden text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => handleApplyPreset(preset)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                            title={`Apply ${preset.name} (${preset.style.templateStyle}, ${preset.style.orientation})`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: dotColor }}
                            />
                            <span className="max-w-[140px] truncate">{preset.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePreset(preset)}
                            className="px-1.5 py-1 border-l border-[var(--border)] text-[var(--muted)] hover:text-[var(--danger)] hover:bg-red-50/70 dark:hover:bg-red-950/30 cursor-pointer"
                            aria-label={`Delete preset ${preset.name}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Layout Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[var(--muted)]">
                    Template style
                  </label>
                  <select
                    value={currentPrefs.templateStyle}
                    onChange={(e) =>
                      updatePdfPref('templateStyle', e.target.value as PdfReportStyle)
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                  >
                    <option value="executive">Executive (tinted header)</option>
                    <option value="minimal">Minimal (editorial serif)</option>
                    <option value="compact">Compact (dense tables)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[var(--muted)]">
                    Orientation
                  </label>
                  <select
                    value={currentPrefs.orientation}
                    onChange={(e) =>
                      updatePdfPref('orientation', e.target.value as PdfPageOrientation)
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[var(--muted)]">
                    Page size
                  </label>
                  <select
                    value={currentPrefs.pageSize}
                    onChange={(e) => updatePdfPref('pageSize', e.target.value as PdfPageSize)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                  >
                    <option value="letter">US Letter (8.5 × 11 in)</option>
                    <option value="a4">A4 (210 × 297 mm)</option>
                  </select>
                </div>
              </div>

              {/* Accent Theme Selector */}
              <div className="space-y-2">
                <label className="block text-[11px] font-medium text-[var(--muted)]">
                  Accent theme
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PDF_ACCENT_THEMES.map((themeOption) => {
                    const active = currentPrefs.accentThemeId === themeOption.id;
                    return (
                      <button
                        key={themeOption.id}
                        type="button"
                        onClick={() => {
                          if (!room) return;
                          setPdfPrefs((prev) => {
                            const base = prev ?? getDefaultPdfCustomization(room);
                            const next: PdfCustomization = {
                              ...base,
                              accentThemeId: themeOption.id as PdfAccentThemeId,
                              accentHex: themeOption.accentHex,
                            };
                            savePdfCustomization(room.id, next);
                            return next;
                          });
                        }}
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--foreground)] bg-[var(--surface-subtle)]'
                            : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 shrink-0 mt-0.5"
                          style={{ backgroundColor: themeOption.accentHex }}
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-medium text-[var(--foreground)] truncate">
                            {themeOption.name}
                          </span>
                          <span className="block text-[10px] text-[var(--muted)] truncate">
                            {themeOption.description}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs text-[var(--muted)] cursor-pointer">
                    <input
                      type="color"
                      value={currentPrefs.accentHex}
                      onChange={(e) => {
                        if (!room) return;
                        const hex = e.target.value;
                        setPdfPrefs((prev) => {
                          const base = prev ?? getDefaultPdfCustomization(room);
                          const next: PdfCustomization = {
                            ...base,
                            accentThemeId: 'custom',
                            accentHex: hex,
                          };
                          savePdfCustomization(room.id, next);
                          return next;
                        });
                      }}
                      className="w-4 h-4 border-0 bg-transparent p-0 cursor-pointer"
                      aria-label="Custom accent color"
                    />
                    <span className="font-mono-tabular uppercase text-[var(--foreground)]">
                      {currentPrefs.accentHex}
                    </span>
                    <span className="text-[11px]">
                      {currentPrefs.accentThemeId === 'custom'
                        ? 'Custom accent'
                        : 'Pick custom color'}
                    </span>
                  </label>
                </div>
              </div>

              {/* Branding Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[var(--muted)]">
                    Report title
                  </label>
                  <input
                    type="text"
                    value={currentPrefs.reportTitle}
                    onChange={(e) => updatePdfPref('reportTitle', e.target.value)}
                    placeholder={room.title}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[var(--muted)]">
                    Client / header eyebrow
                  </label>
                  <input
                    type="text"
                    value={currentPrefs.eyebrowLabel}
                    onChange={(e) => updatePdfPref('eyebrowLabel', e.target.value)}
                    placeholder={room.clientName}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[var(--muted)]">
                    Prepared by (optional)
                  </label>
                  <input
                    type="text"
                    value={currentPrefs.preparedBy}
                    onChange={(e) => updatePdfPref('preparedBy', e.target.value)}
                    placeholder="e.g., Northstar Advisory"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[var(--muted)]">
                    Logo URL (optional)
                  </label>
                  <input
                    type="url"
                    value={currentPrefs.logoUrl}
                    onChange={(e) => updatePdfPref('logoUrl', e.target.value)}
                    placeholder="https://example.com/logo.png"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-[var(--muted)]">
                  Executive intro note
                </label>
                <textarea
                  rows={2}
                  value={currentPrefs.introNote}
                  onChange={(e) => updatePdfPref('introNote', e.target.value)}
                  placeholder="Optional summary paragraph printed at the top of page 1…"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-[var(--muted)]">
                  Footer / confidentiality note
                </label>
                <input
                  type="text"
                  value={currentPrefs.footerNote}
                  onChange={(e) => updatePdfPref('footerNote', e.target.value)}
                  placeholder={`Confidential — Prepared for ${room.clientName}`}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                />
              </div>

              {/* Structural Toggles */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--foreground-secondary)] pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={currentPrefs.showHeaderBanner}
                    onChange={(e) => updatePdfPref('showHeaderBanner', e.target.checked)}
                    className="rounded border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>Tinted header banner</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={currentPrefs.showKpiStrip}
                    onChange={(e) => updatePdfPref('showKpiStrip', e.target.checked)}
                    className="rounded border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>KPI summary strip</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={currentPrefs.showProgressBar}
                    onChange={(e) => updatePdfPref('showProgressBar', e.target.checked)}
                    className="rounded border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>Completion bar</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={currentPrefs.showConfidentialFooter}
                    onChange={(e) => updatePdfPref('showConfidentialFooter', e.target.checked)}
                    className="rounded border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>Custom footer note</span>
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setActiveTab('export')}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  Back to export
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  style={{ backgroundColor: previewAccent }}
                >
                  {exportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Download customized PDF
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
