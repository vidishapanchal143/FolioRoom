export type AccentTone = 'slate' | 'cobalt' | 'emerald' | 'amber';

export type ApprovalMode = 'single_status' | 'per_reviewer' | 'owner_final';

export type MemberRole = 'viewer' | 'reviewer';

export type EffectiveRole = 'owner' | 'reviewer' | 'viewer';

export type DriveAccessStatus = 'shared' | 'manual' | 'pending' | 'error';

export type DeliverablePhase =
  | 'briefs'
  | 'decks'
  | 'specs'
  | 'deliverables'
  | 'commercials';

export type DeliverableStatus =
  | 'draft'
  | 'in_review'
  | 'changes_requested'
  | 'approved';

export type SignoffDecision = 'approved' | 'changes_requested' | 'recommended';

export type MilestoneStatus = 'pending' | 'in_review' | 'completed';

export type DigestFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly';

export type DeliverableCategory =
  | 'folder'
  | 'deck'
  | 'spec'
  | 'doc'
  | 'sheet'
  | 'media'
  | 'archive'
  | 'other';

export type ViewMode = 'cards' | 'index' | 'phases' | 'board' | 'timeline';

export type ThemeMode = 'editorial' | 'compact' | 'dark';

export type TopNavSection = 'rooms' | 'deliverables' | 'notes' | 'activity';

export type SortKey = 'name' | 'modifiedTime' | 'size' | 'category' | 'status';

export type SortDirection = 'asc' | 'desc';

export type CommentStatus = 'open' | 'resolved';

export type SearchScope = 'folder' | 'room' | 'content';

export type AuditEventType =
  | 'room_visit'
  | 'file_view'
  | 'signoff_decision'
  | 'status_change'
  | 'file_uploaded'
  | 'file_created'
  | 'comment_added'
  | 'comment_resolved'
  | 'member_invited'
  | 'member_removed';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  ID_MAX: 128,
  ID_REGEX: /^[a-zA-Z0-9_\-]+$/,
  ROOM_TITLE_MAX: 120,
  CLIENT_NAME_MAX: 100,
  ROOM_DESCRIPTION_MAX: 500,
  DRIVE_FOLDER_NAME_MAX: 200,
  URL_MAX: 600,
  SUMMARY_NOTE_MAX: 500,
  SIGNOFF_NOTE_MAX: 500,
  FILE_NAME_MAX: 255,
  AUTHOR_NAME_MAX: 120,
  AUTHOR_EMAIL_MAX: 180,
  COMMENT_BODY_MAX: 1500,
  MILESTONE_TITLE_MAX: 140,
  DUE_DATE_MAX: 40,
  AUDIT_TARGET_NAME_MAX: 255,
  AUDIT_DETAIL_MAX: 500,
  WELCOME_MESSAGE_MAX: 800,
  KEY_CONTACT_NAME_MAX: 120,
  KEY_CONTACT_EMAIL_MAX: 180,
  TEMPLATE_NAME_MAX: 100,
  TEMPLATE_DESC_MAX: 300,
  MAX_TEMPLATE_MILESTONES: 15,
  MAX_COLLABORATORS: 25,
  MAX_FEATURED_FILES: 8,
  MAX_PHASE_RULES: 12,
  MAX_MILESTONE_LINKS: 10,
  DIGEST_INTRO_MAX: 400,
  DIGEST_TIMEZONE_MAX: 64,
  DIGEST_ISO_MAX: 40,
  MAX_DIGEST_RECIPIENTS: 10,
} as const;

export interface PhaseRule {
  keyword: string;
  phase: DeliverablePhase;
}

export interface DealRoom {
  id: string;
  ownerId: string;
  title: string;
  clientName: string;
  description: string;
  driveFolderId: string;
  driveFolderName: string;
  accentTone: AccentTone;
  pinned: boolean;
  approvalMode: ApprovalMode;
  logoUrl: string;
  coverImageUrl: string;
  sharedEmails: string[];
  viewerEmails: string[];
  reviewerEmails: string[];
  featuredFileIds: string[];
  phaseRules: PhaseRule[];
  archived?: boolean;
  welcomeMessage?: string;
  targetDate?: string;
  keyContactName?: string;
  keyContactEmail?: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface RoomTemplate {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  accentTone: AccentTone;
  approvalMode: ApprovalMode;
  phaseRules: PhaseRule[];
  milestoneTitles: string[];
  createdAt: Date | null;
}

export interface RoomHealthStats {
  approvedCount: number;
  inReviewCount: number;
  changesRequestedCount: number;
  openNotesCount: number;
  openCommentsMeta?: Array<{ authorUid: string; createdAtMs: number }>;
  totalMilestones: number;
  completedMilestones: number;
  overdueMilestones?: Array<{ id: string; title: string; dueDate: string }>;
  pendingMilestones?: Array<{
    id: string;
    title: string;
    dueDate: string;
    status: MilestoneStatus;
    overdue: boolean;
    linkedCount: number;
  }>;
  overdueDeliverables?: Array<{
    fileId: string;
    dueDate: string;
    status: DeliverableStatus;
    summaryNote: string;
  }>;
  changesFiles?: Array<{ fileId: string; status: DeliverableStatus }>;
  openNotesItems?: Array<{
    id: string;
    fileId: string;
    fileName: string;
    body: string;
    authorName: string;
    createdAtMs?: number;
  }>;
}

export interface RoomMember {
  id: string;
  roomId: string;
  email: string;
  displayName: string;
  role: MemberRole;
  drivePermissionId: string;
  driveAccessStatus: DriveAccessStatus;
  invitedBy: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface FileMeta {
  fileId: string;
  roomId: string;
  phase: DeliverablePhase;
  summaryNote: string;
  status: DeliverableStatus;
  dueDate?: string;
  lastStatusBy: string;
  lastStatusAt: Date | null;
  updatedAt: Date | null;
}

export interface DeliverableSignoff {
  id: string;
  roomId: string;
  fileId: string;
  reviewerUid: string;
  reviewerEmail: string;
  reviewerName: string;
  decision: SignoffDecision;
  note: string;
  updatedAt: Date | null;
}

export interface ReviewComment {
  id: string;
  roomId: string;
  fileId: string;
  fileName: string;
  authorUid: string;
  authorName: string;
  authorEmail: string;
  body: string;
  status: CommentStatus;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Milestone {
  id: string;
  roomId: string;
  title: string;
  dueDate: string;
  status: MilestoneStatus;
  linkedFileIds: string[];
  order: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface AuditEvent {
  id: string;
  roomId: string;
  type: AuditEventType;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: EffectiveRole;
  targetId: string;
  targetName: string;
  detail: string;
  createdAt: Date | null;
}

export interface EmailDigestSchedule {
  id: string;
  roomId: string;
  ownerId: string;
  enabled: boolean;
  frequency: DigestFrequency;
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  dayOfMonth: number; // 1 - 28
  sendTime: string; // HH:mm
  timezone: string;
  recipients: string[];
  lookbackDays: number;
  includeEngagement: boolean;
  includeReviews: boolean;
  includeSignoffs: boolean;
  includeMilestones: boolean;
  customIntro: string;
  nextRunIso: string;
  lastSentIso: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface DrivePermission {
  id: string;
  emailAddress?: string;
  displayName?: string;
  role: string;
  type: string;
}

export interface DriveOwner {
  displayName?: string;
  emailAddress?: string;
  photoLink?: string;
}

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  thumbnailLink?: string;
  iconLink?: string;
  webViewLink?: string;
  webContentLink?: string;
  description?: string;
  parents?: string[];
  owners?: DriveOwner[];
  category: DeliverableCategory;
  defaultPhase: DeliverablePhase;
}

export interface DriveRevision {
  id: string;
  modifiedTime?: string;
  lastModifyingUser?: {
    displayName?: string;
    emailAddress?: string;
  };
  size?: string;
  keepForever?: boolean;
  originalFilename?: string;
  mimeType?: string;
  published?: boolean;
  exportLinks?: Record<string, string>;
}

export interface FolderTreeNode {
  id: string;
  name: string;
  children?: FolderTreeNode[];
  loaded?: boolean;
  loading?: boolean;
}

export interface BreadcrumbNode {
  id: string;
  name: string;
}

export interface ConfirmRequest {
  title: string;
  description: string;
  itemNames?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

export interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'error';
  text: string;
}

export interface LegacyRoomSummary {
  id: string;
  title: string;
  clientName: string;
  description: string;
  driveFolderId: string;
  driveFolderName: string;
  accentTone: AccentTone;
  pinned: boolean;
}
