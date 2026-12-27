import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  ExternalLink,
  Layers,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatDateTime, formatFileSize, SIGNOFF_META } from '../lib/classify';
import {
  fetchDriveRevisionVisual,
  type RevisionVisualKind,
} from '../lib/drive';
import {
  LIMITS,
  type ApprovalMode,
  type DeliverableSignoff,
  type DriveItem,
  type DriveRevision,
  type EffectiveRole,
  type SignoffDecision,
} from '../types';

export type VisualCompareMode = 'side-by-side' | 'split' | 'onion';

interface VisualRevisionCompareModalProps {
  open: boolean;
  file: DriveItem;
  token: string;
  revisions: DriveRevision[]; // newest first
  initialOlderId: string;
  initialNewerId: string;
  lastReviewAt?: Date | null;
  lastReviewLabel?: string;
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
  onClose: () => void;
}

interface LoadedVisual {
  objectUrl: string;
  kind: RevisionVisualKind;
  sourceLabel: string;
  sizeBytes: number;
}

interface RevisionAssetState {
  loading: boolean;
  error: string | null;
  asset: LoadedVisual | null;
}

function getRevisionAuthor(rev: DriveRevision): string {
  return (
    rev.lastModifyingUser?.displayName ||
    rev.lastModifyingUser?.emailAddress ||
    'Collaborator'
  );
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

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

const CHECKERBOARD_CLASS =
  'bg-[image:linear-gradient(45deg,rgba(128,128,128,0.09)_25%,transparent_25%),linear-gradient(-45deg,rgba(128,128,128,0.09)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,rgba(128,128,128,0.09)_75%),linear-gradient(-45deg,transparent_75%,rgba(128,128,128,0.09)_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0]';

export function VisualRevisionCompareModal({
  open,
  file,
  token,
  revisions,
  initialOlderId,
  initialNewerId,
  lastReviewAt,
  lastReviewLabel,
  hasSavedRoom = false,
  role = 'viewer',
  approvalMode = 'single_status',
  mySignoff = null,
  onSaveSignoff,
  onAddComment,
  onClose,
}: VisualRevisionCompareModalProps) {
  const [olderId, setOlderId] = useState(initialOlderId);
  const [newerId, setNewerId] = useState(initialNewerId);
  const [mode, setMode] = useState<VisualCompareMode>('side-by-side');

  // Split slider & onion-skin state
  const [splitPct, setSplitPct] = useState(50);
  const [onionOpacity, setOnionOpacity] = useState(50);
  const [diffBlend, setDiffBlend] = useState(false);

  // Synced zoom & pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const splitStageRef = useRef<HTMLDivElement | null>(null);
  const splitDraggingRef = useRef(false);

  // Natural image dimensions for resolution delta display
  const [olderDims, setOlderDims] = useState<{ w: number; h: number } | null>(null);
  const [newerDims, setNewerDims] = useState<{ w: number; h: number } | null>(null);

  // Cached object URLs for instant arrow-key stepping within modal session
  const assetCacheRef = useRef<Map<string, LoadedVisual>>(new Map());
  const [olderState, setOlderState] = useState<RevisionAssetState>({
    loading: false,
    error: null,
    asset: null,
  });
  const [newerState, setNewerState] = useState<RevisionAssetState>({
    loading: false,
    error: null,
    asset: null,
  });

  // Review note composer & approval action state
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [postingNote, setPostingNote] = useState(false);
  const [noteSentLabel, setNoteSentLabel] = useState<string | null>(null);

  const [decisionNote, setDecisionNote] = useState('');
  const [savingSignoff, setSavingSignoff] = useState(false);
  const [signoffFeedback, setSignoffFeedback] = useState<string | null>(null);

  const isOwner = role === 'owner';
  const canReview = role === 'owner' || role === 'reviewer';

  // Reset pair & view state when modal opens for a file
  useEffect(() => {
    if (!open) return;
    setOlderId(initialOlderId);
    setNewerId(initialNewerId);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSplitPct(50);
    setOnionOpacity(50);
    setDiffBlend(false);
    setNoteOpen(false);
    setNoteText('');
    setNoteSentLabel(null);
    setDecisionNote(mySignoff?.note ?? '');
    setSignoffFeedback(null);
    setOlderDims(null);
    setNewerDims(null);
  }, [open, initialOlderId, initialNewerId, file.id, mySignoff?.note]);

  // Clean up ALL cached object URLs when modal closes or file changes
  useEffect(() => {
    if (open) return;
    const cache = assetCacheRef.current;
    cache.forEach((entry) => URL.revokeObjectURL(entry.objectUrl));
    cache.clear();
  }, [open, file.id]);

  useEffect(() => {
    const cache = assetCacheRef.current;
    return () => {
      cache.forEach((entry) => URL.revokeObjectURL(entry.objectUrl));
      cache.clear();
    };
  }, []);

  // Resolve pair objects & version numbers (revisions array is newest first)
  const pair = useMemo(() => {
    const idxOlderRaw = revisions.findIndex((r) => r.id === olderId);
    const idxNewerRaw = revisions.findIndex((r) => r.id === newerId);
    if (idxOlderRaw === -1 || idxNewerRaw === -1 || idxOlderRaw === idxNewerRaw) {
      if (revisions.length < 2) return null;
      return {
        older: revisions[1],
        newer: revisions[0],
        olderIdx: 1,
        newerIdx: 0,
        olderVersion: revisions.length - 1,
        newerVersion: revisions.length,
      };
    }
    const olderIdx = Math.max(idxOlderRaw, idxNewerRaw);
    const newerIdx = Math.min(idxOlderRaw, idxNewerRaw);
    return {
      older: revisions[olderIdx],
      newer: revisions[newerIdx],
      olderIdx,
      newerIdx,
      olderVersion: revisions.length - olderIdx,
      newerVersion: revisions.length - newerIdx,
    };
  }, [revisions, olderId, newerId]);

  // Load visual blob for a single revision with session cache
  const loadRevisionIntoState = useCallback(
    (
      rev: DriveRevision,
      setState: React.Dispatch<React.SetStateAction<RevisionAssetState>>,
      signal: AbortSignal
    ) => {
      const cached = assetCacheRef.current.get(rev.id);
      if (cached) {
        setState({ loading: false, error: null, asset: cached });
        return;
      }
      setState({ loading: true, error: null, asset: null });
      fetchDriveRevisionVisual(token, file, rev, signal)
        .then((loaded) => {
          if (signal.aborted) {
            URL.revokeObjectURL(loaded.objectUrl);
            return;
          }
          assetCacheRef.current.set(rev.id, loaded);
          setState({ loading: false, error: null, asset: loaded });
        })
        .catch((err) => {
          if (signal.aborted) return;
          setState({
            loading: false,
            error:
              err instanceof Error
                ? err.message
                : 'Unable to load visual preview for this revision.',
            asset: null,
          });
        });
    },
    [token, file]
  );

  useEffect(() => {
    if (!open || !pair) return;
    const controller = new AbortController();
    setOlderDims(null);
    loadRevisionIntoState(pair.older, setOlderState, controller.signal);
    return () => controller.abort();
  }, [open, pair?.older.id, loadRevisionIntoState]);

  useEffect(() => {
    if (!open || !pair) return;
    const controller = new AbortController();
    setNewerDims(null);
    loadRevisionIntoState(pair.newer, setNewerState, controller.signal);
    return () => controller.abort();
  }, [open, pair?.newer.id, loadRevisionIntoState]);

  // Compute stepping capability across adjacent revision pairs
  // older direction = shift both indices +1 (towards end of newest-first array)
  // newer direction = shift both indices -1 (towards index 0)
  const canStepOlder = Boolean(pair && pair.olderIdx + 1 < revisions.length);
  const canStepNewer = Boolean(pair && pair.newerIdx - 1 >= 0);

  const stepPair = useCallback(
    (direction: 'older' | 'newer') => {
      if (!pair) return;
      const gap = pair.olderIdx - pair.newerIdx;
      if (direction === 'older') {
        const nextOlderIdx = Math.min(revisions.length - 1, pair.olderIdx + 1);
        const nextNewerIdx = Math.max(0, nextOlderIdx - gap);
        if (nextOlderIdx === pair.olderIdx) return;
        setOlderId(revisions[nextOlderIdx].id);
        setNewerId(revisions[nextNewerIdx].id);
      } else {
        const nextNewerIdx = Math.max(0, pair.newerIdx - 1);
        const nextOlderIdx = Math.min(revisions.length - 1, nextNewerIdx + gap);
        if (nextNewerIdx === pair.newerIdx) return;
        setOlderId(revisions[nextOlderIdx].id);
        setNewerId(revisions[nextNewerIdx].id);
      }
      setNoteSentLabel(null);
      setSignoffFeedback(null);
    },
    [pair, revisions]
  );

  const resetZoomPan = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const stepZoom = useCallback((direction: 'in' | 'out') => {
    setZoom((prev) => {
      if (direction === 'in') {
        const next = ZOOM_STEPS.find((s) => s > prev + 0.01);
        return next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
      }
      const lower = [...ZOOM_STEPS].reverse().find((s) => s < prev - 0.01);
      const next = lower ?? ZOOM_STEPS[0];
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  // Capture-phase keyboard handler so PreviewDrawer behind the modal does NOT close/switch
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
        return;
      }

      if (inInput) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (canStepOlder) stepPair('older');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (canStepNewer) stepPair('newer');
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        stepZoom('in');
      } else if (e.key === '-') {
        e.preventDefault();
        stepZoom('out');
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoomPan();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose, canStepOlder, canStepNewer, stepPair, stepZoom, resetZoomPan]);

  // Metadata delta calculations
  const metaDiff = useMemo(() => {
    if (!pair) return null;
    const olderTime = pair.older.modifiedTime ? new Date(pair.older.modifiedTime).getTime() : null;
    const newerTime = pair.newer.modifiedTime ? new Date(pair.newer.modifiedTime).getTime() : null;
    const timeDiffMs =
      olderTime !== null && newerTime !== null ? newerTime - olderTime : null;
    const olderSize = pair.older.size ? Number(pair.older.size) : null;
    const newerSize = pair.newer.size ? Number(pair.newer.size) : null;
    const sizeDelta =
      olderSize !== null &&
      newerSize !== null &&
      Number.isFinite(olderSize) &&
      Number.isFinite(newerSize)
        ? newerSize - olderSize
        : null;
    const reviewMs = lastReviewAt ? lastReviewAt.getTime() : null;
    const newerAfterReview = Boolean(
      reviewMs !== null && newerTime !== null && newerTime > reviewMs + 1000
    );
    const olderAfterReview = Boolean(
      reviewMs !== null && olderTime !== null && olderTime > reviewMs + 1000
    );
    return {
      olderTime,
      newerTime,
      timeDiffMs,
      olderSize,
      newerSize,
      sizeDelta,
      newerAfterReview,
      olderAfterReview,
    };
  }, [pair, lastReviewAt]);

  // Determine whether current loaded media are images (enables full zoom/pan + diff blend)
  const isPdfView =
    olderState.asset?.kind === 'pdf' ||
    newerState.asset?.kind === 'pdf' ||
    file.mimeType === 'application/pdf' ||
    file.mimeType.startsWith('application/vnd.google-apps.');

  // Synchronized pan pointer handlers
  const handlePanPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isPdfView || e.button !== 0 || zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    setIsPanning(true);
  };

  const handlePanPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    setPan({
      x: drag.originX + (e.clientX - drag.startX),
      y: drag.originY + (e.clientY - drag.startY),
    });
  };

  const handlePanPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    panDragRef.current = null;
    setIsPanning(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleWheelZoom = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (isPdfView) return;
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    stepZoom(e.deltaY < 0 ? 'in' : 'out');
  };

  const handleDoubleClickZoom = () => {
    if (isPdfView) return;
    if (zoom > 1) {
      resetZoomPan();
    } else {
      setZoom(2);
    }
  };

  // Split slider drag handling
  const updateSplitFromClientX = (clientX: number) => {
    const el = splitStageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(0, Math.min(100, Math.round(pct * 10) / 10)));
  };

  const handleSplitHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    splitDraggingRef.current = true;
    updateSplitFromClientX(e.clientX);
  };

  const handleSplitHandleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!splitDraggingRef.current) return;
    e.stopPropagation();
    updateSplitFromClientX(e.clientX);
  };

  const handleSplitHandleUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!splitDraggingRef.current) return;
    e.stopPropagation();
    splitDraggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePostPairNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!pair || !onAddComment || !canReview) return;
    const trimmed = noteText.trim();
    if (!trimmed) return;
    const prefix = `[v${pair.olderVersion} → v${pair.newerVersion}] `;
    const fullBody = `${prefix}${trimmed}`.slice(0, LIMITS.COMMENT_BODY_MAX);
    setPostingNote(true);
    try {
      await onAddComment(file, fullBody);
      setNoteText('');
      setNoteSentLabel(`Logged note for v${pair.olderVersion} → v${pair.newerVersion}`);
      setNoteOpen(false);
    } finally {
      setPostingNote(false);
    }
  };

  const handleDecision = async (decision: SignoffDecision) => {
    if (!onSaveSignoff || !canReview) return;
    setSavingSignoff(true);
    setSignoffFeedback(null);
    try {
      await onSaveSignoff(file, decision, decisionNote.trim());
      setSignoffFeedback(
        decision === 'approved'
          ? 'Marked Approved'
          : decision === 'changes_requested'
            ? 'Changes requested'
            : 'Approval recommended'
      );
    } finally {
      setSavingSignoff(false);
    }
  };

  const transformStyle = useMemo(
    () => ({
      transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
      transformOrigin: 'center center',
      transition: isPanning ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
    }),
    [pan.x, pan.y, zoom, isPanning]
  );

  const dimsChanged =
    olderDims &&
    newerDims &&
    (olderDims.w !== newerDims.w || olderDims.h !== newerDims.h);

  const renderAssetError = (label: string, rev: DriveRevision, message: string) => {
    const fallbackUrl = rev.exportLinks?.['application/pdf'] || file.webViewLink;
    return (
      <div className="flex flex-col items-center justify-center text-center gap-2.5 p-6 max-w-sm mx-auto">
        <div className="w-9 h-9 rounded-full border border-amber-500/30 bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
          <AlertCircle className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--foreground)]">{label}</p>
          <p className="text-xs text-[var(--muted)] leading-relaxed">{message}</p>
        </div>
        {fallbackUrl && (
          <a
            href={fallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent)] hover:underline"
          >
            <ExternalLink className="w-3 h-3" />
            Open in Drive
          </a>
        )}
      </div>
    );
  };

  const renderSingleMedia = (
    state: RevisionAssetState,
    label: string,
    rev: DriveRevision,
    onImageLoad?: (w: number, h: number) => void,
    extraClassName = ''
  ) => {
    if (state.loading) {
      return (
        <div className="flex flex-col items-center justify-center gap-2 text-xs text-[var(--muted)] p-6">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
          <span>Loading {label}…</span>
        </div>
      );
    }
    if (state.error || !state.asset) {
      return renderAssetError(
        label,
        rev,
        state.error || 'No visual preview is available for this revision.'
      );
    }
    if (state.asset.kind === 'pdf') {
      return (
        <iframe
          src={`${state.asset.objectUrl}#toolbar=0&navpanes=0`}
          title={`${file.name} ${label}`}
          className={`w-full h-full border-0 bg-white ${extraClassName}`}
        />
      );
    }
    return (
      <img
        src={state.asset.objectUrl}
        alt={`${file.name} ${label}`}
        draggable={false}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (onImageLoad && img.naturalWidth > 0) {
            onImageLoad(img.naturalWidth, img.naturalHeight);
          }
        }}
        style={transformStyle}
        className={`max-w-full max-h-full object-contain select-none will-change-transform ${extraClassName}`}
      />
    );
  };

  const modeTabs: Array<{ id: VisualCompareMode; label: string; icon: typeof Columns2 }> = [
    { id: 'side-by-side', label: 'Side-by-side', icon: Columns2 },
    { id: 'split', label: 'Split slider', icon: SlidersHorizontal },
    { id: 'onion', label: 'Onion-skin', icon: Layers },
  ];

  return (
    <AnimatePresence>
      {open && pair && (
        <motion.div
          key="visual-compare-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="fixed inset-0 z-[75] flex items-center justify-center p-2 sm:p-4 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`Visual revision comparison for ${file.name}`}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[1440px] h-[92vh] flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Bar */}
            <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3 shrink-0 bg-[var(--surface)]">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--foreground)] truncate max-w-[260px] sm:max-w-[360px]">
                      {file.name}
                    </h2>
                    {metaDiff?.newerAfterReview && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap">
                        <Clock className="w-3 h-3" />
                        Updated after {lastReviewLabel || 'last review'}
                      </span>
                    )}
                    {dimsChanged && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-mono-tabular font-medium bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/25 whitespace-nowrap">
                        {olderDims.w}×{olderDims.h} → {newerDims.w}×{newerDims.h}
                      </span>
                    )}
                  </div>

                  {/* Version selectors + arrow stepper */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-xs">
                    <div className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--background)] overflow-hidden">
                      <button
                        type="button"
                        disabled={!canStepOlder}
                        onClick={() => stepPair('older')}
                        className="p-1 text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] disabled:opacity-35 cursor-pointer"
                        title="Previous revision pair (←)"
                        aria-label="Previous revision pair"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canStepNewer}
                        onClick={() => stepPair('newer')}
                        className="p-1 border-l border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] disabled:opacity-35 cursor-pointer"
                        title="Next revision pair (→)"
                        aria-label="Next revision pair"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <select
                      aria-label="Older revision"
                      value={pair.older.id}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        if (nextId === pair.newer.id) return;
                        setOlderId(nextId);
                      }}
                      className="px-2 py-1 text-[11px] font-mono-tabular rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                    >
                      {revisions.map((rev, idx) => {
                        const vNum = revisions.length - idx;
                        return (
                          <option key={rev.id} value={rev.id} disabled={rev.id === pair.newer.id}>
                            v{vNum} · {formatDateTime(rev.modifiedTime)}
                          </option>
                        );
                      })}
                    </select>

                    <ArrowRight className="w-3 h-3 text-[var(--muted)] shrink-0" />

                    <select
                      aria-label="Newer revision"
                      value={pair.newer.id}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        if (nextId === pair.older.id) return;
                        setNewerId(nextId);
                      }}
                      className="px-2 py-1 text-[11px] font-mono-tabular rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                    >
                      {revisions.map((rev, idx) => {
                        const vNum = revisions.length - idx;
                        return (
                          <option key={rev.id} value={rev.id} disabled={rev.id === pair.older.id}>
                            v{vNum}
                            {idx === 0 ? ' (Current)' : ''} · {formatDateTime(rev.modifiedTime)}
                          </option>
                        );
                      })}
                    </select>

                    {metaDiff?.timeDiffMs !== null && metaDiff?.timeDiffMs !== undefined && (
                      <span className="hidden md:inline text-[11px] font-mono-tabular text-[var(--muted)] ml-1">
                        · +{formatDurationDiff(metaDiff.timeDiffMs)} apart
                      </span>
                    )}
                    {metaDiff &&
                      metaDiff.sizeDelta !== null &&
                      metaDiff.olderSize !== null &&
                      metaDiff.newerSize !== null && (
                        <span
                          className={`hidden lg:inline text-[11px] font-mono-tabular ${
                            metaDiff.sizeDelta > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : metaDiff.sizeDelta < 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-[var(--muted)]'
                          }`}
                        >
                          · {formatSizeDelta(metaDiff.newerSize, metaDiff.olderSize)}
                        </span>
                      )}
                  </div>
                </div>
              </div>

              {/* Mode Switcher + Close */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-xs">
                  {modeTabs.map((tab) => {
                    const Icon = tab.icon;
                    const active = mode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setMode(tab.id)}
                        className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                          active
                            ? 'text-[var(--foreground)]'
                            : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="visual-compare-mode-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-md bg-[var(--surface)] border border-[var(--border)] shadow-sm"
                          />
                        )}
                        <Icon className="w-3.5 h-3.5 relative z-10" />
                        <span className="relative z-10 hidden sm:inline">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  aria-label="Close visual comparison"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sub-Toolbar: Mode Controls + Synced Zoom/Pan */}
            <div className="px-4 py-2 border-b border-[var(--border)] bg-[var(--surface-subtle)]/50 flex flex-wrap items-center justify-between gap-3 text-[11px] shrink-0">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                {mode === 'split' && (
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--muted)] font-medium">Split</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={splitPct}
                      onChange={(e) => setSplitPct(Number(e.target.value))}
                      aria-label="Split slider position"
                      className="w-28 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="font-mono-tabular text-[var(--foreground)] w-9">
                      {Math.round(splitPct)}%
                    </span>
                    <div className="hidden sm:inline-flex items-center gap-1">
                      {[25, 50, 75].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setSplitPct(pct)}
                          className={`px-1.5 py-0.5 rounded border text-[10.5px] font-mono-tabular cursor-pointer ${
                            Math.round(splitPct) === pct
                              ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/8'
                              : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {mode === 'onion' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[var(--muted)] font-medium">
                      v{pair.olderVersion}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={onionOpacity}
                      onChange={(e) => setOnionOpacity(Number(e.target.value))}
                      aria-label="Onion-skin overlay opacity"
                      className="w-32 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="text-[var(--foreground)] font-medium">
                      v{pair.newerVersion}
                    </span>
                    <span className="font-mono-tabular text-[var(--muted)] w-9">
                      {onionOpacity}%
                    </span>
                    <div className="hidden sm:inline-flex items-center gap-1">
                      {[0, 50, 100].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setOnionOpacity(pct)}
                          className={`px-1.5 py-0.5 rounded border text-[10.5px] font-mono-tabular cursor-pointer ${
                            onionOpacity === pct
                              ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/8'
                              : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                    {!isPdfView && (
                      <button
                        type="button"
                        onClick={() => setDiffBlend((v) => !v)}
                        className={`px-2 py-0.5 rounded border font-medium cursor-pointer transition-colors ${
                          diffBlend
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                            : 'border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--background)]'
                        }`}
                        title="Highlight pixel differences between revisions"
                      >
                        Diff blend
                      </button>
                    )}
                  </div>
                )}

                {mode === 'side-by-side' && (
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <span>
                      <strong className="text-[var(--foreground)] font-mono-tabular">
                        v{pair.olderVersion}
                      </strong>{' '}
                      {getRevisionAuthor(pair.older)}
                    </span>
                    <span aria-hidden="true">→</span>
                    <span>
                      <strong className="text-[var(--foreground)] font-mono-tabular">
                        v{pair.newerVersion}
                      </strong>{' '}
                      {getRevisionAuthor(pair.newer)}
                    </span>
                  </div>
                )}

                {isPdfView && mode !== 'side-by-side' && (
                  <span className="text-amber-700 dark:text-amber-400">
                    Tip: switch to Side-by-side to scroll PDF pages independently.
                  </span>
                )}
              </div>

              {/* Synchronized Zoom & Pan Controls */}
              {!isPdfView ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="hidden md:inline text-[var(--muted)] mr-1">
                    Synced zoom
                  </span>
                  <button
                    type="button"
                    onClick={() => stepZoom('out')}
                    disabled={zoom <= ZOOM_STEPS[0]}
                    className="p-1 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-secondary)] hover:text-[var(--foreground)] disabled:opacity-35 cursor-pointer"
                    title="Zoom out (-)"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono-tabular text-[var(--foreground)] w-11 text-center font-medium">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => stepZoom('in')}
                    disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                    className="p-1 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-secondary)] hover:text-[var(--foreground)] disabled:opacity-35 cursor-pointer"
                    title="Zoom in (+)"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={resetZoomPan}
                    disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-secondary)] hover:text-[var(--foreground)] disabled:opacity-35 cursor-pointer"
                    title="Reset zoom and pan (0)"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Fit</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-[var(--muted)] shrink-0">
                  <Maximize2 className="w-3 h-3" />
                  <span>{olderState.asset?.sourceLabel || newerState.asset?.sourceLabel || 'PDF snapshot'}</span>
                </div>
              )}
            </div>

            {/* Comparison Stage */}
            <div className="flex-1 min-h-0 relative overflow-hidden bg-[var(--background)]">
              <AnimatePresence mode="wait">
                {mode === 'side-by-side' && (
                  <motion.div
                    key="stage-side-by-side"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className="w-full h-full grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border)]"
                  >
                    {/* Older Pane */}
                    <div className="flex flex-col min-h-0 min-w-0">
                      <div className="px-3.5 py-2 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-2 text-[11px] shrink-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-tabular font-semibold text-[var(--foreground)]">
                            v{pair.olderVersion}
                          </span>
                          <span className="text-[var(--muted)] truncate">
                            {getRevisionAuthor(pair.older)} · {formatDateTime(pair.older.modifiedTime)}
                          </span>
                          {olderDims && (
                            <span className="font-mono-tabular text-[var(--muted)] hidden sm:inline">
                              · {olderDims.w}×{olderDims.h}
                            </span>
                          )}
                        </div>
                        {olderState.asset && (
                          <a
                            href={olderState.asset.objectUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span className="hidden sm:inline">Open</span>
                          </a>
                        )}
                      </div>
                      <div
                        className={`flex-1 min-h-0 relative overflow-hidden flex items-center justify-center ${
                          isPdfView ? '' : CHECKERBOARD_CLASS
                        } ${!isPdfView && zoom > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
                        onPointerDown={handlePanPointerDown}
                        onPointerMove={handlePanPointerMove}
                        onPointerUp={handlePanPointerUp}
                        onPointerCancel={handlePanPointerUp}
                        onWheel={handleWheelZoom}
                        onDoubleClick={handleDoubleClickZoom}
                      >
                        {renderSingleMedia(
                          olderState,
                          `v${pair.olderVersion}`,
                          pair.older,
                          (w, h) => setOlderDims({ w, h })
                        )}
                      </div>
                    </div>

                    {/* Newer Pane */}
                    <div className="flex flex-col min-h-0 min-w-0">
                      <div className="px-3.5 py-2 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-2 text-[11px] shrink-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                            v{pair.newerVersion}
                          </span>
                          <span className="text-[var(--muted)] truncate">
                            {getRevisionAuthor(pair.newer)} · {formatDateTime(pair.newer.modifiedTime)}
                          </span>
                          {metaDiff?.newerAfterReview && (
                            <span className="text-amber-700 dark:text-amber-400 font-medium shrink-0">
                              · After review
                            </span>
                          )}
                          {newerDims && (
                            <span className="font-mono-tabular text-[var(--muted)] hidden sm:inline">
                              · {newerDims.w}×{newerDims.h}
                            </span>
                          )}
                        </div>
                        {newerState.asset && (
                          <a
                            href={newerState.asset.objectUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span className="hidden sm:inline">Open</span>
                          </a>
                        )}
                      </div>
                      <div
                        className={`flex-1 min-h-0 relative overflow-hidden flex items-center justify-center ${
                          isPdfView ? '' : CHECKERBOARD_CLASS
                        } ${!isPdfView && zoom > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
                        onPointerDown={handlePanPointerDown}
                        onPointerMove={handlePanPointerMove}
                        onPointerUp={handlePanPointerUp}
                        onPointerCancel={handlePanPointerUp}
                        onWheel={handleWheelZoom}
                        onDoubleClick={handleDoubleClickZoom}
                      >
                        {renderSingleMedia(
                          newerState,
                          `v${pair.newerVersion}`,
                          pair.newer,
                          (w, h) => setNewerDims({ w, h })
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}

                {mode === 'split' && (
                  <motion.div
                    key="stage-split"
                    ref={splitStageRef}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className={`w-full h-full relative overflow-hidden select-none ${
                      isPdfView ? 'bg-white' : CHECKERBOARD_CLASS
                    } ${!isPdfView && zoom > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
                    onPointerDown={handlePanPointerDown}
                    onPointerMove={handlePanPointerMove}
                    onPointerUp={handlePanPointerUp}
                    onPointerCancel={handlePanPointerUp}
                    onWheel={handleWheelZoom}
                    onDoubleClick={handleDoubleClickZoom}
                  >
                    {/* Base Layer: Newer revision (right side) */}
                    <div className="absolute inset-0 flex items-center justify-center">
                      {renderSingleMedia(
                        newerState,
                        `v${pair.newerVersion}`,
                        pair.newer,
                        (w, h) => setNewerDims({ w, h })
                      )}
                    </div>

                    {/* Top Layer: Older revision (left side, clipped by splitPct) */}
                    <div
                      className={`absolute inset-0 flex items-center justify-center pointer-events-none ${
                        isPdfView ? 'bg-white' : ''
                      }`}
                      style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                    >
                      {renderSingleMedia(
                        olderState,
                        `v${pair.olderVersion}`,
                        pair.older,
                        (w, h) => setOlderDims({ w, h })
                      )}
                    </div>

                    {/* Transparent shield for PDFs so iframe never eats divider drag */}
                    {isPdfView && (
                      <div
                        className="absolute inset-0 z-10 cursor-ew-resize"
                        onPointerDown={handleSplitHandleDown}
                        onPointerMove={handleSplitHandleMove}
                        onPointerUp={handleSplitHandleUp}
                        onPointerCancel={handleSplitHandleUp}
                      />
                    )}

                    {/* Floating Corner Labels */}
                    <div className="pointer-events-none absolute top-3 left-3 z-20 px-2.5 py-1 rounded-md bg-black/65 text-white text-[11px] font-mono-tabular backdrop-blur-sm">
                      v{pair.olderVersion} · Before
                    </div>
                    <div className="pointer-events-none absolute top-3 right-3 z-20 px-2.5 py-1 rounded-md bg-[var(--accent)]/90 text-white text-[11px] font-mono-tabular backdrop-blur-sm">
                      v{pair.newerVersion} · After
                      {metaDiff?.newerAfterReview ? ' ★' : ''}
                    </div>

                    {/* Draggable Divider Line & Handle */}
                    <div
                      role="slider"
                      tabIndex={0}
                      aria-label="Comparison split divider"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(splitPct)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft') {
                          e.stopPropagation();
                          setSplitPct((v) => Math.max(0, v - 5));
                        } else if (e.key === 'ArrowRight') {
                          e.stopPropagation();
                          setSplitPct((v) => Math.min(100, v + 5));
                        }
                      }}
                      onPointerDown={handleSplitHandleDown}
                      onPointerMove={handleSplitHandleMove}
                      onPointerUp={handleSplitHandleUp}
                      onPointerCancel={handleSplitHandleUp}
                      style={{ left: `${splitPct}%` }}
                      className="absolute top-0 bottom-0 z-30 -translate-x-1/2 w-8 flex items-center justify-center cursor-ew-resize focus:outline-none group"
                    >
                      <div className="w-[2px] h-full bg-white shadow-[0_0_8px_rgba(0,0,0,0.55)]" />
                      <div className="absolute w-8 h-8 rounded-full bg-white text-slate-900 shadow-lg border border-black/15 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)] transition-transform group-hover:scale-105">
                        <ChevronLeft className="w-3.5 h-3.5 -mr-1" />
                        <ChevronRight className="w-3.5 h-3.5 -ml-1" />
                      </div>
                    </div>
                  </motion.div>
                )}

                {mode === 'onion' && (
                  <motion.div
                    key="stage-onion"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className={`w-full h-full relative overflow-hidden flex items-center justify-center select-none ${
                      isPdfView ? 'bg-white' : CHECKERBOARD_CLASS
                    } ${!isPdfView && zoom > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
                    onPointerDown={handlePanPointerDown}
                    onPointerMove={handlePanPointerMove}
                    onPointerUp={handlePanPointerUp}
                    onPointerCancel={handlePanPointerUp}
                    onWheel={handleWheelZoom}
                    onDoubleClick={handleDoubleClickZoom}
                  >
                    {/* Base Layer: Older revision */}
                    <div className="absolute inset-0 flex items-center justify-center">
                      {renderSingleMedia(
                        olderState,
                        `v${pair.olderVersion}`,
                        pair.older,
                        (w, h) => setOlderDims({ w, h })
                      )}
                    </div>

                    {/* Overlay Layer: Newer revision with adjustable opacity / diff blend */}
                    <div
                      className="absolute inset-0 flex items-center justify-center pointer-events-none"
                      style={{
                        opacity: onionOpacity / 100,
                        mixBlendMode: !isPdfView && diffBlend ? 'difference' : 'normal',
                      }}
                    >
                      {renderSingleMedia(
                        newerState,
                        `v${pair.newerVersion}`,
                        pair.newer,
                        (w, h) => setNewerDims({ w, h })
                      )}
                    </div>

                    <div className="pointer-events-none absolute top-3 left-3 z-20 px-2.5 py-1 rounded-md bg-black/65 text-white text-[11px] font-mono-tabular backdrop-blur-sm">
                      {diffBlend && !isPdfView
                        ? `Difference blend · v${pair.newerVersion} at ${onionOpacity}%`
                        : `v${pair.olderVersion} (${100 - onionOpacity}%) · v${pair.newerVersion} (${onionOpacity}%)`}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Review & Approval Action Bar */}
            <div className="px-4 py-3 border-t border-[var(--border)] bg-[var(--surface)] shrink-0 space-y-2.5">
              {/* Expandable Pair-Linked Review Note Composer */}
              <AnimatePresence initial={false}>
                {noteOpen && hasSavedRoom && canReview && onAddComment && (
                  <motion.form
                    key="pair-note-form"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    onSubmit={(e) => void handlePostPairNote(e)}
                    className="overflow-hidden"
                  >
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pb-2.5 border-b border-[var(--border)]">
                      <span className="text-[11px] font-mono-tabular font-medium text-[var(--accent)] px-2 py-1 rounded bg-[var(--accent)]/10 border border-[var(--accent)]/25 shrink-0 text-center">
                        [v{pair.olderVersion} → v{pair.newerVersion}]
                      </span>
                      <input
                        type="text"
                        autoFocus
                        maxLength={LIMITS.COMMENT_BODY_MAX - 24}
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        placeholder="Describe what changed or what still needs adjustment…"
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      />
                      <div className="flex items-center gap-1.5 shrink-0 justify-end">
                        <button
                          type="button"
                          onClick={() => setNoteOpen(false)}
                          className="px-2.5 py-1.5 text-xs rounded-md text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={postingNote || !noteText.trim()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
                        >
                          {postingNote ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          Post note
                        </button>
                      </div>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Left: Pair Note Trigger + Keyboard Hint */}
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  {hasSavedRoom && canReview && onAddComment && (
                    <button
                      type="button"
                      onClick={() => setNoteOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>
                        Log note for v{pair.olderVersion} → v{pair.newerVersion}
                      </span>
                    </button>
                  )}

                  {noteSentLabel && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {noteSentLabel}
                    </span>
                  )}

                  <span className="hidden xl:inline text-[11px] text-[var(--muted)]">
                    ← / → step revisions · Ctrl+scroll or +/− zoom · Double-click to zoom · Esc close
                  </span>
                </div>

                {/* Right: Sign-off / Approval Action Bar */}
                {hasSavedRoom && canReview && onSaveSignoff ? (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {signoffFeedback ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mr-1">
                        <Check className="w-3.5 h-3.5" />
                        {signoffFeedback}
                      </span>
                    ) : mySignoff ? (
                      <span
                        className={`hidden sm:inline text-[11px] font-medium mr-1 ${
                          SIGNOFF_META[mySignoff.decision].textClass
                        }`}
                      >
                        Current: {SIGNOFF_META[mySignoff.decision].label}
                      </span>
                    ) : null}

                    <input
                      type="text"
                      maxLength={LIMITS.SIGNOFF_NOTE_MAX}
                      value={decisionNote}
                      onChange={(e) => setDecisionNote(e.target.value)}
                      placeholder="Optional sign-off note…"
                      className="hidden md:block w-48 px-2.5 py-1.5 text-xs rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />

                    {approvalMode === 'owner_final' && !isOwner ? (
                      <button
                        type="button"
                        disabled={savingSignoff}
                        onClick={() => void handleDecision('recommended')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
                      >
                        {savingSignoff && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Recommend approval
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={savingSignoff}
                          onClick={() => void handleDecision('changes_requested')}
                          className="px-3 py-1.5 text-xs font-medium rounded-md border border-red-600/40 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                        >
                          Request changes
                        </button>
                        <button
                          type="button"
                          disabled={savingSignoff}
                          onClick={() => void handleDecision('approved')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                        >
                          {savingSignoff ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          Approve
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    Close
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
