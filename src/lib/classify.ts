import type {
  ApprovalMode,
  DeliverableCategory,
  DeliverablePhase,
  DeliverableStatus,
  DriveItem,
  FileMeta,
  MilestoneStatus,
  PhaseRule,
  SignoffDecision,
} from '../types';

export const PHASE_META: Record<
  DeliverablePhase,
  { order: string; label: string; description: string }
> = {
  briefs: {
    order: '01',
    label: 'Briefs & Overview',
    description: 'Project scope, kickoff notes, and executive alignment docs.',
  },
  decks: {
    order: '02',
    label: 'Decks & Proposals',
    description: 'Client presentations, pitch slides, and workshop reviews.',
  },
  specs: {
    order: '03',
    label: 'Specs & Architecture',
    description: 'Technical requirements, design specs, and product documentation.',
  },
  deliverables: {
    order: '04',
    label: 'Deliverables & Assets',
    description: 'Final exports, visual assets, builds, and working files.',
  },
  commercials: {
    order: '05',
    label: 'Contracts & Commercials',
    description: 'Statements of work, pricing sheets, invoices, and agreements.',
  },
};

export const PHASE_LIST: DeliverablePhase[] = [
  'briefs',
  'decks',
  'specs',
  'deliverables',
  'commercials',
];

export const STATUS_META: Record<
  DeliverableStatus,
  { label: string; textClass: string; order: number }
> = {
  draft: {
    label: 'Draft',
    textClass: 'text-[var(--muted)]',
    order: 0,
  },
  in_review: {
    label: 'In review',
    textClass: 'text-amber-700 dark:text-amber-400',
    order: 1,
  },
  changes_requested: {
    label: 'Changes requested',
    textClass: 'text-red-700 dark:text-red-400',
    order: 2,
  },
  approved: {
    label: 'Approved',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    order: 3,
  },
};

export const STATUS_LIST: DeliverableStatus[] = [
  'draft',
  'in_review',
  'changes_requested',
  'approved',
];

export const APPROVAL_MODE_META: Record<
  ApprovalMode,
  { label: string; description: string }
> = {
  single_status: {
    label: 'Single status',
    description: 'Any invited reviewer or owner can update a file’s approval status.',
  },
  per_reviewer: {
    label: 'Per-reviewer sign-offs',
    description: 'Each invited reviewer records their own Approved or Changes Requested vote.',
  },
  owner_final: {
    label: 'Owner final approval',
    description: 'Reviewers recommend approval; only the room owner locks Approved status.',
  },
};

export const SIGNOFF_META: Record<
  SignoffDecision,
  { label: string; textClass: string }
> = {
  approved: { label: 'Approved', textClass: 'text-emerald-700 dark:text-emerald-400' },
  changes_requested: {
    label: 'Changes requested',
    textClass: 'text-red-700 dark:text-red-400',
  },
  recommended: { label: 'Recommended', textClass: 'text-[var(--accent)]' },
};

export const MILESTONE_STATUS_META: Record<
  MilestoneStatus,
  { label: string; textClass: string }
> = {
  pending: { label: 'Upcoming', textClass: 'text-[var(--muted)]' },
  in_review: { label: 'In review', textClass: 'text-amber-700 dark:text-amber-400' },
  completed: { label: 'Completed', textClass: 'text-emerald-700 dark:text-emerald-400' },
};

export const CATEGORY_LABELS: Record<DeliverableCategory, string> = {
  folder: 'Folder',
  deck: 'Deck',
  spec: 'Spec',
  doc: 'Document',
  sheet: 'Spreadsheet',
  media: 'Media',
  archive: 'Archive',
  other: 'File',
};

export const ACCENT_TONE_META: Record<
  'slate' | 'cobalt' | 'emerald' | 'amber',
  { label: string; swatch: string; darkSwatch: string }
> = {
  slate: { label: 'Slate', swatch: '#334155', darkSwatch: '#94A3B8' },
  cobalt: { label: 'Cobalt', swatch: '#1E40AF', darkSwatch: '#60A5FA' },
  emerald: { label: 'Forest', swatch: '#166534', darkSwatch: '#4ADE80' },
  amber: { label: 'Ochre', swatch: '#92400E', darkSwatch: '#FBBF24' },
};

export function classifyMimeType(
  mimeType: string,
  fileName: string
): { category: DeliverableCategory; defaultPhase: DeliverablePhase } {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();

  if (lowerMime === 'application/vnd.google-apps.folder') {
    return { category: 'folder', defaultPhase: 'deliverables' };
  }

  let category: DeliverableCategory = 'other';

  if (
    lowerMime.includes('presentation') ||
    lowerMime.includes('powerpoint') ||
    lowerMime.endsWith('.key') ||
    /\.(pptx|ppt|key|slides)$/i.test(lowerName)
  ) {
    category = 'deck';
  } else if (
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    lowerMime.includes('csv') ||
    /\.(xlsx|xls|csv|tsv)$/i.test(lowerName)
  ) {
    category = 'sheet';
  } else if (
    lowerMime.startsWith('image/') ||
    lowerMime.startsWith('video/') ||
    lowerMime.startsWith('audio/')
  ) {
    category = 'media';
  } else if (
    lowerMime.includes('zip') ||
    lowerMime.includes('tar') ||
    lowerMime.includes('compressed') ||
    lowerMime.includes('octet-stream') ||
    /\.(zip|tar|gz|rar|7z|dmg)$/i.test(lowerName)
  ) {
    category = 'archive';
  } else if (
    /\b(spec|prd|rfc|architecture|schema|api|technical|wireframe|blueprint|design\s*system)\b/i.test(
      lowerName
    ) ||
    lowerMime.includes('markdown') ||
    lowerMime.includes('json')
  ) {
    category = 'spec';
  } else if (
    lowerMime.includes('document') ||
    lowerMime.includes('wordprocessing') ||
    lowerMime.includes('pdf') ||
    lowerMime.includes('text/') ||
    /\.(docx|doc|pdf|txt|rtf|md)$/i.test(lowerName)
  ) {
    category = 'doc';
  }

  let defaultPhase: DeliverablePhase = 'deliverables';

  if (
    /\b(sow|msa|nda|contract|agreement|invoice|quote|pricing|budget|commercial|billing|po|estimate|retainer)\b/i.test(
      lowerName
    )
  ) {
    defaultPhase = 'commercials';
  } else if (
    category === 'deck' ||
    /\b(deck|pitch|proposal|keynote|workshop|review|presentation|roadmap|readout)\b/i.test(
      lowerName
    )
  ) {
    defaultPhase = 'decks';
  } else if (
    category === 'spec' ||
    /\b(spec|prd|rfc|architecture|tech|wireframe|flow|schema|requirements|documentation|guide)\b/i.test(
      lowerName
    )
  ) {
    defaultPhase = 'specs';
  } else if (
    /\b(brief|kickoff|overview|summary|onboarding|agenda|minutes|charter|scope|intake|notes)\b/i.test(
      lowerName
    )
  ) {
    defaultPhase = 'briefs';
  } else if (category === 'sheet') {
    defaultPhase = 'commercials';
  } else if (category === 'doc') {
    defaultPhase = 'briefs';
  }

  return { category, defaultPhase };
}

/**
 * Resolves the effective phase for an item:
 * 1) Explicit manual override saved in Firestore
 * 2) Custom room-level keyword auto-phase rules
 * 3) Built-in MIME + filename heuristic
 */
export function resolveEffectivePhase(
  item: DriveItem,
  fileMeta: Record<string, FileMeta>,
  phaseRules: PhaseRule[] = []
): DeliverablePhase {
  if (fileMeta[item.id]?.phase) {
    return fileMeta[item.id].phase;
  }
  const lower = item.name.toLowerCase();
  for (const rule of phaseRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && lower.includes(kw)) {
      return rule.phase;
    }
  }
  return item.defaultPhase;
}

export function resolveEffectiveStatus(
  itemId: string,
  fileMeta: Record<string, FileMeta>
): DeliverableStatus {
  return fileMeta[itemId]?.status ?? 'draft';
}

export function formatFileSize(bytes?: string | number): string {
  if (bytes === undefined || bytes === null || bytes === '') return '—';
  const num = typeof bytes === 'number' ? bytes : Number(bytes);
  if (!Number.isFinite(num) || num < 0) return '—';
  if (num === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = num;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const formatted = idx === 0 ? String(Math.round(value)) : value.toFixed(value >= 10 ? 0 : 1);
  return `${formatted} ${units[idx]}`;
}

export function formatShortDate(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(date);
}

export function formatDateTime(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatShortDate(date);
}

export function formatClockTime(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return '';
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function getGoogleWorkspaceExportLabel(mimeType: string): string {
  switch (mimeType) {
    case 'application/vnd.google-apps.folder':
      return 'Drive Folder';
    case 'application/vnd.google-apps.document':
      return 'Google Doc';
    case 'application/vnd.google-apps.spreadsheet':
      return 'Google Sheet';
    case 'application/vnd.google-apps.presentation':
      return 'Google Slides';
    case 'application/vnd.google-apps.drawing':
      return 'Google Drawing';
    case 'application/vnd.google-apps.form':
      return 'Google Form';
    case 'application/pdf':
      return 'PDF';
    default: {
      if (mimeType.startsWith('image/')) return mimeType.replace('image/', '').toUpperCase();
      if (mimeType.startsWith('video/')) return 'Video';
      if (mimeType.startsWith('audio/')) return 'Audio';
      return 'File';
    }
  }
}

export function canEmbedPreview(mimeType: string): boolean {
  return mimeType !== 'application/vnd.google-apps.folder';
}

export function getEmbedPreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

export function isSafeHttpsUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getClientMonogram(clientName: string): string {
  const words = clientName.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (clientName.trim().slice(0, 2) || 'FR').toUpperCase();
}
