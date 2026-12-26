import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  LIMITS,
  type AccentTone,
  type ApprovalMode,
  type AuditEvent,
  type AuditEventType,
  type CommentStatus,
  type DealRoom,
  type DeliverablePhase,
  type DeliverableSignoff,
  type DeliverableStatus,
  type DigestFrequency,
  type DriveAccessStatus,
  type EffectiveRole,
  type EmailDigestSchedule,
  type FileMeta,
  type LegacyRoomSummary,
  type MemberRole,
  type Milestone,
  type MilestoneStatus,
  type PhaseRule,
  type ReviewComment,
  type RoomHealthStats,
  type RoomMember,
  type RoomTemplate,
  type SignoffDecision,
} from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Google Drive scope matching OAuth setup
const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/drive');
provider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Drive access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export async function logout(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function clampString(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function assertValidId(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > LIMITS.ID_MAX || !LIMITS.ID_REGEX.test(trimmed)) {
    throw new Error(`Invalid ${label}.`);
  }
  return trimmed;
}

function sanitizeHttpsUrl(url: string): string {
  const trimmed = url.trim().slice(0, LIMITS.URL_MAX);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function sanitizePhaseRules(rules: PhaseRule[]): PhaseRule[] {
  return rules
    .map((r) => ({
      keyword: r.keyword.trim().slice(0, 48),
      phase: r.phase,
    }))
    .filter((r) => r.keyword.length > 0)
    .slice(0, LIMITS.MAX_PHASE_RULES);
}

function emailToMemberKey(email: string): string {
  const normalized = email.trim().toLowerCase();
  let hex = '';
  for (let i = 0; i < normalized.length; i += 1) {
    hex += normalized.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return `m_${hex}`.slice(0, LIMITS.ID_MAX);
}

export function getEffectiveRole(
  room: DealRoom,
  user: User | null
): EffectiveRole {
  if (!user) return 'viewer';
  if (room.ownerId === user.uid) return 'owner';
  const email = (user.email ?? '').trim().toLowerCase();
  if (email && room.reviewerEmails.includes(email)) return 'reviewer';
  return 'viewer';
}

function mapRoomDoc(id: string, data: Record<string, unknown>): DealRoom {
  const sharedEmails = Array.isArray(data.sharedEmails)
    ? data.sharedEmails.map(String)
    : [];
  const viewerEmails = Array.isArray(data.viewerEmails)
    ? data.viewerEmails.map(String)
    : [];
  const reviewerEmails = Array.isArray(data.reviewerEmails)
    ? data.reviewerEmails.map(String)
    : [];
  const featuredFileIds = Array.isArray(data.featuredFileIds)
    ? data.featuredFileIds.map(String)
    : [];
  const phaseRules = Array.isArray(data.phaseRules)
    ? (data.phaseRules as PhaseRule[])
        .filter((r) => r && typeof r.keyword === 'string' && typeof r.phase === 'string')
        .slice(0, LIMITS.MAX_PHASE_RULES)
    : [];

  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    title: String(data.title ?? ''),
    clientName: String(data.clientName ?? ''),
    description: String(data.description ?? ''),
    driveFolderId: String(data.driveFolderId ?? ''),
    driveFolderName: String(data.driveFolderName ?? ''),
    accentTone: (data.accentTone as AccentTone) || 'cobalt',
    pinned: Boolean(data.pinned),
    approvalMode: (data.approvalMode as ApprovalMode) || 'single_status',
    logoUrl: String(data.logoUrl ?? ''),
    coverImageUrl: String(data.coverImageUrl ?? ''),
    sharedEmails,
    viewerEmails,
    reviewerEmails,
    featuredFileIds,
    phaseRules,
    archived: Boolean(data.archived),
    welcomeMessage: typeof data.welcomeMessage === 'string' ? data.welcomeMessage : '',
    targetDate: typeof data.targetDate === 'string' ? data.targetDate : '',
    keyContactName: typeof data.keyContactName === 'string' ? data.keyContactName : '',
    keyContactEmail: typeof data.keyContactEmail === 'string' ? data.keyContactEmail : '',
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

// ---------------- Deal Rooms (My Rooms + Shared With Me) ----------------

export async function listAllAccessibleRooms(user: User): Promise<{
  ownedRooms: DealRoom[];
  sharedRooms: DealRoom[];
}> {
  const uid = user.uid;
  const email = (user.email ?? '').trim().toLowerCase();

  let ownedRooms: DealRoom[] = [];
  let sharedRooms: DealRoom[] = [];

  try {
    const ownedQ = query(
      collection(db, 'rooms'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const ownedSnap = await getDocs(ownedQ);
    ownedRooms = ownedSnap.docs
      .map((d) => mapRoomDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'rooms');
  }

  if (email && user.emailVerified) {
    try {
      const sharedQ = query(
        collection(db, 'rooms'),
        where('sharedEmails', 'array-contains', email),
        limit(100)
      );
      const sharedSnap = await getDocs(sharedQ);
      const ownedIds = new Set(ownedRooms.map((r) => r.id));
      sharedRooms = sharedSnap.docs
        .map((d) => mapRoomDoc(d.id, d.data() as Record<string, unknown>))
        .filter((r) => !ownedIds.has(r.id))
        .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'rooms');
    }
  }

  return { ownedRooms, sharedRooms };
}

export async function createRoom(
  userId: string,
  input: {
    title: string;
    clientName: string;
    description: string;
    driveFolderId: string;
    driveFolderName: string;
    accentTone: AccentTone;
    approvalMode?: ApprovalMode;
    logoUrl?: string;
    coverImageUrl?: string;
    phaseRules?: PhaseRule[];
    welcomeMessage?: string;
    targetDate?: string;
    keyContactName?: string;
    keyContactEmail?: string;
  }
): Promise<DealRoom> {
  const path = 'rooms';
  const title = clampString(input.title, LIMITS.ROOM_TITLE_MAX);
  const clientName = clampString(input.clientName, LIMITS.CLIENT_NAME_MAX);
  const description = clampString(input.description, LIMITS.ROOM_DESCRIPTION_MAX);
  const driveFolderId = assertValidId(input.driveFolderId, 'Google Drive folder ID');
  const driveFolderName = clampString(input.driveFolderName, LIMITS.DRIVE_FOLDER_NAME_MAX);
  const approvalMode: ApprovalMode = input.approvalMode ?? 'single_status';
  const logoUrl = sanitizeHttpsUrl(input.logoUrl ?? '');
  const coverImageUrl = sanitizeHttpsUrl(input.coverImageUrl ?? '');
  const phaseRules = sanitizePhaseRules(input.phaseRules ?? []);
  const welcomeMessage = clampString(input.welcomeMessage ?? '', LIMITS.WELCOME_MESSAGE_MAX);
  const targetDate = clampString(input.targetDate ?? '', LIMITS.DUE_DATE_MAX);
  const keyContactName = clampString(input.keyContactName ?? '', LIMITS.KEY_CONTACT_NAME_MAX);
  const keyContactEmail = clampString(
    input.keyContactEmail ?? '',
    LIMITS.KEY_CONTACT_EMAIL_MAX
  ).toLowerCase();

  if (!title || !clientName || !driveFolderName) {
    throw new Error('Room title, client name, and Drive folder are required.');
  }

  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: userId,
      title,
      clientName,
      description,
      driveFolderId,
      driveFolderName,
      accentTone: input.accentTone,
      pinned: false,
      archived: false,
      approvalMode,
      logoUrl,
      coverImageUrl,
      sharedEmails: [],
      viewerEmails: [],
      reviewerEmails: [],
      featuredFileIds: [],
      phaseRules,
      welcomeMessage,
      targetDate,
      keyContactName,
      keyContactEmail,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date();
    return {
      id: ref.id,
      ownerId: userId,
      title,
      clientName,
      description,
      driveFolderId,
      driveFolderName,
      accentTone: input.accentTone,
      pinned: false,
      archived: false,
      approvalMode,
      logoUrl,
      coverImageUrl,
      sharedEmails: [],
      viewerEmails: [],
      reviewerEmails: [],
      featuredFileIds: [],
      phaseRules,
      welcomeMessage,
      targetDate,
      keyContactName,
      keyContactEmail,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function duplicateRoom(
  userId: string,
  source: DealRoom
): Promise<DealRoom> {
  const copyTitle = clampString(`Copy of ${source.title}`, LIMITS.ROOM_TITLE_MAX);
  const created = await createRoom(userId, {
    title: copyTitle,
    clientName: source.clientName,
    description: source.description,
    driveFolderId: source.driveFolderId,
    driveFolderName: source.driveFolderName,
    accentTone: source.accentTone,
    approvalMode: source.approvalMode,
    logoUrl: source.logoUrl,
    coverImageUrl: source.coverImageUrl,
    phaseRules: source.phaseRules,
    welcomeMessage: source.welcomeMessage ?? '',
    targetDate: source.targetDate ?? '',
    keyContactName: source.keyContactName ?? '',
    keyContactEmail: source.keyContactEmail ?? '',
  });

  try {
    const sourceMilestones = await listRoomMilestones(source.id);
    if (sourceMilestones.length > 0) {
      await Promise.all(
        sourceMilestones.map((m, idx) =>
          createMilestone(created.id, {
            title: m.title,
            dueDate: m.dueDate,
            status: 'pending',
            linkedFileIds: m.linkedFileIds,
            order: m.order ?? idx,
          })
        )
      );
    }
  } catch {
    // Non-fatal: room copy succeeded even if milestones couldn't be cloned
  }

  return created;
}

export async function updateRoomSettings(
  roomId: string,
  input: {
    title: string;
    clientName: string;
    description: string;
    driveFolderId: string;
    driveFolderName: string;
    accentTone: AccentTone;
    approvalMode: ApprovalMode;
    logoUrl: string;
    coverImageUrl: string;
    phaseRules: PhaseRule[];
    welcomeMessage?: string;
    targetDate?: string;
    keyContactName?: string;
    keyContactEmail?: string;
  }
): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, path), {
      title: clampString(input.title, LIMITS.ROOM_TITLE_MAX),
      clientName: clampString(input.clientName, LIMITS.CLIENT_NAME_MAX),
      description: clampString(input.description, LIMITS.ROOM_DESCRIPTION_MAX),
      driveFolderId: assertValidId(input.driveFolderId, 'Google Drive folder ID'),
      driveFolderName: clampString(input.driveFolderName, LIMITS.DRIVE_FOLDER_NAME_MAX),
      accentTone: input.accentTone,
      approvalMode: input.approvalMode,
      logoUrl: sanitizeHttpsUrl(input.logoUrl),
      coverImageUrl: sanitizeHttpsUrl(input.coverImageUrl),
      phaseRules: sanitizePhaseRules(input.phaseRules),
      welcomeMessage: clampString(input.welcomeMessage ?? '', LIMITS.WELCOME_MESSAGE_MAX),
      targetDate: clampString(input.targetDate ?? '', LIMITS.DUE_DATE_MAX),
      keyContactName: clampString(input.keyContactName ?? '', LIMITS.KEY_CONTACT_NAME_MAX),
      keyContactEmail: clampString(
        input.keyContactEmail ?? '',
        LIMITS.KEY_CONTACT_EMAIL_MAX
      ).toLowerCase(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleRoomPin(roomId: string, pinned: boolean): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, path), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleRoomArchived(roomId: string, archived: boolean): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, path), {
      archived,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFeaturedFiles(
  roomId: string,
  featuredFileIds: string[]
): Promise<string[]> {
  const path = `rooms/${roomId}`;
  const cleaned = Array.from(new Set(featuredFileIds))
    .filter((id) => LIMITS.ID_REGEX.test(id))
    .slice(0, LIMITS.MAX_FEATURED_FILES);
  try {
    await updateDoc(doc(db, path), {
      featuredFileIds: cleaned,
      updatedAt: serverTimestamp(),
    });
    return cleaned;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRoom(roomId: string): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------- Room Health Stats (Lightweight Aggregates) ----------------

export async function loadRoomHealthStats(roomId: string): Promise<RoomHealthStats> {
  try {
    const [metaSnap, commentsSnap, milestonesSnap] = await Promise.all([
      getDocs(query(collection(db, `rooms/${roomId}/fileMeta`), limit(200))),
      getDocs(query(collection(db, `rooms/${roomId}/comments`), limit(200))),
      getDocs(query(collection(db, `rooms/${roomId}/milestones`), limit(50))),
    ]);

    const todayIso = new Date().toISOString().slice(0, 10);
    let approvedCount = 0;
    let inReviewCount = 0;
    let changesRequestedCount = 0;
    const changesFiles: Array<{ fileId: string; status: DeliverableStatus }> = [];
    const overdueDeliverables: Array<{
      fileId: string;
      dueDate: string;
      status: DeliverableStatus;
      summaryNote: string;
    }> = [];
    for (const d of metaSnap.docs) {
      const data = d.data();
      const s = (data.status as DeliverableStatus) || 'draft';
      const fileId = String(data.fileId ?? d.id);
      if (s === 'approved') approvedCount += 1;
      else if (s === 'in_review') inReviewCount += 1;
      else if (s === 'changes_requested') {
        changesRequestedCount += 1;
        changesFiles.push({
          fileId,
          status: 'changes_requested',
        });
      }
      const dueDate = String(data.dueDate ?? '').trim();
      if (dueDate && dueDate < todayIso && s !== 'approved') {
        overdueDeliverables.push({
          fileId,
          dueDate,
          status: s,
          summaryNote: String(data.summaryNote ?? ''),
        });
      }
    }

    let openNotesCount = 0;
    const openCommentsMeta: Array<{ authorUid: string; createdAtMs: number }> = [];
    const openNotesItems: Array<{
      id: string;
      fileId: string;
      fileName: string;
      body: string;
      authorName: string;
      createdAtMs?: number;
    }> = [];
    for (const d of commentsSnap.docs) {
      const data = d.data();
      if (data.status === 'open') {
        openNotesCount += 1;
        const createdAt = toDate(data.createdAt);
        const createdAtMs = createdAt ? createdAt.getTime() : 0;
        openCommentsMeta.push({
          authorUid: String(data.authorUid ?? ''),
          createdAtMs,
        });
        openNotesItems.push({
          id: d.id,
          fileId: String(data.fileId ?? ''),
          fileName: String(data.fileName ?? 'Deliverable'),
          body: String(data.body ?? ''),
          authorName: String(data.authorName ?? 'Collaborator'),
          createdAtMs,
        });
      }
    }

    let completedMilestones = 0;
    const overdueMilestones: Array<{ id: string; title: string; dueDate: string }> = [];
    const pendingMilestones: Array<{
      id: string;
      title: string;
      dueDate: string;
      status: MilestoneStatus;
      overdue: boolean;
      linkedCount: number;
    }> = [];
    for (const d of milestonesSnap.docs) {
      const data = d.data();
      const status = (data.status as MilestoneStatus) || 'pending';
      if (status === 'completed') {
        completedMilestones += 1;
      } else {
        const dueDate = String(data.dueDate ?? '').trim();
        const overdue = Boolean(dueDate && dueDate < todayIso);
        const title = String(data.title ?? 'Milestone');
        const linkedCount = Array.isArray(data.linkedFileIds) ? data.linkedFileIds.length : 0;
        pendingMilestones.push({
          id: d.id,
          title,
          dueDate,
          status,
          overdue,
          linkedCount,
        });
        if (overdue) {
          overdueMilestones.push({
            id: d.id,
            title,
            dueDate,
          });
        }
      }
    }

    return {
      approvedCount,
      inReviewCount,
      changesRequestedCount,
      openNotesCount,
      openCommentsMeta,
      totalMilestones: milestonesSnap.size,
      completedMilestones,
      overdueMilestones,
      pendingMilestones,
      overdueDeliverables,
      changesFiles,
      openNotesItems,
    };
  } catch {
    return {
      approvedCount: 0,
      inReviewCount: 0,
      changesRequestedCount: 0,
      openNotesCount: 0,
      totalMilestones: 0,
      completedMilestones: 0,
      overdueMilestones: [],
      pendingMilestones: [],
      overdueDeliverables: [],
      changesFiles: [],
      openNotesItems: [],
    };
  }
}

// ---------------- Collaborator Members ----------------

export async function listRoomMembers(roomId: string): Promise<RoomMember[]> {
  const path = `rooms/${roomId}/members`;
  try {
    const q = query(collection(db, path), limit(LIMITS.MAX_COLLABORATORS));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        roomId: String(data.roomId ?? roomId),
        email: String(data.email ?? ''),
        displayName: String(data.displayName ?? ''),
        role: (data.role as MemberRole) || 'viewer',
        drivePermissionId: String(data.drivePermissionId ?? ''),
        driveAccessStatus: (data.driveAccessStatus as DriveAccessStatus) || 'manual',
        invitedBy: String(data.invitedBy ?? ''),
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      } satisfies RoomMember;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertRoomMember(
  room: DealRoom,
  invitedByUid: string,
  input: {
    email: string;
    displayName: string;
    role: MemberRole;
    drivePermissionId: string;
    driveAccessStatus: DriveAccessStatus;
  }
): Promise<{
  member: RoomMember;
  sharedEmails: string[];
  viewerEmails: string[];
  reviewerEmails: string[];
}> {
  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes('@') || email.length > LIMITS.AUTHOR_EMAIL_MAX) {
    throw new Error('Please enter a valid email address.');
  }

  const viewerSet = new Set(room.viewerEmails.map((e) => e.toLowerCase()));
  const reviewerSet = new Set(room.reviewerEmails.map((e) => e.toLowerCase()));

  viewerSet.delete(email);
  reviewerSet.delete(email);
  if (input.role === 'reviewer') reviewerSet.add(email);
  else viewerSet.add(email);

  const sharedSet = new Set([...viewerSet, ...reviewerSet]);
  if (sharedSet.size > LIMITS.MAX_COLLABORATORS) {
    throw new Error(`Maximum of ${LIMITS.MAX_COLLABORATORS} collaborators per room.`);
  }

  const sharedEmails = Array.from(sharedSet);
  const viewerEmails = Array.from(viewerSet);
  const reviewerEmails = Array.from(reviewerSet);
  const memberId = emailToMemberKey(email);
  const memberPath = `rooms/${room.id}/members/${memberId}`;
  const roomPath = `rooms/${room.id}`;

  try {
    const batch = writeBatch(db);
    const existingMember =
      room.viewerEmails.includes(email) || room.reviewerEmails.includes(email);

    if (existingMember) {
      batch.update(doc(db, memberPath), {
        displayName: clampString(input.displayName, LIMITS.AUTHOR_NAME_MAX),
        role: input.role,
        drivePermissionId: clampString(input.drivePermissionId, LIMITS.ID_MAX),
        driveAccessStatus: input.driveAccessStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, memberPath), {
        roomId: room.id,
        email,
        displayName: clampString(input.displayName, LIMITS.AUTHOR_NAME_MAX),
        role: input.role,
        drivePermissionId: clampString(input.drivePermissionId, LIMITS.ID_MAX),
        driveAccessStatus: input.driveAccessStatus,
        invitedBy: invitedByUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, roomPath), {
      sharedEmails,
      viewerEmails,
      reviewerEmails,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    const now = new Date();
    return {
      member: {
        id: memberId,
        roomId: room.id,
        email,
        displayName: clampString(input.displayName, LIMITS.AUTHOR_NAME_MAX),
        role: input.role,
        drivePermissionId: clampString(input.drivePermissionId, LIMITS.ID_MAX),
        driveAccessStatus: input.driveAccessStatus,
        invitedBy: invitedByUid,
        createdAt: now,
        updatedAt: now,
      },
      sharedEmails,
      viewerEmails,
      reviewerEmails,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, memberPath);
  }
}

export async function removeRoomMember(
  room: DealRoom,
  member: RoomMember
): Promise<{
  sharedEmails: string[];
  viewerEmails: string[];
  reviewerEmails: string[];
}> {
  const email = member.email.toLowerCase();
  const sharedEmails = room.sharedEmails.filter((e) => e.toLowerCase() !== email);
  const viewerEmails = room.viewerEmails.filter((e) => e.toLowerCase() !== email);
  const reviewerEmails = room.reviewerEmails.filter((e) => e.toLowerCase() !== email);
  const path = `rooms/${room.id}/members/${member.id}`;

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, path));
    batch.update(doc(db, `rooms/${room.id}`), {
      sharedEmails,
      viewerEmails,
      reviewerEmails,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { sharedEmails, viewerEmails, reviewerEmails };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------- File Metadata (Phase, Summary Note, Status) ----------------

export async function listRoomFileMeta(
  roomId: string
): Promise<Record<string, FileMeta>> {
  const path = `rooms/${roomId}/fileMeta`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(500)));
    const map: Record<string, FileMeta> = {};
    for (const d of snap.docs) {
      const data = d.data();
      map[d.id] = {
        fileId: String(data.fileId ?? d.id),
        roomId: String(data.roomId ?? roomId),
        phase: (data.phase as DeliverablePhase) || 'deliverables',
        summaryNote: String(data.summaryNote ?? ''),
        status: (data.status as DeliverableStatus) || 'draft',
        dueDate: data.dueDate ? String(data.dueDate) : '',
        lastStatusBy: String(data.lastStatusBy ?? ''),
        lastStatusAt: toDate(data.lastStatusAt),
        updatedAt: toDate(data.updatedAt),
      };
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeRoomFileMeta(
  roomId: string,
  onMeta: (meta: Record<string, FileMeta>) => void,
  onError: (err: Error) => void
): () => void {
  const path = `rooms/${roomId}/fileMeta`;
  const q = query(collection(db, path), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, FileMeta> = {};
      for (const d of snap.docs) {
        const data = d.data();
        map[d.id] = {
          fileId: String(data.fileId ?? d.id),
          roomId: String(data.roomId ?? roomId),
          phase: (data.phase as DeliverablePhase) || 'deliverables',
          summaryNote: String(data.summaryNote ?? ''),
          status: (data.status as DeliverableStatus) || 'draft',
          dueDate: data.dueDate ? String(data.dueDate) : '',
          lastStatusBy: String(data.lastStatusBy ?? ''),
          lastStatusAt: toDate(data.lastStatusAt),
          updatedAt: toDate(data.updatedAt),
        };
      }
      onMeta(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveFileMeta(
  roomId: string,
  fileId: string,
  input: {
    phase: DeliverablePhase;
    summaryNote: string;
    status: DeliverableStatus;
    dueDate?: string;
    lastStatusBy: string;
  },
  existing?: FileMeta | null
): Promise<FileMeta> {
  const safeFileId = assertValidId(fileId, 'file ID');
  const path = `rooms/${roomId}/fileMeta/${safeFileId}`;
  const summaryNote = clampString(input.summaryNote, LIMITS.SUMMARY_NOTE_MAX);
  const lastStatusBy = clampString(input.lastStatusBy, LIMITS.AUTHOR_NAME_MAX);
  const dueDate = clampString(input.dueDate ?? '', LIMITS.DUE_DATE_MAX);
  try {
    if (existing) {
      await updateDoc(doc(db, path), {
        phase: input.phase,
        summaryNote,
        status: input.status,
        dueDate,
        lastStatusBy,
        lastStatusAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        roomId,
        fileId: safeFileId,
        phase: input.phase,
        summaryNote,
        status: input.status,
        dueDate,
        lastStatusBy,
        lastStatusAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const now = new Date();
    return {
      fileId: safeFileId,
      roomId,
      phase: input.phase,
      summaryNote,
      status: input.status,
      dueDate,
      lastStatusBy,
      lastStatusAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateFileStatusOnly(
  roomId: string,
  fileId: string,
  defaultPhase: DeliverablePhase,
  status: DeliverableStatus,
  actorName: string,
  existing?: FileMeta | null
): Promise<FileMeta> {
  const safeFileId = assertValidId(fileId, 'file ID');
  const path = `rooms/${roomId}/fileMeta/${safeFileId}`;
  const lastStatusBy = clampString(actorName, LIMITS.AUTHOR_NAME_MAX);
  try {
    if (existing) {
      await updateDoc(doc(db, path), {
        status,
        lastStatusBy,
        lastStatusAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        roomId,
        fileId: safeFileId,
        phase: defaultPhase,
        summaryNote: '',
        status,
        lastStatusBy,
        lastStatusAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const now = new Date();
    return {
      fileId: safeFileId,
      roomId,
      phase: existing?.phase ?? defaultPhase,
      summaryNote: existing?.summaryNote ?? '',
      status,
      dueDate: existing?.dueDate ?? '',
      lastStatusBy,
      lastStatusAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------- Per-Reviewer Sign-Offs ----------------

export async function listFileSignoffs(
  roomId: string,
  fileId: string
): Promise<DeliverableSignoff[]> {
  const safeFileId = assertValidId(fileId, 'file ID');
  const path = `rooms/${roomId}/fileMeta/${safeFileId}/signoffs`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        roomId: String(data.roomId ?? roomId),
        fileId: String(data.fileId ?? safeFileId),
        reviewerUid: String(data.reviewerUid ?? d.id),
        reviewerEmail: String(data.reviewerEmail ?? ''),
        reviewerName: String(data.reviewerName ?? 'Reviewer'),
        decision: (data.decision as SignoffDecision) || 'recommended',
        note: String(data.note ?? ''),
        updatedAt: toDate(data.updatedAt),
      } satisfies DeliverableSignoff;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listRoomSignoffs(
  roomId: string,
  fileIds: string[]
): Promise<Record<string, DeliverableSignoff[]>> {
  const uniqueIds = Array.from(new Set(fileIds)).slice(0, 80);
  const result: Record<string, DeliverableSignoff[]> = {};
  const chunkSize = 10;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const entries = await Promise.all(
      chunk.map(async (fid) => {
        try {
          const list = await listFileSignoffs(roomId, fid);
          return [fid, list] as const;
        } catch {
          return [fid, [] as DeliverableSignoff[]] as const;
        }
      })
    );
    for (const [fid, list] of entries) {
      if (list.length > 0) {
        result[fid] = list.sort((a, b) => {
          const ta = a.updatedAt?.getTime() ?? 0;
          const tb = b.updatedAt?.getTime() ?? 0;
          return tb - ta;
        });
      }
    }
  }
  return result;
}

export function subscribeFileSignoffs(
  roomId: string,
  fileId: string,
  onSignoffs: (signoffs: DeliverableSignoff[]) => void,
  onError: (err: Error) => void
): () => void {
  const safeFileId = assertValidId(fileId, 'file ID');
  const path = `rooms/${roomId}/fileMeta/${safeFileId}/signoffs`;
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          roomId: String(data.roomId ?? roomId),
          fileId: String(data.fileId ?? safeFileId),
          reviewerUid: String(data.reviewerUid ?? d.id),
          reviewerEmail: String(data.reviewerEmail ?? ''),
          reviewerName: String(data.reviewerName ?? 'Reviewer'),
          decision: (data.decision as SignoffDecision) || 'recommended',
          note: String(data.note ?? ''),
          updatedAt: toDate(data.updatedAt),
        } satisfies DeliverableSignoff;
      });
      onSignoffs(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveFileSignoff(
  roomId: string,
  fileId: string,
  user: User,
  decision: SignoffDecision,
  note: string,
  hasExisting: boolean
): Promise<DeliverableSignoff> {
  const safeFileId = assertValidId(fileId, 'file ID');
  const signoffId = assertValidId(user.uid, 'user ID');
  const path = `rooms/${roomId}/fileMeta/${safeFileId}/signoffs/${signoffId}`;
  const reviewerEmail = (user.email ?? '').trim().toLowerCase();
  const reviewerName = clampString(
    user.displayName || reviewerEmail || 'Reviewer',
    LIMITS.AUTHOR_NAME_MAX
  );
  const cleanNote = clampString(note, LIMITS.SIGNOFF_NOTE_MAX);

  try {
    if (hasExisting) {
      await updateDoc(doc(db, path), {
        decision,
        note: cleanNote,
        reviewerName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        roomId,
        fileId: safeFileId,
        reviewerUid: user.uid,
        reviewerEmail,
        reviewerName,
        decision,
        note: cleanNote,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: signoffId,
      roomId,
      fileId: safeFileId,
      reviewerUid: user.uid,
      reviewerEmail,
      reviewerName,
      decision,
      note: cleanNote,
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------- Review Comments ----------------

export async function listRoomComments(roomId: string): Promise<ReviewComment[]> {
  const path = `rooms/${roomId}/comments`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(300)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          roomId: String(data.roomId ?? roomId),
          fileId: String(data.fileId ?? ''),
          fileName: String(data.fileName ?? ''),
          authorUid: String(data.authorUid ?? ''),
          authorName: String(data.authorName ?? 'User'),
          authorEmail: String(data.authorEmail ?? ''),
          body: String(data.body ?? ''),
          status: (data.status as CommentStatus) || 'open',
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        } satisfies ReviewComment;
      })
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeRoomComments(
  roomId: string,
  onComments: (comments: ReviewComment[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `rooms/${roomId}/comments`;
  const q = query(collection(db, path), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            roomId: String(data.roomId ?? roomId),
            fileId: String(data.fileId ?? ''),
            fileName: String(data.fileName ?? ''),
            authorUid: String(data.authorUid ?? ''),
            authorName: String(data.authorName ?? 'User'),
            authorEmail: String(data.authorEmail ?? ''),
            body: String(data.body ?? ''),
            status: (data.status as CommentStatus) || 'open',
            createdAt: toDate(data.createdAt),
            updatedAt: toDate(data.updatedAt),
          } satisfies ReviewComment;
        })
        .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
      onComments(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function addReviewComment(
  roomId: string,
  user: User,
  input: { fileId: string; fileName: string; body: string }
): Promise<ReviewComment> {
  const path = `rooms/${roomId}/comments`;
  const body = clampString(input.body, LIMITS.COMMENT_BODY_MAX);
  if (!body) throw new Error('Comment cannot be empty.');
  const fileId = assertValidId(input.fileId, 'file ID');
  const fileName = clampString(input.fileName, LIMITS.FILE_NAME_MAX) || 'Untitled file';
  const authorEmail = (user.email ?? '').trim().toLowerCase();
  const authorName = clampString(
    user.displayName || authorEmail || 'Reviewer',
    LIMITS.AUTHOR_NAME_MAX
  );

  try {
    const ref = await addDoc(collection(db, path), {
      roomId,
      fileId,
      fileName,
      authorUid: user.uid,
      authorName,
      authorEmail,
      body,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date();
    return {
      id: ref.id,
      roomId,
      fileId,
      fileName,
      authorUid: user.uid,
      authorName,
      authorEmail,
      body,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function setCommentStatus(
  roomId: string,
  commentId: string,
  status: CommentStatus
): Promise<void> {
  const path = `rooms/${roomId}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, path), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReviewComment(
  roomId: string,
  commentId: string
): Promise<void> {
  const path = `rooms/${roomId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function resolveAllFileComments(
  roomId: string,
  commentIds: string[]
): Promise<void> {
  const path = `rooms/${roomId}/comments`;
  const uniqueIds = Array.from(new Set(commentIds)).slice(0, 400);
  if (uniqueIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of uniqueIds) {
      batch.update(doc(db, `${path}/${id}`), {
        status: 'resolved',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------- Milestones Checklist ----------------

export async function listRoomMilestones(roomId: string): Promise<Milestone[]> {
  const path = `rooms/${roomId}/milestones`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          roomId: String(data.roomId ?? roomId),
          title: String(data.title ?? ''),
          dueDate: String(data.dueDate ?? ''),
          status: (data.status as MilestoneStatus) || 'pending',
          linkedFileIds: Array.isArray(data.linkedFileIds)
            ? data.linkedFileIds.map(String).slice(0, LIMITS.MAX_MILESTONE_LINKS)
            : [],
          order: typeof data.order === 'number' ? data.order : 0,
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        } satisfies Milestone;
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeRoomMilestones(
  roomId: string,
  onMilestones: (milestones: Milestone[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `rooms/${roomId}/milestones`;
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            roomId: String(data.roomId ?? roomId),
            title: String(data.title ?? ''),
            dueDate: String(data.dueDate ?? ''),
            status: (data.status as MilestoneStatus) || 'pending',
            linkedFileIds: Array.isArray(data.linkedFileIds)
              ? data.linkedFileIds.map(String).slice(0, LIMITS.MAX_MILESTONE_LINKS)
              : [],
            order: typeof data.order === 'number' ? data.order : 0,
            createdAt: toDate(data.createdAt),
            updatedAt: toDate(data.updatedAt),
          } satisfies Milestone;
        })
        .sort((a, b) => a.order - b.order);
      onMilestones(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createMilestone(
  roomId: string,
  input: {
    title: string;
    dueDate: string;
    status: MilestoneStatus;
    linkedFileIds: string[];
    order: number;
  }
): Promise<Milestone> {
  const path = `rooms/${roomId}/milestones`;
  const title = clampString(input.title, LIMITS.MILESTONE_TITLE_MAX);
  if (!title) throw new Error('Milestone title is required.');
  const dueDate = clampString(input.dueDate, LIMITS.DUE_DATE_MAX);
  const linkedFileIds = Array.from(new Set(input.linkedFileIds))
    .filter((id) => LIMITS.ID_REGEX.test(id))
    .slice(0, LIMITS.MAX_MILESTONE_LINKS);

  try {
    const ref = await addDoc(collection(db, path), {
      roomId,
      title,
      dueDate,
      status: input.status,
      linkedFileIds,
      order: input.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date();
    return {
      id: ref.id,
      roomId,
      title,
      dueDate,
      status: input.status,
      linkedFileIds,
      order: input.order,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMilestone(
  roomId: string,
  milestoneId: string,
  input: {
    title: string;
    dueDate: string;
    status: MilestoneStatus;
    linkedFileIds: string[];
    order: number;
  }
): Promise<void> {
  const path = `rooms/${roomId}/milestones/${milestoneId}`;
  try {
    await updateDoc(doc(db, path), {
      title: clampString(input.title, LIMITS.MILESTONE_TITLE_MAX),
      dueDate: clampString(input.dueDate, LIMITS.DUE_DATE_MAX),
      status: input.status,
      linkedFileIds: Array.from(new Set(input.linkedFileIds))
        .filter((id) => LIMITS.ID_REGEX.test(id))
        .slice(0, LIMITS.MAX_MILESTONE_LINKS),
      order: input.order,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeMilestoneById(
  roomId: string,
  milestoneId: string
): Promise<void> {
  const path = `rooms/${roomId}/milestones/${milestoneId}`;
  try {
    await updateDoc(doc(db, path), {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMilestone(
  roomId: string,
  milestoneId: string
): Promise<void> {
  const path = `rooms/${roomId}/milestones/${milestoneId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function reorderMilestones(
  roomId: string,
  ordered: Milestone[]
): Promise<void> {
  const path = `rooms/${roomId}/milestones`;
  if (ordered.length === 0) return;
  try {
    const batch = writeBatch(db);
    ordered.forEach((m, idx) => {
      batch.update(doc(db, `${path}/${m.id}`), {
        title: m.title,
        dueDate: m.dueDate,
        status: m.status,
        linkedFileIds: m.linkedFileIds,
        order: idx,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------- Real-Time Activity Audit Log ----------------

export async function logAuditEvent(
  room: DealRoom,
  user: User,
  input: {
    type: AuditEventType;
    targetId?: string;
    targetName?: string;
    detail?: string;
  }
): Promise<void> {
  const path = `rooms/${room.id}/auditEvents`;
  const actorEmail = (user.email ?? '').trim().toLowerCase();
  if (!actorEmail || !user.emailVerified) return;

  const actorRole = getEffectiveRole(room, user);
  const actorName =
    clampString(user.displayName || actorEmail, LIMITS.AUTHOR_NAME_MAX) || 'Collaborator';
  const rawTargetId = (input.targetId ?? '').trim();
  const targetId =
    rawTargetId && rawTargetId.length <= LIMITS.ID_MAX && LIMITS.ID_REGEX.test(rawTargetId)
      ? rawTargetId
      : '';
  const targetName = clampString(input.targetName ?? '', LIMITS.AUDIT_TARGET_NAME_MAX);
  const detail = clampString(input.detail ?? '', LIMITS.AUDIT_DETAIL_MAX);

  try {
    await addDoc(collection(db, path), {
      roomId: room.id,
      type: input.type,
      actorUid: user.uid,
      actorName,
      actorEmail,
      actorRole,
      targetId,
      targetName,
      detail,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeRoomAuditEvents(
  roomId: string,
  maxCount: number,
  onEvents: (events: AuditEvent[], fromCache: boolean) => void,
  onError: (err: Error) => void
): () => void {
  const path = `rooms/${roomId}/auditEvents`;
  const boundedLimit = Math.max(10, Math.min(maxCount, 300));
  const q = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(boundedLimit)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const events: AuditEvent[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          roomId: String(data.roomId ?? roomId),
          type: (data.type as AuditEventType) || 'room_visit',
          actorUid: String(data.actorUid ?? ''),
          actorName: String(data.actorName ?? 'Collaborator'),
          actorEmail: String(data.actorEmail ?? ''),
          actorRole: (data.actorRole as EffectiveRole) || 'viewer',
          targetId: String(data.targetId ?? ''),
          targetName: String(data.targetName ?? ''),
          detail: String(data.detail ?? ''),
          createdAt: toDate(data.createdAt) ?? new Date(),
        };
      });
      onEvents(events, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// ---------------- Legacy v1 Private Rooms Migration ----------------

export async function listLegacyRooms(userId: string): Promise<LegacyRoomSummary[]> {
  try {
    const q = query(
      collection(db, `users/${userId}/rooms`),
      where('ownerId', '==', userId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        clientName: String(data.clientName ?? ''),
        description: String(data.description ?? ''),
        driveFolderId: String(data.driveFolderId ?? ''),
        driveFolderName: String(data.driveFolderName ?? ''),
        accentTone: (data.accentTone as AccentTone) || 'cobalt',
        pinned: Boolean(data.pinned),
      };
    });
  } catch {
    return [];
  }
}

export async function migrateLegacyRoom(
  user: User,
  legacy: LegacyRoomSummary
): Promise<DealRoom> {
  const newRoom = await createRoom(user.uid, {
    title: legacy.title,
    clientName: legacy.clientName,
    description: legacy.description,
    driveFolderId: legacy.driveFolderId,
    driveFolderName: legacy.driveFolderName,
    accentTone: legacy.accentTone,
  });

  if (legacy.pinned) {
    await toggleRoomPin(newRoom.id, true);
    newRoom.pinned = true;
  }

  // Copy fileMeta
  const oldMetaSnap = await getDocs(
    query(
      collection(db, `users/${user.uid}/rooms/${legacy.id}/fileMeta`),
      where('ownerId', '==', user.uid),
      limit(200)
    )
  ).catch(() => null);

  if (oldMetaSnap) {
    for (const d of oldMetaSnap.docs) {
      const data = d.data();
      await saveFileMeta(
        newRoom.id,
        String(data.fileId ?? d.id),
        {
          phase: (data.phase as DeliverablePhase) || 'deliverables',
          summaryNote: String(data.summaryNote ?? ''),
          status: 'draft',
          lastStatusBy: user.displayName || user.email || 'Owner',
        },
        null
      ).catch(() => {});
      await deleteDoc(d.ref).catch(() => {});
    }
  }

  // Copy comments
  const oldCommentsSnap = await getDocs(
    query(
      collection(db, `users/${user.uid}/rooms/${legacy.id}/comments`),
      where('ownerId', '==', user.uid),
      limit(200)
    )
  ).catch(() => null);

  if (oldCommentsSnap) {
    for (const d of oldCommentsSnap.docs) {
      const data = d.data();
      const created = await addReviewComment(newRoom.id, user, {
        fileId: String(data.fileId ?? ''),
        fileName: String(data.fileName ?? 'Untitled'),
        body: String(data.body ?? ''),
      }).catch(() => null);
      if (created && data.status === 'resolved') {
        await setCommentStatus(newRoom.id, created.id, 'resolved').catch(() => {});
      }
      await deleteDoc(d.ref).catch(() => {});
    }
  }

  await deleteDoc(doc(db, `users/${user.uid}/rooms/${legacy.id}`)).catch(() => {});
  return newRoom;
}

// ---------------- Reusable Room Templates (Owner-Only) ----------------

export async function listRoomTemplates(userId: string): Promise<RoomTemplate[]> {
  const path = `users/${userId}/roomTemplates`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', userId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const phaseRules = Array.isArray(data.phaseRules)
          ? (data.phaseRules as PhaseRule[])
              .filter((r) => r && typeof r.keyword === 'string' && typeof r.phase === 'string')
              .slice(0, LIMITS.MAX_PHASE_RULES)
          : [];
        const milestoneTitles = Array.isArray(data.milestoneTitles)
          ? data.milestoneTitles.map(String).filter(Boolean).slice(0, LIMITS.MAX_TEMPLATE_MILESTONES)
          : [];
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? userId),
          name: String(data.name ?? 'Untitled Template'),
          description: String(data.description ?? ''),
          accentTone: (data.accentTone as AccentTone) || 'cobalt',
          approvalMode: (data.approvalMode as ApprovalMode) || 'single_status',
          phaseRules,
          milestoneTitles,
          createdAt: toDate(data.createdAt),
        } satisfies RoomTemplate;
      })
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  } catch {
    return [];
  }
}

export async function createRoomTemplate(
  userId: string,
  input: {
    name: string;
    description?: string;
    accentTone: AccentTone;
    approvalMode: ApprovalMode;
    phaseRules: PhaseRule[];
    milestoneTitles: string[];
  }
): Promise<RoomTemplate> {
  const path = `users/${userId}/roomTemplates`;
  const name = clampString(input.name, LIMITS.TEMPLATE_NAME_MAX);
  if (!name) throw new Error('Template name is required.');
  const description = clampString(input.description ?? '', LIMITS.TEMPLATE_DESC_MAX);
  const phaseRules = sanitizePhaseRules(input.phaseRules);
  const milestoneTitles = input.milestoneTitles
    .map((t) => clampString(t, LIMITS.MILESTONE_TITLE_MAX))
    .filter(Boolean)
    .slice(0, LIMITS.MAX_TEMPLATE_MILESTONES);

  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: userId,
      name,
      description,
      accentTone: input.accentTone,
      approvalMode: input.approvalMode,
      phaseRules,
      milestoneTitles,
      createdAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      ownerId: userId,
      name,
      description,
      accentTone: input.accentTone,
      approvalMode: input.approvalMode,
      phaseRules,
      milestoneTitles,
      createdAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteRoomTemplate(
  userId: string,
  templateId: string
): Promise<void> {
  const path = `users/${userId}/roomTemplates/${templateId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------- Automated Email Digest Schedules (Owner-Only) ----------------

export const DEFAULT_DIGEST_SCHEDULE_ID = 'default';

function mapDigestSchedule(id: string, roomId: string, ownerId: string, data: Record<string, unknown>): EmailDigestSchedule {
  const rawFreq = String(data.frequency ?? 'weekly');
  const frequency: DigestFrequency =
    rawFreq === 'daily' || rawFreq === 'weekly' || rawFreq === 'biweekly' || rawFreq === 'monthly'
      ? rawFreq
      : 'weekly';
  const rawRecipients = Array.isArray(data.recipients)
    ? data.recipients
        .map((r) => String(r).trim().toLowerCase())
        .filter((r) => r.includes('@'))
        .slice(0, LIMITS.MAX_DIGEST_RECIPIENTS)
    : [];
  const rawDayOfWeek = Number(data.dayOfWeek);
  const rawDayOfMonth = Number(data.dayOfMonth);
  const rawLookback = Number(data.lookbackDays);
  const sendTimeRaw = String(data.sendTime ?? '09:00');
  const sendTime = /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(sendTimeRaw) ? sendTimeRaw : '09:00';

  return {
    id,
    roomId: String(data.roomId ?? roomId),
    ownerId: String(data.ownerId ?? ownerId),
    enabled: Boolean(data.enabled),
    frequency,
    dayOfWeek: Number.isFinite(rawDayOfWeek) ? Math.min(6, Math.max(0, Math.round(rawDayOfWeek))) : 1,
    dayOfMonth: Number.isFinite(rawDayOfMonth) ? Math.min(28, Math.max(1, Math.round(rawDayOfMonth))) : 1,
    sendTime,
    timezone: clampString(String(data.timezone ?? 'UTC'), LIMITS.DIGEST_TIMEZONE_MAX) || 'UTC',
    recipients: rawRecipients,
    lookbackDays: Number.isFinite(rawLookback) ? Math.min(90, Math.max(1, Math.round(rawLookback))) : 7,
    includeEngagement: data.includeEngagement !== false,
    includeReviews: data.includeReviews !== false,
    includeSignoffs: data.includeSignoffs !== false,
    includeMilestones: data.includeMilestones !== false,
    customIntro: clampString(String(data.customIntro ?? ''), LIMITS.DIGEST_INTRO_MAX),
    nextRunIso: clampString(String(data.nextRunIso ?? ''), LIMITS.DIGEST_ISO_MAX),
    lastSentIso: clampString(String(data.lastSentIso ?? ''), LIMITS.DIGEST_ISO_MAX),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function getRoomDigestSchedule(
  roomId: string,
  ownerId: string
): Promise<EmailDigestSchedule | null> {
  const safeRoomId = assertValidId(roomId, 'room ID');
  const path = `rooms/${safeRoomId}/digestSchedules`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(1)));
    if (snap.empty) return null;
    const d = snap.docs[0];
    return mapDigestSchedule(d.id, safeRoomId, ownerId, d.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRoomDigestSchedule(
  roomId: string,
  ownerId: string,
  input: {
    enabled: boolean;
    frequency: DigestFrequency;
    dayOfWeek: number;
    dayOfMonth: number;
    sendTime: string;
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
  },
  existing: EmailDigestSchedule | null
): Promise<EmailDigestSchedule> {
  const safeRoomId = assertValidId(roomId, 'room ID');
  const safeOwnerId = assertValidId(ownerId, 'owner ID');
  const scheduleId = existing?.id ? assertValidId(existing.id, 'schedule ID') : DEFAULT_DIGEST_SCHEDULE_ID;
  const path = `rooms/${safeRoomId}/digestSchedules/${scheduleId}`;

  const sanitizedRecipients = Array.from(
    new Set(
      input.recipients
        .map((r) => clampString(r.trim().toLowerCase(), LIMITS.AUTHOR_EMAIL_MAX))
        .filter((r) => r.includes('@') && r.length >= 3)
    )
  ).slice(0, LIMITS.MAX_DIGEST_RECIPIENTS);

  const payload = {
    enabled: Boolean(input.enabled),
    frequency: input.frequency,
    dayOfWeek: Math.min(6, Math.max(0, Math.round(input.dayOfWeek))),
    dayOfMonth: Math.min(28, Math.max(1, Math.round(input.dayOfMonth))),
    sendTime: /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(input.sendTime) ? input.sendTime : '09:00',
    timezone: clampString(input.timezone.trim() || 'UTC', LIMITS.DIGEST_TIMEZONE_MAX) || 'UTC',
    recipients: sanitizedRecipients,
    lookbackDays: Math.min(90, Math.max(1, Math.round(input.lookbackDays))),
    includeEngagement: Boolean(input.includeEngagement),
    includeReviews: Boolean(input.includeReviews),
    includeSignoffs: Boolean(input.includeSignoffs),
    includeMilestones: Boolean(input.includeMilestones),
    customIntro: clampString(input.customIntro, LIMITS.DIGEST_INTRO_MAX),
    nextRunIso: clampString(input.nextRunIso, LIMITS.DIGEST_ISO_MAX),
    lastSentIso: clampString(input.lastSentIso, LIMITS.DIGEST_ISO_MAX),
  };

  try {
    if (existing) {
      await updateDoc(doc(db, path), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        roomId: safeRoomId,
        ownerId: safeOwnerId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const now = new Date();
    return {
      id: scheduleId,
      roomId: safeRoomId,
      ownerId: safeOwnerId,
      ...payload,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteRoomDigestSchedule(
  roomId: string,
  scheduleId: string = DEFAULT_DIGEST_SCHEDULE_ID
): Promise<void> {
  const safeRoomId = assertValidId(roomId, 'room ID');
  const safeScheduleId = assertValidId(scheduleId, 'schedule ID');
  const path = `rooms/${safeRoomId}/digestSchedules/${safeScheduleId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
