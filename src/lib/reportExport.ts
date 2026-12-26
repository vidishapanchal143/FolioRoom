import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  APPROVAL_MODE_META,
  formatDateTime,
  MILESTONE_STATUS_META,
  PHASE_META,
  resolveEffectivePhase,
  resolveEffectiveStatus,
  SIGNOFF_META,
  STATUS_META,
} from './classify';
import type {
  AuditEvent,
  AuditEventType,
  DealRoom,
  DeliverableSignoff,
  DriveItem,
  FileMeta,
  Milestone,
  ReviewComment,
  RoomMember,
} from '../types';

export type PdfReportStyle = 'executive' | 'minimal' | 'compact';
export type PdfPageOrientation = 'portrait' | 'landscape';
export type PdfPageSize = 'letter' | 'a4';
export type PdfAccentThemeId =
  | 'cobalt'
  | 'emerald'
  | 'amber'
  | 'slate'
  | 'burgundy'
  | 'obsidian'
  | 'custom';

export interface PdfAccentTheme {
  id: Exclude<PdfAccentThemeId, 'custom'>;
  name: string;
  description: string;
  accentHex: string;
  headerTintHex: string;
  tableHeadHex: string;
}

export const PDF_ACCENT_THEMES: PdfAccentTheme[] = [
  {
    id: 'cobalt',
    name: 'Cobalt Executive',
    description: 'Crisp navy-blue boardroom polish',
    accentHex: '#1e40af',
    headerTintHex: '#eff4ff',
    tableHeadHex: '#f4f6fb',
  },
  {
    id: 'emerald',
    name: 'Forest Emerald',
    description: 'Balanced advisory & finance tone',
    accentHex: '#047857',
    headerTintHex: '#ecfdf5',
    tableHeadHex: '#f2faf7',
  },
  {
    id: 'amber',
    name: 'Warm Amber',
    description: 'Editorial craft & brand studio',
    accentHex: '#b45309',
    headerTintHex: '#fffbeb',
    tableHeadHex: '#faf6ef',
  },
  {
    id: 'burgundy',
    name: 'Burgundy Reserve',
    description: 'High-contrast legal & M&A readout',
    accentHex: '#881337',
    headerTintHex: '#fff1f2',
    tableHeadHex: '#faf4f5',
  },
  {
    id: 'slate',
    name: 'Editorial Slate',
    description: 'Neutral architectural gray',
    accentHex: '#334155',
    headerTintHex: '#f1f5f9',
    tableHeadHex: '#f5f7fa',
  },
  {
    id: 'obsidian',
    name: 'Midnight Obsidian',
    description: 'Ultra-sharp monochrome ink',
    accentHex: '#111827',
    headerTintHex: '#f3f4f6',
    tableHeadHex: '#f6f7f9',
  },
];

export const PDF_ACCENT_PRESETS: Array<{ label: string; hex: string }> =
  PDF_ACCENT_THEMES.map((t) => ({ label: t.name.split(' ')[0], hex: t.accentHex }));

export interface PdfCustomization {
  reportTitle: string;
  eyebrowLabel: string;
  preparedBy: string;
  introNote: string;
  footerNote: string;
  accentThemeId: PdfAccentThemeId;
  accentHex: string;
  logoUrl: string;
  templateStyle: PdfReportStyle;
  orientation: PdfPageOrientation;
  pageSize: PdfPageSize;
  showKpiStrip: boolean;
  showProgressBar: boolean;
  showHeaderBanner: boolean;
  showConfidentialFooter: boolean;
}

export interface ReportExportOptions {
  includeMilestones: boolean;
  includeSignoffs: boolean;
  includeMembers: boolean;
  includeComments: boolean;
  includeAuditSummary: boolean;
  customization?: PdfCustomization;
}

export interface ReportExportData {
  room: DealRoom;
  scopeLabel: string;
  files: DriveItem[];
  fileMeta: Record<string, FileMeta>;
  milestones: Milestone[];
  comments: ReviewComment[];
  members: RoomMember[];
  signoffsByFile: Record<string, DeliverableSignoff[]>;
  auditEvents?: AuditEvent[];
  viewCounts: Record<string, number>;
  lastVisitByEmail: Record<string, Date>;
}

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number };
}

const AUDIT_LABELS: Record<AuditEventType, string> = {
  room_visit: 'Room visit',
  file_view: 'File view',
  signoff_decision: 'Signoff decision',
  status_change: 'Status change',
  file_uploaded: 'File upload',
  file_created: 'File created',
  comment_added: 'Comment added',
  comment_resolved: 'Comment resolved',
  member_invited: 'Member invited',
  member_removed: 'Member removed',
};

export function getAccentHexForTone(tone: DealRoom['accentTone']): string {
  switch (tone) {
    case 'emerald':
      return '#047857';
    case 'amber':
      return '#b45309';
    case 'slate':
      return '#334155';
    case 'cobalt':
    default:
      return '#1e40af';
  }
}

export function getDefaultPdfCustomization(room: DealRoom): PdfCustomization {
  const matchedTheme =
    PDF_ACCENT_THEMES.find((t) => t.id === room.accentTone) ?? PDF_ACCENT_THEMES[0];
  return {
    reportTitle: room.title,
    eyebrowLabel: room.clientName,
    preparedBy: '',
    introNote: room.description || '',
    footerNote: `Confidential — Prepared for ${room.clientName}`,
    accentThemeId: matchedTheme.id,
    accentHex: matchedTheme.accentHex,
    logoUrl: room.logoUrl || '',
    templateStyle: 'executive',
    orientation: 'portrait',
    pageSize: 'letter',
    showKpiStrip: true,
    showProgressBar: true,
    showHeaderBanner: true,
    showConfidentialFooter: true,
  };
}

const PDF_PREFS_PREFIX = 'folioroom_pdf_prefs_v1_';

export function loadPdfCustomization(room: DealRoom): PdfCustomization {
  const defaults = getDefaultPdfCustomization(room);
  try {
    const raw = localStorage.getItem(`${PDF_PREFS_PREFIX}${room.id}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PdfCustomization>;
    const validThemeIds: PdfAccentThemeId[] = [
      'cobalt',
      'emerald',
      'amber',
      'slate',
      'burgundy',
      'obsidian',
      'custom',
    ];
    return {
      ...defaults,
      ...parsed,
      accentThemeId:
        parsed.accentThemeId && validThemeIds.includes(parsed.accentThemeId)
          ? parsed.accentThemeId
          : defaults.accentThemeId,
      accentHex:
        typeof parsed.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentHex)
          ? parsed.accentHex
          : defaults.accentHex,
      templateStyle:
        parsed.templateStyle === 'minimal' ||
        parsed.templateStyle === 'compact' ||
        parsed.templateStyle === 'executive'
          ? parsed.templateStyle
          : defaults.templateStyle,
      orientation:
        parsed.orientation === 'landscape' || parsed.orientation === 'portrait'
          ? parsed.orientation
          : defaults.orientation,
      pageSize:
        parsed.pageSize === 'a4' || parsed.pageSize === 'letter'
          ? parsed.pageSize
          : defaults.pageSize,
    };
  } catch {
    return defaults;
  }
}

export function savePdfCustomization(roomId: string, prefs: PdfCustomization): void {
  try {
    localStorage.setItem(`${PDF_PREFS_PREFIX}${roomId}`, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export interface PdfBrandPreset {
  id: string;
  name: string;
  updatedAt: number;
  style: Pick<
    PdfCustomization,
    | 'preparedBy'
    | 'footerNote'
    | 'accentThemeId'
    | 'accentHex'
    | 'logoUrl'
    | 'templateStyle'
    | 'orientation'
    | 'pageSize'
    | 'showKpiStrip'
    | 'showProgressBar'
    | 'showHeaderBanner'
    | 'showConfidentialFooter'
  >;
}

const PDF_BRAND_PRESETS_KEY = 'folioroom_pdf_brand_presets_v1';

export function loadPdfBrandPresets(): PdfBrandPreset[] {
  try {
    const raw = localStorage.getItem(PDF_BRAND_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is PdfBrandPreset =>
        Boolean(p) &&
        typeof (p as PdfBrandPreset).id === 'string' &&
        typeof (p as PdfBrandPreset).name === 'string' &&
        typeof (p as PdfBrandPreset).style === 'object' &&
        (p as PdfBrandPreset).style !== null
    );
  } catch {
    return [];
  }
}

export function savePdfBrandPreset(
  name: string,
  prefs: PdfCustomization
): PdfBrandPreset[] {
  const trimmed = name.trim();
  if (!trimmed) return loadPdfBrandPresets();
  const existing = loadPdfBrandPresets();
  const style: PdfBrandPreset['style'] = {
    preparedBy: prefs.preparedBy,
    footerNote: prefs.footerNote,
    accentThemeId: prefs.accentThemeId,
    accentHex: prefs.accentHex,
    logoUrl: prefs.logoUrl,
    templateStyle: prefs.templateStyle,
    orientation: prefs.orientation,
    pageSize: prefs.pageSize,
    showKpiStrip: prefs.showKpiStrip,
    showProgressBar: prefs.showProgressBar,
    showHeaderBanner: prefs.showHeaderBanner,
    showConfidentialFooter: prefs.showConfidentialFooter,
  };
  const matchIdx = existing.findIndex(
    (p) => p.name.trim().toLowerCase() === trimmed.toLowerCase()
  );
  const now = Date.now();
  let next: PdfBrandPreset[];
  if (matchIdx >= 0) {
    next = existing.map((p, idx) =>
      idx === matchIdx ? { ...p, name: trimmed, updatedAt: now, style } : p
    );
  } else {
    const id = `preset-${now}-${Math.random().toString(36).slice(2, 7)}`;
    next = [{ id, name: trimmed, updatedAt: now, style }, ...existing];
  }
  try {
    localStorage.setItem(PDF_BRAND_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function deletePdfBrandPreset(id: string): PdfBrandPreset[] {
  const next = loadPdfBrandPresets().filter((p) => p.id !== id);
  try {
    localStorage.setItem(PDF_BRAND_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function slugifyReportName(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'deal-room'
  );
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizePdfText(value: string): string {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, '·')
    .replace(/\u2192/g, '->')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [30, 64, 175];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function tintRgb(rgb: [number, number, number], amount = 0.92): [number, number, number] {
  return [
    Math.round(rgb[0] + (255 - rgb[0]) * amount),
    Math.round(rgb[1] + (255 - rgb[1]) * amount),
    Math.round(rgb[2] + (255 - rgb[2]) * amount),
  ];
}

async function loadLogoAsDataUrl(
  url: string
): Promise<{ dataUrl: string; aspect: number } | null> {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const aspect = img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
        resolve({ dataUrl: trimmed, aspect });
      };
      img.onerror = () => resolve(null);
      img.src = trimmed;
    });
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const maxDim = 240;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.naturalWidth || 100) * scale));
        canvas.height = Math.max(1, Math.round((img.naturalHeight || 100) * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        resolve({ dataUrl, aspect: canvas.width / canvas.height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = trimmed;
  });
}

function getReviewerEmails(room: DealRoom, members: RoomMember[]): string[] {
  const set = new Set<string>();
  for (const e of room.reviewerEmails) {
    if (e.trim()) set.add(e.trim().toLowerCase());
  }
  for (const m of members) {
    if (m.role === 'reviewer' && m.email.trim()) {
      set.add(m.email.trim().toLowerCase());
    }
  }
  return Array.from(set);
}

function getFileSignoffTally(
  fileId: string,
  signoffsByFile: Record<string, DeliverableSignoff[]>,
  reviewerEmails: string[]
) {
  const list = signoffsByFile[fileId] ?? [];
  const votedEmails = new Set(list.map((s) => s.reviewerEmail.toLowerCase()));
  const approved = list.filter((s) => s.decision === 'approved').length;
  const recommended = list.filter((s) => s.decision === 'recommended').length;
  const changesRequested = list.filter((s) => s.decision === 'changes_requested').length;
  const pendingEmails = reviewerEmails.filter((e) => !votedEmails.has(e));
  return {
    list,
    approved,
    recommended,
    changesRequested,
    pendingEmails,
    totalSigned: list.length,
  };
}

export function exportDeliverablesCsv(data: ReportExportData): number {
  const { room, files, fileMeta, comments, members, signoffsByFile, viewCounts } = data;
  const reviewerEmails = getReviewerEmails(room, members);
  const openNotesByFile: Record<string, number> = {};
  const resolvedNotesByFile: Record<string, number> = {};
  for (const c of comments) {
    if (c.status === 'open') {
      openNotesByFile[c.fileId] = (openNotesByFile[c.fileId] ?? 0) + 1;
    } else {
      resolvedNotesByFile[c.fileId] = (resolvedNotesByFile[c.fileId] ?? 0) + 1;
    }
  }

  const headers = [
    'Deliverable',
    'Phase',
    'Status',
    'Views',
    'Open Notes',
    'Resolved Notes',
    'Signoffs Approved',
    'Signoffs Recommended',
    'Signoffs Changes Requested',
    'Reviewers Awaiting',
    'Pending Reviewer Emails',
    'Last Updated By',
    'Last Status Date',
    'Summary Note',
  ];

  const rows = files.map((file) => {
    const meta = fileMeta[file.id];
    const phase = PHASE_META[resolveEffectivePhase(file, fileMeta, room.phaseRules)].label;
    const status = STATUS_META[resolveEffectiveStatus(file.id, fileMeta)].label;
    const tally = getFileSignoffTally(file.id, signoffsByFile, reviewerEmails);
    return [
      file.name,
      phase,
      status,
      String(viewCounts[file.id] ?? 0),
      String(openNotesByFile[file.id] ?? 0),
      String(resolvedNotesByFile[file.id] ?? 0),
      String(tally.approved),
      String(tally.recommended),
      String(tally.changesRequested),
      String(tally.pendingEmails.length),
      tally.pendingEmails.join('; '),
      meta?.lastStatusBy ?? '',
      meta?.lastStatusAt ? meta.lastStatusAt.toISOString() : '',
      meta?.summaryNote ?? '',
    ];
  });

  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(
    blob,
    `${slugifyReportName(room.title)}-review-summary-${getTodayIso()}.csv`
  );
  return rows.length;
}

export function exportSignoffsCsv(data: ReportExportData): number {
  const { room, files, fileMeta, members, signoffsByFile } = data;
  const reviewerEmails = getReviewerEmails(room, members);
  const memberNameByEmail = new Map<string, string>();
  for (const m of members) {
    memberNameByEmail.set(m.email.toLowerCase(), m.displayName || m.email);
  }

  const headers = [
    'Client',
    'Room',
    'Deliverable',
    'Deliverable Phase',
    'Deliverable Status',
    'Reviewer Name',
    'Reviewer Email',
    'Signoff Decision',
    'Signoff Note',
    'Recorded At',
  ];

  const rows: string[][] = [];
  for (const file of files) {
    const phase = PHASE_META[resolveEffectivePhase(file, fileMeta, room.phaseRules)].label;
    const status = STATUS_META[resolveEffectiveStatus(file.id, fileMeta)].label;
    const tally = getFileSignoffTally(file.id, signoffsByFile, reviewerEmails);

    for (const s of tally.list) {
      rows.push([
        room.clientName,
        room.title,
        file.name,
        phase,
        status,
        s.reviewerName,
        s.reviewerEmail,
        SIGNOFF_META[s.decision].label,
        s.note,
        s.updatedAt ? s.updatedAt.toISOString() : '',
      ]);
    }
    for (const email of tally.pendingEmails) {
      rows.push([
        room.clientName,
        room.title,
        file.name,
        phase,
        status,
        memberNameByEmail.get(email) ?? email,
        email,
        'Awaiting review',
        '',
        '',
      ]);
    }
  }

  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(
    blob,
    `${slugifyReportName(room.title)}-signoff-report-${getTodayIso()}.csv`
  );
  return rows.length;
}

export async function exportReportPdf(
  data: ReportExportData,
  options: ReportExportOptions
): Promise<{ logoLoaded: boolean }> {
  const {
    room,
    scopeLabel,
    files,
    fileMeta,
    milestones,
    comments,
    members,
    signoffsByFile,
    auditEvents = [],
    viewCounts,
    lastVisitByEmail,
  } = data;

  const prefs = options.customization ?? getDefaultPdfCustomization(room);
  const isCompact = prefs.templateStyle === 'compact';
  const isMinimal = prefs.templateStyle === 'minimal';
  const isExecutive = prefs.templateStyle === 'executive';

  const selectedTheme =
    prefs.accentThemeId !== 'custom'
      ? PDF_ACCENT_THEMES.find((t) => t.id === prefs.accentThemeId)
      : null;

  const doc = new jsPDF({
    orientation: prefs.orientation,
    unit: 'pt',
    format: prefs.pageSize,
  }) as JsPdfWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = isCompact ? 28 : 40;
  const contentWidth = pageWidth - marginX * 2;
  const accentHex = selectedTheme ? selectedTheme.accentHex : prefs.accentHex;
  const accent = isMinimal ? ([30, 34, 42] as [number, number, number]) : hexToRgb(accentHex);
  const accentTint = selectedTheme
    ? hexToRgb(selectedTheme.headerTintHex)
    : tintRgb(hexToRgb(accentHex), 0.92);
  const tableHeadFill: [number, number, number] = isMinimal
    ? [252, 252, 253]
    : selectedTheme
      ? hexToRgb(selectedTheme.tableHeadHex)
      : tintRgb(hexToRgb(accentHex), 0.95);
  const ink: [number, number, number] = [22, 24, 29];
  const muted: [number, number, number] = [95, 103, 118];
  const border: [number, number, number] = [222, 226, 233];

  const todayIso = getTodayIso();
  const generatedLabel = formatDateTime(new Date());
  const reviewerEmails = getReviewerEmails(room, members);
  const fileNameById = new Map<string, string>(files.map((f) => [f.id, f.name]));
  const openNotesByFile: Record<string, number> = {};
  for (const c of comments) {
    if (c.status === 'open') {
      openNotesByFile[c.fileId] = (openNotesByFile[c.fileId] ?? 0) + 1;
    }
  }

  let approved = 0;
  let inReview = 0;
  let changesRequested = 0;
  let draft = 0;
  let totalSignoffs = 0;
  for (const file of files) {
    const s = resolveEffectiveStatus(file.id, fileMeta);
    if (s === 'approved') approved += 1;
    else if (s === 'in_review') inReview += 1;
    else if (s === 'changes_requested') changesRequested += 1;
    else draft += 1;
    totalSignoffs += (signoffsByFile[file.id] ?? []).length;
  }
  const openNotesCount = comments.filter((c) => c.status === 'open').length;
  const completedMilestones = milestones.filter((m) => m.status === 'completed').length;

  const progressPct =
    milestones.length > 0
      ? Math.round((completedMilestones / milestones.length) * 100)
      : files.length > 0
        ? Math.round((approved / files.length) * 100)
        : 0;
  const progressLabel =
    milestones.length > 0
      ? `${completedMilestones}/${milestones.length} milestones complete`
      : `${approved}/${files.length} deliverables approved`;

  const displayTitle = prefs.reportTitle.trim() || room.title;
  const displayEyebrow = prefs.eyebrowLabel.trim() || room.clientName;
  const logoResult = prefs.logoUrl.trim() ? await loadLogoAsDataUrl(prefs.logoUrl) : null;

  const tableFontSize = isCompact ? 7.2 : 8;
  const headFontSize = isCompact ? 6.6 : 7.2;
  const cellPad = isCompact
    ? { top: 3.5, right: 5, bottom: 3.5, left: 3 }
    : { top: 5.5, right: 6, bottom: 5.5, left: 4 };
  const sectionGap = isCompact ? 14 : 22;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - 52) {
      doc.addPage();
      cursorY = isCompact ? 34 : 46;
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(isCompact ? 26 : 34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isCompact ? 7.5 : 8.5);
    doc.setTextColor(...(isMinimal ? ink : accent));
    doc.text(sanitizePdfText(title.toUpperCase()), marginX, cursorY);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...muted);
      doc.text(sanitizePdfText(subtitle), pageWidth - marginX, cursorY, { align: 'right' });
    }
    cursorY += 5;
    doc.setDrawColor(...(isMinimal ? ink : border));
    doc.setLineWidth(isMinimal ? 0.6 : 0.75);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    cursorY += isCompact ? 8 : 11;
  };

  // Header treatment based on template style
  let cursorY = isCompact ? 32 : 42;
  if (isExecutive && prefs.showHeaderBanner) {
    doc.setFillColor(...accentTint);
    doc.rect(0, 0, pageWidth, 108, 'F');
    doc.setFillColor(...accent);
    doc.rect(0, 0, pageWidth, 6, 'F');
    cursorY = 34;
  } else if (!isMinimal) {
    doc.setFillColor(...accent);
    doc.rect(0, 0, pageWidth, isCompact ? 4 : 6, 'F');
  } else {
    doc.setDrawColor(...ink);
    doc.setLineWidth(1.5);
    doc.line(marginX, cursorY - 12, pageWidth - marginX, cursorY - 12);
  }

  let titleX = marginX;
  let headerMaxWidth = contentWidth;
  if (logoResult) {
    const logoH = isCompact ? 28 : 36;
    const logoW = Math.min(84, Math.max(20, logoH * logoResult.aspect));
    doc.addImage(logoResult.dataUrl, 'PNG', marginX, cursorY - 4, logoW, logoH);
    titleX = marginX + logoW + 14;
    headerMaxWidth = contentWidth - logoW - 14;
  }

  // Eyebrow row
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isCompact ? 7.5 : 8.2);
  doc.setTextColor(...accent);
  doc.text(sanitizePdfText(displayEyebrow.toUpperCase()), titleX, cursorY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...muted);
  doc.text(
    sanitizePdfText(
      prefs.preparedBy.trim()
        ? `PREPARED BY ${prefs.preparedBy.trim().toUpperCase()}`
        : 'CLIENT REVIEW & SIGNOFF REPORT'
    ),
    pageWidth - marginX,
    cursorY,
    { align: 'right' }
  );
  cursorY += isCompact ? 17 : 21;

  // Report Title
  doc.setFont(isMinimal ? 'times' : 'helvetica', 'bold');
  doc.setFontSize(isCompact ? 17 : isMinimal ? 23 : 21);
  doc.setTextColor(...ink);
  const titleLines = doc.splitTextToSize(sanitizePdfText(displayTitle), headerMaxWidth);
  doc.text(titleLines, titleX, cursorY);
  cursorY += titleLines.length * (isCompact ? 20 : 24) + 1;

  // Meta subtitle line
  const metaParts = [
    `Generated ${generatedLabel}`,
    `Scope: ${scopeLabel}`,
    `Approval: ${APPROVAL_MODE_META[room.approvalMode].label}`,
  ];
  if (room.targetDate) metaParts.push(`Target: ${room.targetDate}`);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isCompact ? 7.3 : 8.2);
  doc.setTextColor(...muted);
  const metaLines = doc.splitTextToSize(sanitizePdfText(metaParts.join('  ·  ')), headerMaxWidth);
  doc.text(metaLines, titleX, cursorY);
  cursorY += metaLines.length * (isCompact ? 10 : 12);

  if (isExecutive && prefs.showHeaderBanner && cursorY < 118) {
    cursorY = 122;
  } else {
    cursorY += isCompact ? 6 : 10;
  }

  if (room.keyContactName || room.keyContactEmail) {
    const contact = [room.keyContactName, room.keyContactEmail].filter(Boolean).join(' · ');
    doc.setFontSize(isCompact ? 7.5 : 8.3);
    doc.setTextColor(...muted);
    doc.text(sanitizePdfText(`Key contact: ${contact}`), marginX, cursorY);
    cursorY += isCompact ? 11 : 13;
  }

  if (prefs.introNote.trim()) {
    doc.setFontSize(isCompact ? 8 : 9);
    doc.setTextColor(58, 65, 78);
    const introLines = doc.splitTextToSize(sanitizePdfText(prefs.introNote.trim()), contentWidth);
    doc.text(introLines, marginX, cursorY + 2);
    cursorY += introLines.length * (isCompact ? 10.5 : 12.5) + 6;
  }

  cursorY += isCompact ? 4 : 8;

  // KPI Summary Strip
  if (prefs.showKpiStrip) {
    const kpis = [
      { label: 'APPROVED', value: String(approved), color: [22, 101, 52] as [number, number, number] },
      { label: 'IN REVIEW', value: String(inReview), color: [146, 64, 14] as [number, number, number] },
      { label: 'CHANGES REQ.', value: String(changesRequested), color: [185, 28, 28] as [number, number, number] },
      { label: 'DRAFT', value: String(draft), color: muted },
      { label: 'OPEN NOTES', value: String(openNotesCount), color: ink },
      { label: 'SIGNOFFS', value: String(totalSignoffs), color: accent },
    ];

    const stripHeight = isCompact ? 42 : 54;
    if (isMinimal) {
      doc.setDrawColor(...border);
      doc.setLineWidth(0.75);
      doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
      doc.line(marginX, cursorY + stripHeight, pageWidth - marginX, cursorY + stripHeight);
    } else {
      doc.setFillColor(...tableHeadFill);
      doc.setDrawColor(...border);
      doc.setLineWidth(0.75);
      doc.roundedRect(marginX, cursorY, contentWidth, stripHeight, 4, 4, 'FD');
    }

    const cellW = contentWidth / kpis.length;
    kpis.forEach((kpi, idx) => {
      const x = marginX + idx * cellW + 10;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isCompact ? 6.2 : 6.9);
      doc.setTextColor(...muted);
      doc.text(kpi.label, x, cursorY + (isCompact ? 15 : 18));
      doc.setFontSize(isCompact ? 13.5 : 16.5);
      doc.setTextColor(...kpi.color);
      doc.text(kpi.value, x, cursorY + (isCompact ? 32 : 39));
    });

    cursorY += stripHeight + (isCompact ? 10 : 14);
  }

  // Completion Progress Bar
  if (prefs.showProgressBar) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isCompact ? 7.2 : 8);
    doc.setTextColor(...muted);
    doc.text('Overall completion', marginX, cursorY);
    doc.text(sanitizePdfText(`${progressPct}% · ${progressLabel}`), pageWidth - marginX, cursorY, {
      align: 'right',
    });
    cursorY += 5;
    doc.setFillColor(232, 236, 241);
    doc.roundedRect(marginX, cursorY, contentWidth, isCompact ? 4.5 : 6, 3, 3, 'F');
    if (progressPct > 0) {
      doc.setFillColor(...accent);
      const fillW = Math.max(6, (contentWidth * Math.min(100, progressPct)) / 100);
      doc.roundedRect(marginX, cursorY, fillW, isCompact ? 4.5 : 6, 3, 3, 'F');
    }
    cursorY += sectionGap;
  }

  // 1. Milestones Table
  if (options.includeMilestones && milestones.length > 0) {
    drawSectionHeading('Milestones', `${completedMilestones} of ${milestones.length} completed`);
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Milestone', 'Status', 'Due Date', 'Linked Files']],
      body: milestones.map((m) => {
        const overdue = Boolean(m.dueDate && m.dueDate < todayIso && m.status !== 'completed');
        return [
          sanitizePdfText(m.title),
          sanitizePdfText(MILESTONE_STATUS_META[m.status].label),
          sanitizePdfText(m.dueDate ? `${m.dueDate}${overdue ? ' (Overdue)' : ''}` : '-'),
          String(m.linkedFileIds.length),
        ];
      }),
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: tableFontSize,
        textColor: ink,
        cellPadding: cellPad,
        lineColor: border,
        lineWidth: { bottom: 0.5 },
      },
      headStyles: {
        fontSize: headFontSize,
        textColor: muted,
        fontStyle: 'bold',
        fillColor: tableHeadFill,
        cellPadding: cellPad,
      },
      columnStyles: {
        3: { halign: 'right', cellWidth: 68 },
      },
      didParseCell: (hook) => {
        if (hook.section === 'body' && hook.column.index === 2) {
          const text = String(hook.cell.raw ?? '');
          if (text.includes('(Overdue)')) {
            hook.cell.styles.textColor = [185, 28, 28];
            hook.cell.styles.fontStyle = 'bold';
          }
        }
        if (hook.section === 'body' && hook.column.index === 1) {
          const text = String(hook.cell.raw ?? '');
          if (text === 'Completed') hook.cell.styles.textColor = [22, 101, 52];
          else if (text === 'In review') hook.cell.styles.textColor = [146, 64, 14];
        }
      },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + sectionGap;
  }

  // 2. Deliverables Table
  drawSectionHeading(
    'Deliverables & Review Status',
    `${files.length} deliverable${files.length === 1 ? '' : 's'}`
  );
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['Deliverable', 'Phase', 'Status', 'Signoffs', 'Views', 'Notes', 'Updated By']],
    body:
      files.length > 0
        ? files.map((file) => {
            const meta = fileMeta[file.id];
            const status = resolveEffectiveStatus(file.id, fileMeta);
            const phase = PHASE_META[resolveEffectivePhase(file, fileMeta, room.phaseRules)].label;
            const tally = getFileSignoffTally(file.id, signoffsByFile, reviewerEmails);
            const signoffSummary =
              tally.totalSigned > 0 || reviewerEmails.length > 0
                ? `${tally.approved + tally.recommended}/${Math.max(
                    reviewerEmails.length,
                    tally.totalSigned
                  )} ok${tally.changesRequested > 0 ? ` · ${tally.changesRequested} req` : ''}`
                : '-';
            const titleCell = meta?.summaryNote
              ? `${file.name}\n${meta.summaryNote}`
              : file.name;
            return [
              sanitizePdfText(titleCell),
              sanitizePdfText(phase),
              sanitizePdfText(STATUS_META[status].label),
              sanitizePdfText(signoffSummary),
              String(viewCounts[file.id] ?? 0),
              String(openNotesByFile[file.id] ?? 0),
              sanitizePdfText(meta?.lastStatusBy || '-'),
            ];
          })
        : [['No deliverables found in this scope.', '', '', '', '', '', '']],
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: tableFontSize,
      textColor: ink,
      cellPadding: cellPad,
      lineColor: border,
      lineWidth: { bottom: 0.5 },
      overflow: 'linebreak',
    },
    headStyles: {
      fontSize: headFontSize,
      textColor: muted,
      fontStyle: 'bold',
      fillColor: tableHeadFill,
      cellPadding: cellPad,
    },
    columnStyles: {
      0: { cellWidth: prefs.orientation === 'landscape' ? 250 : 165 },
      4: { halign: 'right', cellWidth: 34 },
      5: { halign: 'right', cellWidth: 34 },
    },
    didParseCell: (hook) => {
      if (hook.section === 'body' && hook.column.index === 2) {
        const text = String(hook.cell.raw ?? '');
        if (text === 'Approved') {
          hook.cell.styles.textColor = [22, 101, 52];
          hook.cell.styles.fontStyle = 'bold';
        } else if (text === 'Changes requested') {
          hook.cell.styles.textColor = [185, 28, 28];
          hook.cell.styles.fontStyle = 'bold';
        } else if (text === 'In review') {
          hook.cell.styles.textColor = [146, 64, 14];
          hook.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });
  cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + sectionGap;

  // 3. Individual Signoff Decisions Table
  if (options.includeSignoffs) {
    const signoffRows: string[][] = [];
    for (const file of files) {
      const tally = getFileSignoffTally(file.id, signoffsByFile, reviewerEmails);
      for (const s of tally.list) {
        signoffRows.push([
          sanitizePdfText(file.name),
          sanitizePdfText(s.reviewerName || s.reviewerEmail),
          sanitizePdfText(SIGNOFF_META[s.decision].label),
          sanitizePdfText(s.note || '-'),
          sanitizePdfText(s.updatedAt ? formatDateTime(s.updatedAt) : '-'),
        ]);
      }
    }
    if (signoffRows.length > 0) {
      drawSectionHeading('Individual Reviewer Signoffs', `${signoffRows.length} recorded`);
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        head: [['Deliverable', 'Reviewer', 'Decision', 'Note', 'Recorded']],
        body: signoffRows,
        theme: 'plain',
        styles: {
          font: 'helvetica',
          fontSize: tableFontSize,
          textColor: ink,
          cellPadding: cellPad,
          lineColor: border,
          lineWidth: { bottom: 0.5 },
          overflow: 'linebreak',
        },
        headStyles: {
          fontSize: headFontSize,
          textColor: muted,
          fontStyle: 'bold',
          fillColor: tableHeadFill,
          cellPadding: cellPad,
        },
        columnStyles: {
          0: { cellWidth: prefs.orientation === 'landscape' ? 190 : 130 },
          1: { cellWidth: 95 },
          2: { cellWidth: 82 },
          4: { cellWidth: 88 },
        },
        didParseCell: (hook) => {
          if (hook.section === 'body' && hook.column.index === 2) {
            const text = String(hook.cell.raw ?? '');
            if (text === 'Approved') {
              hook.cell.styles.textColor = [22, 101, 52];
              hook.cell.styles.fontStyle = 'bold';
            } else if (text === 'Changes requested') {
              hook.cell.styles.textColor = [185, 28, 28];
              hook.cell.styles.fontStyle = 'bold';
            } else if (text === 'Recommended') {
              hook.cell.styles.textColor = accent;
              hook.cell.styles.fontStyle = 'bold';
            }
          }
        },
      });
      cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + sectionGap;
    }
  }

  // 4. Collaborator Engagement Table
  if (options.includeMembers && members.length > 0) {
    drawSectionHeading(
      'Collaborator Engagement',
      `${members.length} collaborator${members.length === 1 ? '' : 's'}`
    );
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Name', 'Email', 'Role', 'Last Visited']],
      body: members.map((member) => {
        const visited = lastVisitByEmail[member.email.toLowerCase()];
        return [
          sanitizePdfText(member.displayName || member.email),
          sanitizePdfText(member.email),
          sanitizePdfText(member.role),
          sanitizePdfText(visited ? formatDateTime(visited) : 'Not visited yet'),
        ];
      }),
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: tableFontSize,
        textColor: ink,
        cellPadding: cellPad,
        lineColor: border,
        lineWidth: { bottom: 0.5 },
      },
      headStyles: {
        fontSize: headFontSize,
        textColor: muted,
        fontStyle: 'bold',
        fillColor: tableHeadFill,
        cellPadding: cellPad,
      },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + sectionGap;
  }

  // 5. Review Notes Log
  if (options.includeComments && comments.length > 0) {
    drawSectionHeading('Review Notes', `${openNotesCount} open · ${comments.length} total`);
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Deliverable', 'Author', 'Status', 'Date', 'Note']],
      body: comments.slice(0, 120).map((c) => [
        sanitizePdfText(c.fileName || fileNameById.get(c.fileId) || 'Deliverable'),
        sanitizePdfText(c.authorName || c.authorEmail),
        c.status === 'resolved' ? 'Resolved' : 'Open',
        sanitizePdfText(c.createdAt ? formatDateTime(c.createdAt) : '-'),
        sanitizePdfText(c.body),
      ]),
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: isCompact ? 6.8 : 7.8,
        textColor: ink,
        cellPadding: cellPad,
        lineColor: border,
        lineWidth: { bottom: 0.5 },
        overflow: 'linebreak',
      },
      headStyles: {
        fontSize: headFontSize,
        textColor: muted,
        fontStyle: 'bold',
        fillColor: tableHeadFill,
        cellPadding: cellPad,
      },
      columnStyles: {
        0: { cellWidth: prefs.orientation === 'landscape' ? 145 : 100 },
        1: { cellWidth: 78 },
        2: { cellWidth: 46 },
        3: { cellWidth: 82 },
      },
      didParseCell: (hook) => {
        if (hook.section === 'body' && hook.column.index === 2) {
          const text = String(hook.cell.raw ?? '');
          if (text === 'Open') {
            hook.cell.styles.textColor = [146, 64, 14];
            hook.cell.styles.fontStyle = 'bold';
          } else {
            hook.cell.styles.textColor = [22, 101, 52];
          }
        }
      },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + sectionGap;
  }

  // 6. Audit Activity Summary
  if (options.includeAuditSummary && auditEvents.length > 0) {
    const countsByGroup = {
      approvals: 0,
      views: 0,
      visits: 0,
      comments: 0,
      uploads: 0,
      access: 0,
    };
    for (const ev of auditEvents) {
      if (ev.type === 'signoff_decision' || ev.type === 'status_change') countsByGroup.approvals += 1;
      else if (ev.type === 'file_view') countsByGroup.views += 1;
      else if (ev.type === 'room_visit') countsByGroup.visits += 1;
      else if (ev.type === 'comment_added' || ev.type === 'comment_resolved') countsByGroup.comments += 1;
      else if (ev.type === 'file_uploaded' || ev.type === 'file_created') countsByGroup.uploads += 1;
      else if (ev.type === 'member_invited' || ev.type === 'member_removed') countsByGroup.access += 1;
    }

    drawSectionHeading(
      'Audit Activity Summary',
      `${auditEvents.length} recorded event${auditEvents.length === 1 ? '' : 's'}`
    );

    const summaryItems = [
      `Approvals/Status: ${countsByGroup.approvals}`,
      `File views: ${countsByGroup.views}`,
      `Room visits: ${countsByGroup.visits}`,
      `Comments: ${countsByGroup.comments}`,
      `Uploads/Created: ${countsByGroup.uploads}`,
      `Access: ${countsByGroup.access}`,
    ];
    ensureSpace(22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isCompact ? 7 : 7.8);
    doc.setTextColor(...muted);
    const summaryLines = doc.splitTextToSize(
      sanitizePdfText(summaryItems.join('   ·   ')),
      contentWidth
    );
    doc.text(summaryLines, marginX, cursorY);
    cursorY += summaryLines.length * (isCompact ? 9 : 11) + 6;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Time', 'Actor', 'Event', 'Target', 'Detail']],
      body: auditEvents.slice(0, 40).map((ev) => [
        sanitizePdfText(ev.createdAt ? formatDateTime(ev.createdAt) : '-'),
        sanitizePdfText(ev.actorName || ev.actorEmail || '-'),
        sanitizePdfText(AUDIT_LABELS[ev.type] ?? ev.type),
        sanitizePdfText(ev.targetName || '-'),
        sanitizePdfText(ev.detail || '-'),
      ]),
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: isCompact ? 6.6 : 7.4,
        textColor: ink,
        cellPadding: cellPad,
        lineColor: border,
        lineWidth: { bottom: 0.5 },
        overflow: 'linebreak',
      },
      headStyles: {
        fontSize: headFontSize,
        textColor: muted,
        fontStyle: 'bold',
        fillColor: tableHeadFill,
        cellPadding: cellPad,
      },
      columnStyles: {
        0: { cellWidth: 82 },
        1: { cellWidth: 80 },
        2: { cellWidth: 74 },
        3: { cellWidth: prefs.orientation === 'landscape' ? 150 : 105 },
      },
    });
  }

  // Running footer with custom confidentiality note and page numbers
  const pageCount = doc.getNumberOfPages();
  const footerText =
    prefs.showConfidentialFooter && prefs.footerNote.trim()
      ? prefs.footerNote.trim()
      : `${displayEyebrow} · ${displayTitle}`;
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...border);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 32, pageWidth - marginX, pageHeight - 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...muted);
    doc.text(sanitizePdfText(footerText), marginX, pageHeight - 19);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 19, {
      align: 'right',
    });
  }

  doc.save(`${slugifyReportName(displayTitle)}-review-signoff-report-${todayIso}.pdf`);
  return { logoLoaded: Boolean(logoResult) };
}
