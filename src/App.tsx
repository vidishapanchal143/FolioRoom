import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  BookmarkPlus,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GripVertical,
  LayoutGrid,
  Layers,
  Link2,
  List,
  Mail,
  Maximize2,
  Minimize2,
  Moon,
  RefreshCw,
  Rows3,
  Search,
  Settings2,
  Share2,
  Star,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { ActivityView } from './components/ActivityView';
import { CommandPalette } from './components/CommandPalette';
import {
  buildCrossRoomQueueCount,
  CrossRoomActionQueue,
} from './components/CrossRoomActionQueue';
import { EmailDigestModal } from './components/EmailDigestModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { MilestonePanel } from './components/MilestonePanel';
import {
  BrowseDriveModal,
  BulkMoveModal,
  ConfirmModal,
  MoveModal,
  NewFolderModal,
  RenameModal,
  UploadModal,
} from './components/Modals';
import { PreviewDrawer } from './components/PreviewDrawer';
import { QuickCreateModal } from './components/QuickCreateModal';
import { ReviewNotesView } from './components/ReviewNotesView';
import {
  RoomDirectoryView,
  type CrossRoomActionTarget,
} from './components/RoomDirectoryView';
import { RoomReportModal } from './components/RoomReportModal';
import { RoomSettingsModal } from './components/RoomSettingsModal';
import { ShareRoomModal } from './components/ShareRoomModal';
import { Sidebar } from './components/Sidebar';
import { SignedOutLanding } from './components/SignedOutLanding';
import { ToastStack } from './components/Toast';
import { TopBar } from './components/TopBar';
import { TimelineView } from './components/TimelineView';
import {
  CardsView,
  IndexTableView,
  KanbanBoardView,
  PhaseSectionsView,
  type IndexGroupBy,
} from './components/WorkspaceViews';
import {
  ACCENT_TONE_META,
  formatFileSize,
  getClientMonogram,
  PHASE_LIST,
  PHASE_META,
  resolveEffectivePhase,
  resolveEffectiveStatus,
  SIGNOFF_META,
  STATUS_LIST,
  STATUS_META,
} from './lib/classify';
import {
  countItemsInFolders,
  createDriveFolder,
  createGoogleWorkspaceFile,
  downloadDriveFile,
  DriveAccessDeniedError,
  DriveAuthError,
  getFileMetaById,
  listAllRoomFiles,
  listFolderContents,
  listSubfolders,
  moveDriveItem,
  renameDriveItem,
  searchInsideRoom,
  trashDriveItem,
  uploadDriveFile,
} from './lib/drive';
import {
  addReviewComment,
  completeMilestoneById,
  createMilestone,
  createRoom,
  createRoomTemplate,
  deleteMilestone,
  deleteReviewComment,
  deleteRoom,
  deleteRoomTemplate,
  duplicateRoom,
  getEffectiveRole,
  googleSignIn,
  initAuth,
  listAllAccessibleRooms,
  listLegacyRooms,
  listRoomComments,
  listRoomFileMeta,
  listRoomMembers,
  listRoomMilestones,
  listRoomTemplates,
  loadRoomHealthStats,
  logAuditEvent,
  logout,
  migrateLegacyRoom,
  reorderMilestones,
  resolveAllFileComments,
  saveFileMeta,
  saveFileSignoff,
  setCommentStatus,
  subscribeFileSignoffs,
  subscribeRoomAuditEvents,
  subscribeRoomComments,
  subscribeRoomFileMeta,
  subscribeRoomMilestones,
  testConnection,
  toggleRoomArchived,
  toggleRoomPin,
  updateFeaturedFiles,
  updateFileStatusOnly,
  updateMilestone,
  updateRoomSettings,
} from './lib/firebase';
import {
  LIMITS,
  type AccentTone,
  type ApprovalMode,
  type AuditEvent,
  type AuditEventType,
  type BreadcrumbNode,
  type ConfirmRequest,
  type DealRoom,
  type DeliverableCategory,
  type DeliverablePhase,
  type DeliverableSignoff,
  type DeliverableStatus,
  type DriveItem,
  type FileMeta,
  type FolderTreeNode,
  type LegacyRoomSummary,
  type Milestone,
  type MilestoneStatus,
  type PhaseRule,
  type ReviewComment,
  type RoomHealthStats,
  type RoomMember,
  type RoomTemplate,
  type SearchScope,
  type SignoffDecision,
  type SortDirection,
  type SortKey,
  type ThemeMode,
  type ToastMessage,
  type TopNavSection,
  type ViewMode,
} from './types';
import LIGHT_COVER from './assets/images/room_cover_editorial_1798305568990.jpg';
import DARK_COVER from './assets/images/room_cover_briefing_1798305568957.jpg';

const THEME_STORAGE_KEY = 'folioroom_theme_pref';
const VIEW_STORAGE_KEY = 'folioroom_view_pref';

function loadThemePref(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'editorial' || saved === 'compact' || saved === 'dark') {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'editorial';
}

function loadViewPref(): ViewMode {
  try {
    const saved = localStorage.getItem(VIEW_STORAGE_KEY);
    if (
      saved === 'cards' ||
      saved === 'index' ||
      saved === 'phases' ||
      saved === 'board' ||
      saved === 'timeline'
    ) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'cards';
}

const FILTER_TABS: { id: 'all' | DeliverableCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'deck', label: 'Decks' },
  { id: 'spec', label: 'Specs' },
  { id: 'doc', label: 'Docs' },
  { id: 'sheet', label: 'Sheets' },
  { id: 'media', label: 'Media' },
  { id: 'folder', label: 'Folders' },
];

function FolioRoomApp() {
  // Auth gate
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  // Preferences & layout
  const [theme, setTheme] = useState<ThemeMode>(loadThemePref);
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewPref);
  const [activeSection, setActiveSection] = useState<TopNavSection>('rooms');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [actionQueueOpen, setActionQueueOpen] = useState(false);
  const [actionQueueLoading, setActionQueueLoading] = useState(false);

  // Rooms directory
  const [ownedRooms, setOwnedRooms] = useState<DealRoom[]>([]);
  const [sharedRooms, setSharedRooms] = useState<DealRoom[]>([]);
  const [legacyRooms, setLegacyRooms] = useState<LegacyRoomSummary[]>([]);
  const [migratingLegacy, setMigratingLegacy] = useState(false);
  const [statsMap, setStatsMap] = useState<Record<string, RoomHealthStats>>({});
  const [notesSeenAtByRoom, setNotesSeenAtByRoom] = useState<Record<string, number>>({});
  const [templates, setTemplates] = useState<RoomTemplate[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsLoadedOnce, setRoomsLoadedOnce] = useState(false);
  const deepLinkRestoredRef = useRef(false);

  const [activeRoom, setActiveRoom] = useState<DealRoom | null>(null);
  const [adHocFolder, setAdHocFolder] = useState<{ id: string; name: string } | null>(null);

  // Drive navigation & live items
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbNode[]>([]);
  const [items, setItems] = useState<DriveItem[]>([]);
  const [folderCounts, setFolderCounts] = useState<Record<string, number>>({});
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [featuredFiles, setFeaturedFiles] = useState<DriveItem[]>([]);
  const [allRoomFiles, setAllRoomFiles] = useState<DriveItem[]>([]);
  const [roomFilesLoading, setRoomFilesLoading] = useState(false);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [folderTree, setFolderTree] = useState<FolderTreeNode[]>([]);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(new Set());
  const [isFileDragActive, setIsFileDragActive] = useState(false);
  const [uploadingDroppedFiles, setUploadingDroppedFiles] = useState(false);
  const fileDragDepthRef = useRef(0);
  const [draggedFeaturedId, setDraggedFeaturedId] = useState<string | null>(null);
  const [dragOverFeaturedId, setDragOverFeaturedId] = useState<string | null>(null);

  // Room metadata, members, signoffs, comments, milestones
  const [fileMeta, setFileMeta] = useState<Record<string, FileMeta>>({});
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [signoffs, setSignoffs] = useState<DeliverableSignoff[]>([]);
  const [milestoneSignoffsMap, setMilestoneSignoffsMap] = useState<
    Record<string, DeliverableSignoff[]>
  >({});

  // Real-time activity audit log
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditFromCache, setAuditFromCache] = useState(false);
  const [auditLimit, setAuditLimit] = useState(100);
  const auditCooldownRef = useRef<Map<string, number>>(new Map());

  // Search, filter, sort, multi-select
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('folder');
  const [isRemoteSearch, setIsRemoteSearch] = useState(false);
  const [remoteSearching, setRemoteSearching] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | DeliverableCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DeliverableStatus>('all');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [indexGroupBy, setIndexGroupBy] = useState<IndexGroupBy>('none');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favoriteFileIds, setFavoriteFileIds] = useState<Set<string>>(() => new Set());
  const [bulkDueDate, setBulkDueDate] = useState('');
  const [coverCollapsed, setCoverCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('folioroom_cover_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Overlays & modals
  const [previewItem, setPreviewItem] = useState<DriveItem | null>(null);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [roomModalInitialTab, setRoomModalInitialTab] = useState<
    'general' | 'briefing' | 'branding' | 'workflow' | undefined
  >(undefined);
  const [editingRoom, setEditingRoom] = useState<DealRoom | null>(null);
  const [shareModalRoom, setShareModalRoom] = useState<DealRoom | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [digestModalOpen, setDigestModalOpen] = useState(false);
  const [browseModalOpen, setBrowseModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [pendingCreateStatus, setPendingCreateStatus] = useState<DeliverableStatus | null>(null);
  const [recentFiles, setRecentFiles] = useState<
    Array<{ id: string; name: string; category: string }>
  >([]);
  const [filterPresets, setFilterPresets] = useState<
    Array<{
      id: string;
      name: string;
      categoryFilter: 'all' | DeliverableCategory;
      statusFilter: 'all' | DeliverableStatus;
      favoritesOnly: boolean;
    }>
  >([]);
  const [presetFormOpen, setPresetFormOpen] = useState(false);
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<DriveItem | null>(null);
  const [moveTarget, setMoveTarget] = useState<DriveItem | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [coverError, setCoverError] = useState(false);
  const [logoError, setLogoError] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const recordAudit = useCallback(
    (
      room: DealRoom | null,
      input: {
        type: AuditEventType;
        targetId?: string;
        targetName?: string;
        detail?: string;
      },
      cooldownKey?: string
    ) => {
      if (!user || !room || !user.emailVerified) return;
      if (cooldownKey) {
        const now = Date.now();
        const last = auditCooldownRef.current.get(cooldownKey) ?? 0;
        if (now - last < 5 * 60_000) return;
        auditCooldownRef.current.set(cooldownKey, now);
      }
      void logAuditEvent(room, user, input).catch(() => {
        // Keep primary UI and Drive flows uninterrupted if audit logging fails
      });
    },
    [user]
  );

  const allRooms = useMemo(
    () => [...ownedRooms, ...sharedRooms],
    [ownedRooms, sharedRooms]
  );

  const actionQueueCounts = useMemo(
    () => buildCrossRoomQueueCount(allRooms, statsMap),
    [allRooms, statsMap]
  );

  const effectiveSignoffsByFileId = useMemo<Record<string, DeliverableSignoff[]>>(() => {
    if (!previewItem) return milestoneSignoffsMap;
    return {
      ...milestoneSignoffsMap,
      [previewItem.id]: signoffs,
    };
  }, [milestoneSignoffsMap, previewItem, signoffs]);

  const effectiveRole = activeRoom ? getEffectiveRole(activeRoom, user) : 'owner';
  const isRoomOwner = effectiveRole === 'owner';
  const canManageDrive = !activeRoom || isRoomOwner;

  // Theme & preference sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, viewMode);
    } catch {
      // ignore
    }
  }, [viewMode]);

  // Global keyboard shortcuts (Cmd+K / Ctrl+K quick switcher, ? shortcuts guide, Esc exits presentation mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!needsAuth) setCommandOpen((v) => !v);
        return;
      }
      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toUpperCase();
        const isTyping =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          Boolean(target?.isContentEditable);
        if (!isTyping && !needsAuth && !commandOpen) {
          e.preventDefault();
          setShortcutsOpen((v) => !v);
        }
        return;
      }
      if (e.key === 'Escape' && presentationMode && !previewItem && !commandOpen && !shortcutsOpen) {
        setPresentationMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [needsAuth, presentationMode, previewItem, commandOpen, shortcutsOpen]);

  // Auth listener
  useEffect(() => {
    void testConnection();
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setSessionExpired(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleDriveAuthError = useCallback((err: unknown) => {
    if (err instanceof DriveAuthError) {
      setSessionExpired(true);
    }
  }, []);

  const refreshHealthStats = useCallback(async (rooms: DealRoom[]) => {
    const combined = rooms.slice(0, 24);
    const pairs = await Promise.all(
      combined.map(async (r) => [r.id, await loadRoomHealthStats(r.id)] as const)
    );
    const nextStats: Record<string, RoomHealthStats> = {};
    for (const [id, s] of pairs) nextStats[id] = s;
    setStatsMap(nextStats);
  }, []);

  const handleRefreshActionQueue = useCallback(async () => {
    if (allRooms.length === 0) return;
    setActionQueueLoading(true);
    try {
      await refreshHealthStats(allRooms);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Unable to refresh action queue.'
      );
    } finally {
      setActionQueueLoading(false);
    }
  }, [allRooms, refreshHealthStats, pushToast]);

  const loadRoomsDirectory = useCallback(
    async (signedInUser: User) => {
      setRoomsLoading(true);
      try {
        const [{ ownedRooms: owned, sharedRooms: shared }, legacy, savedTemplates] =
          await Promise.all([
            listAllAccessibleRooms(signedInUser),
            listLegacyRooms(signedInUser.uid),
            listRoomTemplates(signedInUser.uid),
          ]);
        setOwnedRooms(owned);
        setSharedRooms(shared);
        setLegacyRooms(legacy);
        setTemplates(savedTemplates);

        // Fetch lightweight room health stats for directory cards & cross-room queue
        await refreshHealthStats([...owned, ...shared]);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Unable to load deal rooms.'
        );
      } finally {
        setRoomsLoading(false);
        setRoomsLoadedOnce(true);
      }
    },
    [pushToast, refreshHealthStats]
  );

  useEffect(() => {
    if (!needsAuth && user) {
      void loadRoomsDirectory(user);
    }
  }, [needsAuth, user, loadRoomsDirectory]);

  const handleMigrateLegacyRooms = async () => {
    if (!user || legacyRooms.length === 0) return;
    setMigratingLegacy(true);
    try {
      let count = 0;
      for (const legacy of legacyRooms) {
        await migrateLegacyRoom(user, legacy);
        count += 1;
      }
      pushToast('success', `Migrated ${count} ${count === 1 ? 'room' : 'rooms'} to shared format.`);
      await loadRoomsDirectory(user);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Migration failed.');
    } finally {
      setMigratingLegacy(false);
    }
  };

  const loadFolder = useCallback(
    async (folderId: string, activeToken: string) => {
      setItemsLoading(true);
      setItemsError(null);
      setAccessDenied(false);
      setIsRemoteSearch(false);
      setSelectedIds(new Set());
      try {
        const data = await listFolderContents(activeToken, folderId);
        setItems(data);
        setFocusedItemId(null);
        const subfolderIds = data.filter((it) => it.category === 'folder').map((it) => it.id);
        if (subfolderIds.length > 0) {
          void countItemsInFolders(activeToken, subfolderIds)
            .then((counts) => setFolderCounts(counts))
            .catch(() => setFolderCounts({}));
        } else {
          setFolderCounts({});
        }
      } catch (err) {
        handleDriveAuthError(err);
        if (err instanceof DriveAccessDeniedError) {
          setAccessDenied(true);
        } else {
          setItemsError(
            err instanceof Error ? err.message : 'Unable to load Google Drive folder.'
          );
        }
        setItems([]);
        setFolderCounts({});
      } finally {
        setItemsLoading(false);
      }
    },
    [handleDriveAuthError]
  );

  const loadRootTree = useCallback(
    async (rootFolderId: string, activeToken: string) => {
      try {
        const topLevel = await listSubfolders(activeToken, rootFolderId);
        setFolderTree(topLevel);
        setExpandedFolderIds(new Set());
      } catch (err) {
        handleDriveAuthError(err);
        setFolderTree([]);
      }
    },
    [handleDriveAuthError]
  );

  const loadRoomData = useCallback(
    async (roomId: string) => {
      try {
        const [meta, roomComments, roomMembers, roomMilestones] = await Promise.all([
          listRoomFileMeta(roomId),
          listRoomComments(roomId),
          listRoomMembers(roomId),
          listRoomMilestones(roomId),
        ]);
        setFileMeta(meta);
        setComments(roomComments);
        setMembers(roomMembers);
        setMilestones(roomMilestones);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Unable to load room data.'
        );
      }
    },
    [pushToast]
  );

  // Resolve pinned Start Here files whenever activeRoom changes
  useEffect(() => {
    if (!activeRoom || !token || activeRoom.featuredFileIds.length === 0) {
      setFeaturedFiles([]);
      return;
    }
    let active = true;
    Promise.all(
      activeRoom.featuredFileIds.map((fid) => {
        const cached = items.find((i) => i.id === fid);
        if (cached) return Promise.resolve(cached);
        return getFileMetaById(token, fid).catch(() => null);
      })
    ).then((results) => {
      if (active) {
        setFeaturedFiles(results.filter((x): x is DriveItem => Boolean(x)));
      }
    });
    return () => {
      active = false;
    };
  }, [activeRoom, token, items]);

  // Live signoffs subscription & client file view tracking when PreviewDrawer opens a file
  useEffect(() => {
    if (!previewItem || !activeRoom) {
      setSignoffs([]);
      return;
    }
    const unsubscribe = subscribeFileSignoffs(
      activeRoom.id,
      previewItem.id,
      (list) => setSignoffs(list),
      () => setSignoffs([])
    );
    recordAudit(
      activeRoom,
      {
        type: 'file_view',
        targetId: previewItem.id,
        targetName: previewItem.name,
        detail: previewItem.mimeType.includes('presentation')
          ? 'Opened presentation preview'
          : 'Opened deliverable preview',
      },
      `view:${activeRoom.id}:${previewItem.id}`
    );
    return unsubscribe;
  }, [previewItem, activeRoom, recordAudit]);

  // Real-time room collaboration sync (fileMeta, comments, milestones, auditEvents)
  const activeRoomId = activeRoom?.id ?? null;
  const userId = user?.uid ?? null;

  // Load personal saved favorites per user + room from localStorage
  useEffect(() => {
    if (!userId || !activeRoomId) {
      setFavoriteFileIds(new Set());
      setFavoritesOnly(false);
      return;
    }
    try {
      const raw = localStorage.getItem(`folioroom_favs_${userId}_${activeRoomId}`);
      if (!raw) {
        setFavoriteFileIds(new Set());
        return;
      }
      const parsed = JSON.parse(raw);
      setFavoriteFileIds(Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set());
    } catch {
      setFavoriteFileIds(new Set());
    }
  }, [userId, activeRoomId]);

  const handleToggleFavorite = useCallback(
    (fileId: string) => {
      if (!userId || !activeRoomId) return;
      setFavoriteFileIds((prev) => {
        const next = new Set(prev);
        if (next.has(fileId)) next.delete(fileId);
        else next.add(fileId);
        try {
          localStorage.setItem(
            `folioroom_favs_${userId}_${activeRoomId}`,
            JSON.stringify(Array.from(next))
          );
        } catch {
          // ignore
        }
        return next;
      });
    },
    [userId, activeRoomId]
  );

  const toggleCoverCollapsed = useCallback(() => {
    setCoverCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('folioroom_cover_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Live reviewer signoff listeners for milestone-linked deliverables (capped at 15 unique files)
  const milestoneLinkedFileKey = useMemo(() => {
    const ids = new Set<string>();
    for (const ms of milestones) {
      for (const fid of ms.linkedFileIds) {
        if (fid) ids.add(fid);
        if (ids.size >= 15) break;
      }
      if (ids.size >= 15) break;
    }
    return Array.from(ids).sort().join(',');
  }, [milestones]);

  useEffect(() => {
    if (!activeRoomId || !milestoneLinkedFileKey || isCheckingAuth || needsAuth) {
      setMilestoneSignoffsMap({});
      return;
    }
    const fileIds = milestoneLinkedFileKey.split(',').filter(Boolean);
    const unsubs = fileIds.map((fid) =>
      subscribeFileSignoffs(
        activeRoomId,
        fid,
        (list) => {
          setMilestoneSignoffsMap((prev) => ({ ...prev, [fid]: list }));
        },
        () => {
          setMilestoneSignoffsMap((prev) => ({ ...prev, [fid]: [] }));
        }
      )
    );
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [activeRoomId, milestoneLinkedFileKey, isCheckingAuth, needsAuth]);

  useEffect(() => {
    if (isCheckingAuth || needsAuth || !userId || !activeRoomId) {
      setAuditLoading(false);
      return;
    }
    const unsubMeta = subscribeRoomFileMeta(
      activeRoomId,
      (meta) => setFileMeta(meta),
      () => {}
    );
    const unsubComments = subscribeRoomComments(
      activeRoomId,
      (list) => setComments(list),
      () => {}
    );
    const unsubMilestones = subscribeRoomMilestones(
      activeRoomId,
      (list) => setMilestones(list),
      () => {}
    );
    return () => {
      unsubMeta();
      unsubComments();
      unsubMilestones();
    };
  }, [isCheckingAuth, needsAuth, userId, activeRoomId]);

  useEffect(() => {
    if (isCheckingAuth || needsAuth || !userId || !activeRoomId) {
      setAuditLoading(false);
      return;
    }
    setAuditLoading(true);
    setAuditError(null);
    const unsubscribe = subscribeRoomAuditEvents(
      activeRoomId,
      auditLimit,
      (events, fromCache) => {
        setAuditEvents(events);
        setAuditFromCache(fromCache);
        setAuditLoading(false);
        setAuditError(null);
      },
      (err) => {
        setAuditError(err.message);
        setAuditLoading(false);
      }
    );
    return unsubscribe;
  }, [isCheckingAuth, needsAuth, userId, activeRoomId, auditLimit]);

  const openRoom = useCallback(
    (room: DealRoom) => {
      if (!token) return;
      setActiveRoom(room);
      setAdHocFolder(null);
      setCoverError(false);
      setLogoError(false);
      setBreadcrumbs([{ id: room.driveFolderId, name: room.driveFolderName }]);
      setSearchQuery('');
      setSearchScope('folder');
      setCategoryFilter('all');
      setStatusFilter('all');
      setPreviewItem(null);
      setSelectedIds(new Set());
      setAuditEvents([]);
      setAuditError(null);
      setAuditLimit(100);
      setAllRoomFiles([]);
      setIsFileDragActive(false);
      fileDragDepthRef.current = 0;
      setDraggedFeaturedId(null);
      setDragOverFeaturedId(null);
      setActiveSection('deliverables');
      void loadFolder(room.driveFolderId, token);
      void loadRootTree(room.driveFolderId, token);
      void loadRoomData(room.id);
      recordAudit(
        room,
        {
          type: 'room_visit',
          targetId: room.id,
          targetName: room.title,
          detail: `Opened ${room.driveFolderName}`,
        },
        `visit:${room.id}`
      );
    },
    [token, loadFolder, loadRootTree, loadRoomData, recordAudit]
  );

  // Restore deep-linked ?room=<roomId>&file=<fileId> once after rooms load
  useEffect(() => {
    if (deepLinkRestoredRef.current || !roomsLoadedOnce || needsAuth || !token) return;
    deepLinkRestoredRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const roomIdParam = params.get('room');
    const fileIdParam = params.get('file');
    if (!roomIdParam) return;
    const targetRoom = allRooms.find((r) => r.id === roomIdParam);
    if (!targetRoom) {
      pushToast(
        'info',
        'That shared room link is unavailable or requires an invitation from the room owner.'
      );
      return;
    }
    openRoom(targetRoom);
    if (fileIdParam) {
      void getFileMetaById(token, fileIdParam)
        .then((fetched) => setPreviewItem(fetched))
        .catch(() => {
          pushToast('info', 'The linked file could not be opened from Google Drive.');
        });
    }
  }, [roomsLoadedOnce, needsAuth, token, allRooms, openRoom, pushToast]);

  // Keep browser URL query params synced for copyable deep links
  useEffect(() => {
    if (!deepLinkRestoredRef.current || needsAuth) return;
    const url = new URL(window.location.href);
    if (activeRoom) {
      url.searchParams.set('room', activeRoom.id);
      if (previewItem) url.searchParams.set('file', previewItem.id);
      else url.searchParams.delete('file');
    } else {
      url.searchParams.delete('room');
      url.searchParams.delete('file');
    }
    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextHref !== currentHref) {
      window.history.replaceState(null, '', nextHref);
    }
  }, [activeRoom, previewItem, needsAuth]);

  // Load saved filter presets & recently viewed items per room
  useEffect(() => {
    if (!activeRoom) {
      setFilterPresets([]);
      setRecentFiles([]);
      setPresetFormOpen(false);
      return;
    }
    try {
      const rawPresets = localStorage.getItem(`folioroom_filter_presets_${activeRoom.id}`);
      const parsedPresets = rawPresets ? JSON.parse(rawPresets) : [];
      setFilterPresets(Array.isArray(parsedPresets) ? parsedPresets.slice(0, 8) : []);
    } catch {
      setFilterPresets([]);
    }
    try {
      const rawRecent = localStorage.getItem(`folioroom_recent_files_${activeRoom.id}`);
      const parsedRecent = rawRecent ? JSON.parse(rawRecent) : [];
      setRecentFiles(Array.isArray(parsedRecent) ? parsedRecent.slice(0, 6) : []);
    } catch {
      setRecentFiles([]);
    }
  }, [activeRoom?.id]);

  // Record recently viewed deliverables for Command Palette
  useEffect(() => {
    if (!activeRoom || !previewItem || previewItem.category === 'folder') return;
    setRecentFiles((prev) => {
      const next = [
        { id: previewItem.id, name: previewItem.name, category: previewItem.category },
        ...prev.filter((r) => r.id !== previewItem.id),
      ].slice(0, 6);
      try {
        localStorage.setItem(`folioroom_recent_files_${activeRoom.id}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [activeRoom?.id, previewItem]);

  const copyTextToClipboard = useCallback(
    async (text: string, successMessage: string) => {
      try {
        await navigator.clipboard.writeText(text);
        pushToast('success', successMessage);
      } catch {
        pushToast('error', 'Could not copy link to clipboard.');
      }
    },
    [pushToast]
  );

  const handleCopyRoomLink = useCallback(
    (room: DealRoom) => {
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('room', room.id);
      void copyTextToClipboard(url.toString(), `Copied direct link to "${room.title}".`);
    },
    [copyTextToClipboard]
  );

  const handleCopyFileLink = useCallback(
    (item: DriveItem) => {
      if (activeRoom) {
        const url = new URL(window.location.href);
        url.search = '';
        url.searchParams.set('room', activeRoom.id);
        url.searchParams.set('file', item.id);
        void copyTextToClipboard(url.toString(), `Copied direct link to "${item.name}".`);
      } else if (item.webViewLink) {
        void copyTextToClipboard(item.webViewLink, `Copied Google Drive link to "${item.name}".`);
      }
    },
    [activeRoom, copyTextToClipboard]
  );

  const openAdHocDriveFolder = useCallback(
    (folder: { id: string; name: string }) => {
      if (!token) return;
      setActiveRoom(null);
      setAdHocFolder(folder);
      setFileMeta({});
      setComments([]);
      setMembers([]);
      setMilestones([]);
      setAuditEvents([]);
      setAuditError(null);
      setFeaturedFiles([]);
      setAllRoomFiles([]);
      setIsFileDragActive(false);
      fileDragDepthRef.current = 0;
      setDraggedFeaturedId(null);
      setDragOverFeaturedId(null);
      setBreadcrumbs([{ id: folder.id, name: folder.name }]);
      setSearchQuery('');
      setCategoryFilter('all');
      setStatusFilter('all');
      setPreviewItem(null);
      setSelectedIds(new Set());
      setActiveSection('deliverables');
      void loadFolder(folder.id, token);
      void loadRootTree(folder.id, token);
    },
    [token, loadFolder, loadRootTree]
  );

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] ?? null;
  const rootFolder = activeRoom
    ? { id: activeRoom.driveFolderId, name: activeRoom.driveFolderName }
    : adHocFolder;

  const updateRoomState = (roomId: string, patch: Partial<DealRoom>) => {
    setOwnedRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, ...patch } : r))
    );
    setSharedRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, ...patch } : r))
    );
    setActiveRoom((prev) => (prev && prev.id === roomId ? { ...prev, ...patch } : prev));
    setShareModalRoom((prev) =>
      prev && prev.id === roomId ? { ...prev, ...patch } : prev
    );
  };

  const handleOpenSubfolder = (folder: DriveItem) => {
    if (!token) return;
    setBreadcrumbs((prev) => {
      const idx = prev.findIndex((b) => b.id === folder.id);
      if (idx >= 0) return prev.slice(0, idx + 1);
      return [...prev, { id: folder.id, name: folder.name }];
    });
    setSearchQuery('');
    void loadFolder(folder.id, token);
  };

  const handleSelectTreeNode = (folder: { id: string; name: string }) => {
    if (!token || !rootFolder) return;
    if (folder.id === rootFolder.id) {
      setBreadcrumbs([{ id: rootFolder.id, name: rootFolder.name }]);
    } else {
      setBreadcrumbs([
        { id: rootFolder.id, name: rootFolder.name },
        { id: folder.id, name: folder.name },
      ]);
    }
    setSearchQuery('');
    setActiveSection('deliverables');
    void loadFolder(folder.id, token);
  };

  const updateTreeChildren = (
    nodes: FolderTreeNode[],
    targetId: string,
    patch: Partial<FolderTreeNode>
  ): FolderTreeNode[] =>
    nodes.map((node) => {
      if (node.id === targetId) return { ...node, ...patch };
      if (node.children?.length) {
        return { ...node, children: updateTreeChildren(node.children, targetId, patch) };
      }
      return node;
    });

  const findTreeNode = (
    nodes: FolderTreeNode[],
    targetId: string
  ): FolderTreeNode | null => {
    for (const node of nodes) {
      if (node.id === targetId) return node;
      if (node.children) {
        const found = findTreeNode(node.children, targetId);
        if (found) return found;
      }
    }
    return null;
  };

  const handleToggleFolderExpand = async (folderId: string) => {
    const next = new Set(expandedFolderIds);
    if (next.has(folderId)) {
      next.delete(folderId);
      setExpandedFolderIds(next);
      return;
    }
    next.add(folderId);
    setExpandedFolderIds(next);
    const node = findTreeNode(folderTree, folderId);
    if (node && !node.loaded && token) {
      setFolderTree((prev) => updateTreeChildren(prev, folderId, { loading: true }));
      try {
        const children = await listSubfolders(token, folderId);
        setFolderTree((prev) =>
          updateTreeChildren(prev, folderId, { children, loaded: true, loading: false })
        );
      } catch (err) {
        handleDriveAuthError(err);
        setFolderTree((prev) => updateTreeChildren(prev, folderId, { loading: false }));
      }
    }
  };

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setSessionExpired(false);
      }
    } catch {
      setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setOwnedRooms([]);
    setSharedRooms([]);
    setLegacyRooms([]);
    setActiveRoom(null);
    setAdHocFolder(null);
    setItems([]);
    setBreadcrumbs([]);
    setFileMeta({});
    setComments([]);
    setMembers([]);
    setMilestones([]);
    setPreviewItem(null);
    setPresentationMode(false);
    setActiveSection('rooms');
  };

  const handleSaveRoomSettings = async (input: {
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
    welcomeMessage: string;
    targetDate: string;
    keyContactName: string;
    keyContactEmail: string;
    seedMilestoneTitles?: string[];
  }) => {
    if (!user) return;
    const { seedMilestoneTitles, ...roomFields } = input;
    if (editingRoom) {
      await updateRoomSettings(editingRoom.id, roomFields);
      updateRoomState(editingRoom.id, { ...roomFields, updatedAt: new Date() });
      setCoverError(false);
      setLogoError(false);
      if (
        activeRoom?.id === editingRoom.id &&
        roomFields.driveFolderId !== editingRoom.driveFolderId &&
        token
      ) {
        setBreadcrumbs([
          { id: roomFields.driveFolderId, name: roomFields.driveFolderName },
        ]);
        void loadFolder(roomFields.driveFolderId, token);
        void loadRootTree(roomFields.driveFolderId, token);
      }
      pushToast('success', `Saved settings for "${roomFields.title}".`);
    } else {
      const created = await createRoom(user.uid, roomFields);
      if (seedMilestoneTitles && seedMilestoneTitles.length > 0) {
        const seeded: Milestone[] = [];
        for (let i = 0; i < seedMilestoneTitles.length; i += 1) {
          try {
            const ms = await createMilestone(created.id, {
              title: seedMilestoneTitles[i],
              dueDate: '',
              status: 'pending',
              linkedFileIds: [],
              order: i,
            });
            seeded.push(ms);
          } catch {
            // Skip any milestone that fails to seed so room creation still succeeds
          }
        }
        if (seeded.length > 0) {
          setMilestones(seeded);
        }
      }
      setOwnedRooms((prev) => [created, ...prev]);
      pushToast('success', `Created deal room "${created.title}".`);
      openRoom(created);
    }
  };

  const handleTogglePin = async (room: DealRoom) => {
    const nextPinned = !room.pinned;
    try {
      await toggleRoomPin(room.id, nextPinned);
      setOwnedRooms((prev) =>
        prev
          .map((r) => (r.id === room.id ? { ...r, pinned: nextPinned } : r))
          .sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0);
          })
      );
      pushToast('info', nextPinned ? `Pinned "${room.title}".` : `Unpinned "${room.title}".`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update pin.');
    }
  };

  const handleToggleArchive = async (room: DealRoom) => {
    const nextArchived = !room.archived;
    try {
      await toggleRoomArchived(room.id, nextArchived);
      updateRoomState(room.id, { archived: nextArchived, updatedAt: new Date() });
      pushToast(
        'info',
        nextArchived
          ? `Archived "${room.title}". You can restore it anytime from the Archived filter.`
          : `Restored "${room.title}" to active rooms.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update archive status.');
    }
  };

  const handleSaveRoomAsTemplate = async (room: DealRoom) => {
    if (!user) return;
    try {
      const roomMilestones =
        activeRoom?.id === room.id
          ? milestones
          : await listRoomMilestones(room.id).catch(() => []);
      const created = await createRoomTemplate(user.uid, {
        name: `${room.title} Template`,
        description: `Saved from ${room.clientName}`,
        accentTone: room.accentTone,
        approvalMode: room.approvalMode,
        phaseRules: room.phaseRules ?? [],
        milestoneTitles: roomMilestones.map((m) => m.title),
      });
      setTemplates((prev) => [created, ...prev]);
      pushToast('success', `Saved "${created.name}" for reuse when creating new rooms.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not save template.');
    }
  };

  const handleDeleteTemplate = async (tpl: RoomTemplate) => {
    if (!user) return;
    try {
      await deleteRoomTemplate(user.uid, tpl.id);
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      pushToast('info', `Deleted template "${tpl.name}".`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not delete template.');
    }
  };

  const handleRequestDeleteRoom = (room: DealRoom) => {
    setConfirmRequest({
      title: 'Remove deal room?',
      description:
        'This removes the saved deal room entry from FolioRoom. Your Google Drive folder and all files inside remain untouched.',
      itemNames: [room.title],
      confirmLabel: 'Remove room',
      destructive: true,
      onConfirm: async () => {
        await deleteRoom(room.id);
        setOwnedRooms((prev) => prev.filter((r) => r.id !== room.id));
        if (activeRoom?.id === room.id) {
          setActiveRoom(null);
          setItems([]);
          setBreadcrumbs([]);
          setActiveSection('rooms');
        }
        pushToast('success', `Removed "${room.title}".`);
      },
    });
  };

  const handleToggleFeatured = async (fileId: string) => {
    if (!activeRoom || !isRoomOwner) return;
    const exists = activeRoom.featuredFileIds.includes(fileId);
    let next = exists
      ? activeRoom.featuredFileIds.filter((id) => id !== fileId)
      : [...activeRoom.featuredFileIds, fileId];
    if (!exists && next.length > LIMITS.MAX_FEATURED_FILES) {
      pushToast(
        'info',
        `Maximum of ${LIMITS.MAX_FEATURED_FILES} Start Here items. Unpin one first.`
      );
      return;
    }
    try {
      next = await updateFeaturedFiles(activeRoom.id, next);
      updateRoomState(activeRoom.id, { featuredFileIds: next });
      pushToast(
        'success',
        exists ? 'Removed from Start Here.' : 'Pinned to Start Here.'
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update pinned list.');
    }
  };

  const handleReorderFeatured = async (sourceId: string, targetId: string) => {
    if (!activeRoom || !isRoomOwner || sourceId === targetId) return;
    const currentIds = [...activeRoom.featuredFileIds];
    const fromIdx = currentIds.indexOf(sourceId);
    const toIdx = currentIds.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextIds = [...currentIds];
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);
    const previousIds = activeRoom.featuredFileIds;
    const previousFiles = featuredFiles;
    updateRoomState(activeRoom.id, { featuredFileIds: nextIds });
    setFeaturedFiles((prev) => {
      const byId = new Map(prev.map((f) => [f.id, f]));
      return nextIds.map((id) => byId.get(id)).filter((f): f is DriveItem => Boolean(f));
    });
    try {
      const saved = await updateFeaturedFiles(activeRoom.id, nextIds);
      updateRoomState(activeRoom.id, { featuredFileIds: saved });
      pushToast('success', 'Updated Start Here order.');
    } catch (err) {
      updateRoomState(activeRoom.id, { featuredFileIds: previousIds });
      setFeaturedFiles(previousFiles);
      pushToast('error', err instanceof Error ? err.message : 'Could not reorder pinned decks.');
    }
  };

  const handleLoadAllRoomFiles = async () => {
    if (!token || !activeRoom) return;
    setRoomFilesLoading(true);
    try {
      const files = await listAllRoomFiles(token, activeRoom.driveFolderId);
      setAllRoomFiles(files);
    } catch (err) {
      handleDriveAuthError(err);
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not load files across subfolders.'
      );
    } finally {
      setRoomFilesLoading(false);
    }
  };

  const handleCopyReminderDraft = useCallback(
    (item: DriveItem, pendingEmails: string[]) => {
      if (!activeRoom) return;
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('room', activeRoom.id);
      url.searchParams.set('file', item.id);
      const recipientsLine =
        pendingEmails.length > 0 ? `To: ${pendingEmails.join(', ')}\n` : '';
      const targetLine = activeRoom.targetDate
        ? `Target review date: ${activeRoom.targetDate}\n`
        : '';
      const draft = `${recipientsLine}Subject: Review reminder — ${item.name} (${activeRoom.title})\n\nHi team,\n\nQuick reminder to review and submit your signoff for "${item.name}" in ${activeRoom.title}.\n${targetLine}\nOpen deliverable directly:\n${url.toString()}\n\nThanks!`;
      void copyTextToClipboard(draft, `Copied reminder draft for "${item.name}".`);
    },
    [activeRoom, copyTextToClipboard]
  );

  const handleCopyMilestoneReminder = useCallback(
    (milestone: Milestone, pendingEmails: string[]) => {
      if (!activeRoom) return;
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('room', activeRoom.id);
      const recipientsLine =
        pendingEmails.length > 0 ? `To: ${pendingEmails.join(', ')}\n` : '';
      const dueLine = milestone.dueDate ? `Due date: ${milestone.dueDate}\n` : '';
      const draft = `${recipientsLine}Subject: Milestone signoff reminder — ${milestone.title} (${activeRoom.title})\n\nHi team,\n\nFriendly reminder to review and sign off on the deliverables linked to "${milestone.title}" in ${activeRoom.title}.\n${dueLine}\nOpen deal room:\n${url.toString()}\n\nThanks!`;
      void copyTextToClipboard(
        draft,
        `Copied reminder draft for "${milestone.title}".`
      );
    },
    [activeRoom, copyTextToClipboard]
  );

  const handleCopyBriefingSummary = useCallback(
    (room: DealRoom) => {
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('room', room.id);
      const completedMs = milestones.filter((m) => m.status === 'completed').length;
      const openNotes = comments.filter((c) => c.status === 'open').length;
      const deliverableFiles = items.filter((i) => i.category !== 'folder');
      const approvedFiles = deliverableFiles.filter(
        (i) => resolveEffectiveStatus(i.id, fileMeta) === 'approved'
      ).length;
      const milestoneLines =
        milestones.length > 0
          ? `\nMilestones (${completedMs}/${milestones.length} complete):\n${milestones
              .map(
                (m) =>
                  `  - [${m.status === 'completed' ? 'DONE' : m.status === 'in_review' ? 'IN REVIEW' : 'PENDING'}] ${m.title}${m.dueDate ? ` (due ${m.dueDate})` : ''}`
              )
              .join('\n')}\n`
          : '';
      const briefLine = room.welcomeMessage ? `\nWelcome brief:\n${room.welcomeMessage}\n` : '';
      const targetLine = room.targetDate ? `Target date: ${room.targetDate}\n` : '';
      const contactLine =
        room.keyContactName || room.keyContactEmail
          ? `Key contact: ${[room.keyContactName, room.keyContactEmail].filter(Boolean).join(' ')}\n`
          : '';
      const summary = `${room.clientName} — ${room.title}\n${room.description ? `${room.description}\n` : ''}\n${targetLine}${contactLine}Progress: ${approvedFiles}/${deliverableFiles.length} deliverables approved · ${openNotes} open ${openNotes === 1 ? 'note' : 'notes'}\n${briefLine}${milestoneLines}\nOpen deal room:\n${url.toString()}`;
      void copyTextToClipboard(summary, 'Copied client briefing summary.');
    },
    [milestones, comments, items, fileMeta, copyTextToClipboard]
  );

  const handleCompleteMilestoneFromQueue = useCallback(
    async (room: DealRoom, milestoneId: string, title: string) => {
      try {
        await completeMilestoneById(room.id, milestoneId);
        setStatsMap((prev) => {
          const cur = prev[room.id];
          if (!cur) return prev;
          const nextPending = (cur.pendingMilestones ?? []).filter((m) => m.id !== milestoneId);
          const nextOverdue = (cur.overdueMilestones ?? []).filter((m) => m.id !== milestoneId);
          return {
            ...prev,
            [room.id]: {
              ...cur,
              completedMilestones: Math.min(cur.totalMilestones, cur.completedMilestones + 1),
              pendingMilestones: nextPending,
              overdueMilestones: nextOverdue,
            },
          };
        });
        if (activeRoom?.id === room.id) {
          setMilestones((prev) =>
            prev.map((m) => (m.id === milestoneId ? { ...m, status: 'completed' } : m))
          );
        }
        pushToast('success', `Marked milestone “${title}” complete.`);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Unable to complete milestone.'
        );
      }
    },
    [activeRoom?.id, pushToast]
  );

  const handleResolveNoteFromQueue = useCallback(
    async (room: DealRoom, commentId: string, fileName: string) => {
      try {
        await setCommentStatus(room.id, commentId, 'resolved');
        setStatsMap((prev) => {
          const cur = prev[room.id];
          if (!cur) return prev;
          const nextOpen = (cur.openNotesItems ?? []).filter((n) => n.id !== commentId);
          return {
            ...prev,
            [room.id]: {
              ...cur,
              openNotesCount: Math.max(0, cur.openNotesCount - 1),
              openNotesItems: nextOpen,
            },
          };
        });
        if (activeRoom?.id === room.id) {
          setComments((prev) =>
            prev.map((c) => (c.id === commentId ? { ...c, status: 'resolved' } : c))
          );
        }
        pushToast('success', `Resolved note on “${fileName}”.`);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Unable to resolve note.'
        );
      }
    },
    [activeRoom?.id, pushToast]
  );

  const handleDropUploadFiles = async (fileList: FileList) => {
    if (!token || !currentFolder || !canManageDrive) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploadingDroppedFiles(true);
    let successCount = 0;
    const uploadedItems: DriveItem[] = [];
    try {
      for (const file of files) {
        const uploaded = await uploadDriveFile(token, file, currentFolder.id);
        uploadedItems.push(uploaded);
        successCount += 1;
        if (activeRoom) {
          recordAudit(activeRoom, {
            type: 'file_uploaded',
            targetId: uploaded.id,
            targetName: uploaded.name,
            detail: `Folder: ${currentFolder.name}${
              file.size ? ` · ${formatFileSize(String(file.size))}` : ''
            }`,
          });
        }
      }
      pushToast(
        'success',
        `Uploaded ${successCount} file${successCount === 1 ? '' : 's'} to "${currentFolder.name}".`
      );
      void loadFolder(currentFolder.id, token);
    } catch (err) {
      handleDriveAuthError(err);
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : `Upload failed after ${successCount} of ${files.length} files.`
      );
      if (successCount > 0) {
        void loadFolder(currentFolder.id, token);
      }
    } finally {
      setUploadingDroppedFiles(false);
    }
  };

  const handleRunRemoteSearch = async () => {
    if (!token || !rootFolder || !searchQuery.trim()) return;
    if (searchScope === 'folder') {
      if (currentFolder) void loadFolder(currentFolder.id, token);
      return;
    }
    setRemoteSearching(true);
    setItemsError(null);
    try {
      const results = await searchInsideRoom(
        token,
        rootFolder.id,
        searchQuery.trim(),
        searchScope === 'content' ? 'fullText' : 'name'
      );
      setItems(results);
      setIsRemoteSearch(true);
    } catch (err) {
      handleDriveAuthError(err);
      setItemsError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setRemoteSearching(false);
    }
  };

  const handleRefresh = () => {
    if (!token || !currentFolder) return;
    void loadFolder(currentFolder.id, token);
    if (rootFolder) void loadRootTree(rootFolder.id, token);
    if (activeRoom) void loadRoomData(activeRoom.id);
  };

  const handleCreateFolder = async (name: string) => {
    if (!token || !currentFolder) return;
    try {
      await createDriveFolder(token, name, currentFolder.id);
      pushToast('success', `Created folder "${name}".`);
      void loadFolder(currentFolder.id, token);
      if (rootFolder) void loadRootTree(rootFolder.id, token);
    } catch (err) {
      handleDriveAuthError(err);
      pushToast('error', err instanceof Error ? err.message : 'Could not create folder.');
    }
  };

  const handleQuickCreateFile = async (name: string, kind: 'doc' | 'sheet' | 'slide') => {
    if (!token || !currentFolder) return;
    const targetStatus = pendingCreateStatus;
    try {
      const created = await createGoogleWorkspaceFile(token, name, kind, currentFolder.id);
      setItems((prev) => [created, ...prev]);
      recordAudit(activeRoom, {
        type: 'file_created',
        targetId: created.id,
        targetName: created.name,
        detail: `Google ${kind === 'doc' ? 'Doc' : kind === 'sheet' ? 'Sheet' : 'Slides'} · Folder: ${currentFolder.name}`,
      });
      if (activeRoom && targetStatus && targetStatus !== 'draft') {
        await handleUpdateStatus(created, targetStatus);
      }
      setPendingCreateStatus(null);
      pushToast(
        'success',
        targetStatus && targetStatus !== 'draft'
          ? `Created "${created.name}" in ${STATUS_META[targetStatus].label}.`
          : `Created "${created.name}".`
      );
      setPreviewItem(created);
    } catch (err) {
      handleDriveAuthError(err);
      pushToast('error', err instanceof Error ? err.message : 'Could not create file.');
    }
  };

  const handleRenameItem = async (item: DriveItem, newName: string) => {
    if (!token) return;
    try {
      const updated = await renameDriveItem(token, item.id, newName);
      setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
      if (previewItem?.id === item.id) setPreviewItem(updated);
      pushToast('success', `Renamed to "${updated.name}".`);
      if (rootFolder && item.category === 'folder') {
        void loadRootTree(rootFolder.id, token);
      }
    } catch (err) {
      handleDriveAuthError(err);
      pushToast('error', err instanceof Error ? err.message : 'Could not rename item.');
    }
  };

  const handleMoveItem = async (
    item: DriveItem,
    targetFolder: { id: string; name: string }
  ) => {
    if (!token || !currentFolder) return;
    try {
      await moveDriveItem(
        token,
        item.id,
        item.parents?.[0] ?? currentFolder.id,
        targetFolder.id
      );
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      if (previewItem?.id === item.id) setPreviewItem(null);
      pushToast('success', `Moved "${item.name}" to "${targetFolder.name}".`);
      if (rootFolder && item.category === 'folder') {
        void loadRootTree(rootFolder.id, token);
      }
    } catch (err) {
      handleDriveAuthError(err);
      pushToast('error', err instanceof Error ? err.message : 'Could not move item.');
    }
  };

  const handleDropFileOnFolder = (
    fileId: string,
    targetFolder: { id: string; name: string }
  ) => {
    if (!canManageDrive) return;
    const item = items.find((i) => i.id === fileId);
    if (!item || item.id === targetFolder.id) return;
    setConfirmRequest({
      title: 'Move item to folder?',
      description: `Move "${item.name}" into "${targetFolder.name}" inside Google Drive?`,
      itemNames: [item.name],
      confirmLabel: 'Move item',
      onConfirm: () => handleMoveItem(item, targetFolder),
    });
  };

  const handleDropFileOnPhase = async (fileId: string, phase: DeliverablePhase) => {
    if (!activeRoom || !isRoomOwner || !user) return;
    const item = items.find((i) => i.id === fileId);
    if (!item || item.category === 'folder') return;
    const existing = fileMeta[fileId] ?? null;
    try {
      const saved = await saveFileMeta(
        activeRoom.id,
        fileId,
        {
          phase,
          summaryNote: existing?.summaryNote ?? '',
          status: existing?.status ?? 'draft',
          lastStatusBy:
            existing?.lastStatusBy || user.displayName || user.email || 'Owner',
        },
        existing
      );
      setFileMeta((prev) => ({ ...prev, [fileId]: saved }));
      pushToast('success', `Moved "${item.name}" to ${PHASE_META[phase].label}.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update phase.');
    }
  };

  const handleRequestTrashItem = (item: DriveItem) => {
    if (!token) return;
    setConfirmRequest({
      title: `Move ${item.category === 'folder' ? 'folder' : 'file'} to Drive trash?`,
      description:
        'This moves the item to your Google Drive trash. You can restore it from Google Drive Trash if needed.',
      itemNames: [item.name],
      confirmLabel: 'Move to trash',
      destructive: true,
      onConfirm: async () => {
        await trashDriveItem(token, item.id);
        setItems((prev) => prev.filter((it) => it.id !== item.id));
        if (previewItem?.id === item.id) setPreviewItem(null);
        pushToast('success', `Moved "${item.name}" to trash.`);
        if (rootFolder && item.category === 'folder') {
          void loadRootTree(rootFolder.id, token);
        }
      },
    });
  };

  // Multi-select & Bulk Actions
  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkPhase = async (phase: DeliverablePhase) => {
    if (!activeRoom || !isRoomOwner || !user) return;
    const targets = items.filter(
      (i) => selectedIds.has(i.id) && i.category !== 'folder'
    );
    if (targets.length === 0) return;
    try {
      const nextMap = { ...fileMeta };
      for (const item of targets) {
        const existing = fileMeta[item.id] ?? null;
        nextMap[item.id] = await saveFileMeta(
          activeRoom.id,
          item.id,
          {
            phase,
            summaryNote: existing?.summaryNote ?? '',
            status: existing?.status ?? 'draft',
            lastStatusBy:
              existing?.lastStatusBy || user.displayName || user.email || 'Owner',
          },
          existing
        );
      }
      setFileMeta(nextMap);
      setSelectedIds(new Set());
      pushToast(
        'success',
        `Tagged ${targets.length} ${targets.length === 1 ? 'file' : 'files'} as ${PHASE_META[phase].label}.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Bulk tag failed.');
    }
  };

  const handleBulkStatus = async (status: DeliverableStatus) => {
    if (!activeRoom || !user) return;
    const targets = items.filter(
      (i) => selectedIds.has(i.id) && i.category !== 'folder'
    );
    if (targets.length === 0) return;
    const actor = user.displayName || user.email || 'Reviewer';
    try {
      const nextMap = { ...fileMeta };
      for (const item of targets) {
        const existing = fileMeta[item.id] ?? null;
        nextMap[item.id] = await updateFileStatusOnly(
          activeRoom.id,
          item.id,
          resolveEffectivePhase(item, fileMeta, activeRoom.phaseRules),
          status,
          actor,
          existing
        );
      }
      for (const item of targets.slice(0, 10)) {
        const prevStatus = fileMeta[item.id]?.status ?? 'draft';
        recordAudit(activeRoom, {
          type: 'status_change',
          targetId: item.id,
          targetName: item.name,
          detail: `${STATUS_META[prevStatus].label} → ${STATUS_META[status].label} (bulk update)`,
        });
      }
      setFileMeta(nextMap);
      setSelectedIds(new Set());
      pushToast(
        'success',
        `Updated ${targets.length} ${targets.length === 1 ? 'file' : 'files'} to ${STATUS_META[status].label}.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Bulk status update failed.');
    }
  };

  const handleBulkMove = async (targetFolder: { id: string; name: string }) => {
    if (!token || !currentFolder) return;
    const targets = items.filter((i) => selectedIds.has(i.id) && i.id !== targetFolder.id);
    let moved = 0;
    for (const item of targets) {
      try {
        await moveDriveItem(
          token,
          item.id,
          item.parents?.[0] ?? currentFolder.id,
          targetFolder.id
        );
        moved += 1;
      } catch (err) {
        handleDriveAuthError(err);
      }
    }
    setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
    setSelectedIds(new Set());
    pushToast('success', `Moved ${moved} ${moved === 1 ? 'item' : 'items'} to "${targetFolder.name}".`);
  };

  const handleBulkTrash = () => {
    if (!token) return;
    const targets = items.filter((i) => selectedIds.has(i.id));
    if (targets.length === 0) return;
    setConfirmRequest({
      title: `Move ${targets.length} selected ${targets.length === 1 ? 'item' : 'items'} to Drive trash?`,
      description: 'You can restore these items from Google Drive Trash if needed.',
      itemNames: targets.map((t) => t.name),
      confirmLabel: 'Move to trash',
      destructive: true,
      onConfirm: async () => {
        for (const item of targets) {
          await trashDriveItem(token, item.id);
        }
        setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
        setSelectedIds(new Set());
        pushToast('success', `Moved ${targets.length} items to trash.`);
      },
    });
  };

  const handleBulkCopyLinks = () => {
    const selected = items.filter((i) => selectedIds.has(i.id));
    if (selected.length === 0) return;
    const links = selected
      .map((item) => {
        if (activeRoom && item.category !== 'folder') {
          const url = new URL(window.location.href);
          url.search = '';
          url.searchParams.set('room', activeRoom.id);
          url.searchParams.set('file', item.id);
          return url.toString();
        }
        return item.webViewLink || '';
      })
      .filter(Boolean);
    if (links.length === 0) {
      pushToast('info', 'No shareable links available for the selected items.');
      return;
    }
    void copyTextToClipboard(
      links.join('\n'),
      `Copied ${links.length} ${links.length === 1 ? 'link' : 'links'} to clipboard.`
    );
  };

  const handleBulkExportCsv = () => {
    const selected = items.filter((i) => selectedIds.has(i.id));
    if (selected.length === 0) return;
    const escapeCell = (value: string) => {
      const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const openNotesByFile: Record<string, number> = {};
    for (const c of comments) {
      if (c.status === 'open') {
        openNotesByFile[c.fileId] = (openNotesByFile[c.fileId] ?? 0) + 1;
      }
    }
    const headers = [
      'Name',
      'Type',
      'Phase',
      'Status',
      'Due Date',
      'Size',
      'Modified',
      'Open Notes',
      'Link',
    ];
    const rows = selected.map((item) => {
      const phase =
        activeRoom && item.category !== 'folder'
          ? PHASE_META[resolveEffectivePhase(item, fileMeta, activeRoom.phaseRules)].label
          : '';
      const status =
        activeRoom && item.category !== 'folder'
          ? STATUS_META[resolveEffectiveStatus(item.id, fileMeta)].label
          : '';
      const dueDate = item.category !== 'folder' ? fileMeta[item.id]?.dueDate ?? '' : '';
      let link = item.webViewLink || '';
      if (activeRoom && item.category !== 'folder') {
        const url = new URL(window.location.href);
        url.search = '';
        url.searchParams.set('room', activeRoom.id);
        url.searchParams.set('file', item.id);
        link = url.toString();
      }
      return [
        item.name,
        item.category,
        phase,
        status,
        dueDate,
        item.size ? formatFileSize(item.size) : '',
        item.modifiedTime || '',
        String(openNotesByFile[item.id] ?? 0),
        link,
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCell(String(cell))).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const linkEl = document.createElement('a');
    const slug = (activeRoom?.title || 'deliverables')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    linkEl.href = url;
    linkEl.download = `${slug || 'deliverables'}-manifest-${selected.length}.csv`;
    document.body.appendChild(linkEl);
    linkEl.click();
    document.body.removeChild(linkEl);
    URL.revokeObjectURL(url);
    pushToast(
      'success',
      `Exported manifest CSV for ${selected.length} selected ${selected.length === 1 ? 'item' : 'items'}.`
    );
  };

  const handleBulkDueDate = async (dueDate: string) => {
    if (!activeRoom) return;
    const targets = items.filter(
      (i) => selectedIds.has(i.id) && i.category !== 'folder'
    );
    if (targets.length === 0) return;
    try {
      const nextMap = { ...fileMeta };
      for (const item of targets) {
        const existing = fileMeta[item.id] ?? null;
        nextMap[item.id] = await saveFileMeta(
          activeRoom.id,
          item.id,
          {
            phase: existing?.phase ?? resolveEffectivePhase(item, fileMeta, activeRoom.phaseRules),
            summaryNote: existing?.summaryNote ?? '',
            status: existing?.status ?? resolveEffectiveStatus(item.id, fileMeta),
            dueDate,
            lastStatusBy: existing?.lastStatusBy || user?.displayName || user?.email || 'Owner',
          },
          existing
        );
      }
      setFileMeta(nextMap);
      setBulkDueDate('');
      setSelectedIds(new Set());
      pushToast(
        'success',
        dueDate
          ? `Set due date (${dueDate}) on ${targets.length} ${targets.length === 1 ? 'file' : 'files'}.`
          : `Cleared due date on ${targets.length} ${targets.length === 1 ? 'file' : 'files'}.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Bulk due date update failed.');
    }
  };

  const handleExportFilteredCsv = () => {
    if (filteredItems.length === 0) return;
    const escapeCell = (value: string) => {
      const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const openNotesByFile: Record<string, number> = {};
    for (const c of comments) {
      if (c.status === 'open') {
        openNotesByFile[c.fileId] = (openNotesByFile[c.fileId] ?? 0) + 1;
      }
    }
    const headers = [
      'Name',
      'Type',
      'Phase',
      'Status',
      'Due Date',
      'Size',
      'Modified',
      'Open Notes',
      'Summary Note',
      'Link',
    ];
    const rows = filteredItems.map((item) => {
      const isFolder = item.category === 'folder';
      const meta = fileMeta[item.id];
      const phase =
        activeRoom && !isFolder
          ? PHASE_META[resolveEffectivePhase(item, fileMeta, activeRoom.phaseRules)].label
          : '';
      const status =
        activeRoom && !isFolder
          ? STATUS_META[resolveEffectiveStatus(item.id, fileMeta)].label
          : '';
      let link = item.webViewLink || '';
      if (activeRoom && !isFolder) {
        const url = new URL(window.location.href);
        url.search = '';
        url.searchParams.set('room', activeRoom.id);
        url.searchParams.set('file', item.id);
        link = url.toString();
      }
      return [
        item.name,
        item.category,
        phase,
        status,
        meta?.dueDate ?? '',
        item.size ? formatFileSize(item.size) : '',
        item.modifiedTime || '',
        String(openNotesByFile[item.id] ?? 0),
        meta?.summaryNote ?? '',
        link,
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCell(String(cell))).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const linkEl = document.createElement('a');
    const slug = (activeRoom?.title || 'deliverables')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    linkEl.href = url;
    linkEl.download = `${slug || 'deliverables'}-index.csv`;
    document.body.appendChild(linkEl);
    linkEl.click();
    document.body.removeChild(linkEl);
    URL.revokeObjectURL(url);
    pushToast(
      'success',
      `Exported ${filteredItems.length} ${filteredItems.length === 1 ? 'item' : 'items'} to CSV.`
    );
  };

  // File Meta, Sign-offs & Comments
  const handleSaveFileMeta = async (
    item: DriveItem,
    phase: DeliverablePhase,
    summaryNote: string,
    status: DeliverableStatus,
    dueDate?: string
  ) => {
    if (!user || !activeRoom) return;
    const prevMeta = fileMeta[item.id] ?? null;
    try {
      const saved = await saveFileMeta(
        activeRoom.id,
        item.id,
        {
          phase,
          summaryNote,
          status,
          dueDate: dueDate ?? prevMeta?.dueDate ?? '',
          lastStatusBy: user.displayName || user.email || 'Owner',
        },
        prevMeta
      );
      setFileMeta((prev) => ({ ...prev, [item.id]: saved }));
      if ((prevMeta?.status ?? 'draft') !== status) {
        recordAudit(activeRoom, {
          type: 'status_change',
          targetId: item.id,
          targetName: item.name,
          detail: `${STATUS_META[prevMeta?.status ?? 'draft'].label} → ${STATUS_META[status].label}`,
        });
      }
      pushToast('success', 'Saved deliverable details.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not save details.');
    }
  };

  const handleInlineDueDateChange = async (item: DriveItem, dueDate: string) => {
    if (!activeRoom) return;
    const prevMeta = fileMeta[item.id];
    const phase = prevMeta?.phase ?? resolveEffectivePhase(item, fileMeta, activeRoom.phaseRules);
    const summaryNote = prevMeta?.summaryNote ?? '';
    const status = prevMeta?.status ?? resolveEffectiveStatus(item.id, fileMeta);
    await handleSaveFileMeta(item, phase, summaryNote, status, dueDate);
  };

  const handleSaveFilterPreset = () => {
    if (!activeRoom) return;
    const name = presetNameDraft.trim();
    if (!name) return;
    const preset = {
      id: `${Date.now()}`,
      name,
      categoryFilter,
      statusFilter,
      favoritesOnly,
    };
    const next = [...filterPresets, preset].slice(-8);
    setFilterPresets(next);
    try {
      localStorage.setItem(`folioroom_filter_presets_${activeRoom.id}`, JSON.stringify(next));
    } catch {
      // ignore
    }
    setPresetNameDraft('');
    setPresetFormOpen(false);
    pushToast('success', `Saved preset "${name}".`);
  };

  const handleDeleteFilterPreset = (id: string) => {
    if (!activeRoom) return;
    const next = filterPresets.filter((p) => p.id !== id);
    setFilterPresets(next);
    try {
      localStorage.setItem(`folioroom_filter_presets_${activeRoom.id}`, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleUpdateStatus = async (item: DriveItem, status: DeliverableStatus) => {
    if (!user || !activeRoom) return;
    const prevStatus = fileMeta[item.id]?.status ?? 'draft';
    try {
      const saved = await updateFileStatusOnly(
        activeRoom.id,
        item.id,
        resolveEffectivePhase(item, fileMeta, activeRoom.phaseRules),
        status,
        user.displayName || user.email || 'Reviewer',
        fileMeta[item.id] ?? null
      );
      setFileMeta((prev) => ({ ...prev, [item.id]: saved }));
      if (prevStatus !== status) {
        recordAudit(activeRoom, {
          type: 'status_change',
          targetId: item.id,
          targetName: item.name,
          detail: `${STATUS_META[prevStatus].label} → ${STATUS_META[status].label}`,
        });
      }
      pushToast('success', `Status updated to ${STATUS_META[status].label}.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  const handleSaveSignoff = async (
    item: DriveItem,
    decision: SignoffDecision,
    note: string
  ) => {
    if (!user || !activeRoom) return;
    const hasExisting = signoffs.some((s) => s.reviewerUid === user.uid);
    try {
      const saved = await saveFileSignoff(
        activeRoom.id,
        item.id,
        user,
        decision,
        note,
        hasExisting
      );
      setSignoffs((prev) => [
        ...prev.filter((s) => s.reviewerUid !== user.uid),
        saved,
      ]);
      recordAudit(activeRoom, {
        type: 'signoff_decision',
        targetId: item.id,
        targetName: item.name,
        detail: `${SIGNOFF_META[decision].label}${note.trim() ? ` · ${note.trim()}` : ''}`,
      });
      pushToast('success', 'Recorded your review decision.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not save decision.');
    }
  };

  const handleAddComment = async (item: DriveItem, body: string) => {
    if (!user || !activeRoom) return;
    try {
      const created = await addReviewComment(activeRoom.id, user, {
        fileId: item.id,
        fileName: item.name,
        body,
      });
      setComments((prev) => [created, ...prev]);
      recordAudit(activeRoom, {
        type: 'comment_added',
        targetId: item.id,
        targetName: item.name,
        detail: body.trim().slice(0, 180),
      });
      pushToast('success', 'Review note posted.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not post note.');
    }
  };

  const handleReplyToFile = async (fileId: string, fileName: string, body: string) => {
    if (!user || !activeRoom) return;
    try {
      const created = await addReviewComment(activeRoom.id, user, {
        fileId,
        fileName,
        body,
      });
      setComments((prev) => [created, ...prev]);
      recordAudit(activeRoom, {
        type: 'comment_added',
        targetId: fileId,
        targetName: fileName,
        detail: body.trim().slice(0, 180),
      });
      pushToast('success', 'Reply posted.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not post reply.';
      pushToast('error', message);
      throw err;
    }
  };

  const handleToggleCommentStatus = async (comment: ReviewComment) => {
    if (!activeRoom) return;
    const nextStatus = comment.status === 'open' ? 'resolved' : 'open';
    try {
      await setCommentStatus(activeRoom.id, comment.id, nextStatus);
      setComments((prev) =>
        prev.map((c) => (c.id === comment.id ? { ...c, status: nextStatus } : c))
      );
      recordAudit(activeRoom, {
        type: 'comment_resolved',
        targetId: comment.fileId,
        targetName: comment.fileName,
        detail: nextStatus === 'resolved' ? 'Marked note resolved' : 'Reopened review note',
      });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update note.');
    }
  };

  const handleResolveAllFileComments = async (
    fileId: string,
    fileName: string,
    openCommentIds: string[]
  ) => {
    if (!activeRoom || openCommentIds.length === 0) return;
    try {
      await resolveAllFileComments(activeRoom.id, openCommentIds);
      const idSet = new Set(openCommentIds);
      setComments((prev) =>
        prev.map((c) => (idSet.has(c.id) ? { ...c, status: 'resolved' } : c))
      );
      recordAudit(activeRoom, {
        type: 'comment_resolved',
        targetId: fileId,
        targetName: fileName,
        detail: `Resolved ${openCommentIds.length} open ${openCommentIds.length === 1 ? 'note' : 'notes'}`,
      });
      pushToast(
        'success',
        `Resolved ${openCommentIds.length} open ${openCommentIds.length === 1 ? 'note' : 'notes'}.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not resolve notes.');
    }
  };

  const handleRequestDeleteComment = (comment: ReviewComment) => {
    if (!activeRoom) return;
    setConfirmRequest({
      title: 'Delete review note?',
      description: 'This permanently removes this review comment from the deal room.',
      itemNames: [comment.body.slice(0, 100)],
      confirmLabel: 'Delete note',
      destructive: true,
      onConfirm: async () => {
        await deleteReviewComment(activeRoom.id, comment.id);
        setComments((prev) => prev.filter((c) => c.id !== comment.id));
        pushToast('success', 'Review note deleted.');
      },
    });
  };

  // Milestones
  const handleAddMilestone = async (input: {
    title: string;
    dueDate: string;
    status: MilestoneStatus;
    linkedFileIds: string[];
  }) => {
    if (!activeRoom) return;
    const created = await createMilestone(activeRoom.id, {
      ...input,
      order: milestones.length,
    });
    setMilestones((prev) => [...prev, created]);
    pushToast('success', 'Milestone added.');
  };

  const handleUpdateMilestone = async (
    milestone: Milestone,
    input: {
      title: string;
      dueDate: string;
      status: MilestoneStatus;
      linkedFileIds: string[];
    }
  ) => {
    if (!activeRoom) return;
    await updateMilestone(activeRoom.id, milestone.id, {
      ...input,
      order: milestone.order,
    });
    setMilestones((prev) =>
      prev.map((m) => (m.id === milestone.id ? { ...m, ...input } : m))
    );
  };

  const handleCompleteMilestone = async (milestone: Milestone) => {
    await handleUpdateMilestone(milestone, {
      title: milestone.title,
      dueDate: milestone.dueDate,
      status: 'completed',
      linkedFileIds: milestone.linkedFileIds,
    });
    pushToast('success', `Completed "${milestone.title}".`);
  };

  const handleReorderMilestones = async (ordered: Milestone[]) => {
    if (!activeRoom) return;
    const previous = milestones;
    setMilestones(ordered.map((m, idx) => ({ ...m, order: idx })));
    try {
      await reorderMilestones(activeRoom.id, ordered);
    } catch (err) {
      setMilestones(previous);
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Could not save milestone order.'
      );
    }
  };

  const handleDeleteMilestone = (milestone: Milestone) => {
    if (!activeRoom) return;
    setConfirmRequest({
      title: 'Delete milestone?',
      description: 'Linked Drive files will not be affected.',
      itemNames: [milestone.title],
      confirmLabel: 'Delete milestone',
      destructive: true,
      onConfirm: async () => {
        await deleteMilestone(activeRoom.id, milestone.id);
        setMilestones((prev) => prev.filter((m) => m.id !== milestone.id));
        pushToast('success', 'Milestone deleted.');
      },
    });
  };

  const handleOpenFileById = async (fileId: string, fallbackName = 'Deliverable') => {
    const match = items.find((i) => i.id === fileId);
    if (match) {
      setPreviewItem(match);
      return;
    }
    if (token) {
      try {
        const fetched = await getFileMetaById(token, fileId);
        setPreviewItem(fetched);
        return;
      } catch {
        // fall through
      }
    }
    setPreviewItem({
      id: fileId,
      name: fallbackName,
      mimeType: 'application/octet-stream',
      category: 'other',
      defaultPhase: 'deliverables',
      webViewLink: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`,
    });
  };

  const handleDuplicateRoom = async (source: DealRoom) => {
    if (!user) return;
    try {
      const created = await duplicateRoom(user.uid, source);
      setOwnedRooms((prev) => [created, ...prev]);
      setEditingRoom(created);
      setRoomModalInitialTab('general');
      setRoomModalOpen(true);
      pushToast('success', `Duplicated “${source.title}” with rules and milestones.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not duplicate room.');
    }
  };

  const handleOpenActionItem = (room: DealRoom, target: CrossRoomActionTarget) => {
    openRoom(room);
    if (target.kind === 'note' && target.fileId) {
      setActiveSection('notes');
    } else if (target.kind === 'changes' && target.fileId) {
      void handleOpenFileById(target.fileId, target.fileName || 'Deliverable');
    }
  };

  const handleDownloadFile = async (item: DriveItem) => {
    if (!token) return;
    try {
      await downloadDriveFile(token, item.id, item.name);
      pushToast('success', `Downloading “${item.name}”…`);
    } catch (err) {
      handleDriveAuthError(err);
      pushToast('error', err instanceof Error ? err.message : 'Could not download file.');
    }
  };

  const handleVersionUploaded = (updatedItem: DriveItem) => {
    setItems((prev) => prev.map((it) => (it.id === updatedItem.id ? updatedItem : it)));
    setPreviewItem((prev) => (prev && prev.id === updatedItem.id ? updatedItem : prev));
    if (activeRoom) {
      recordAudit(activeRoom, {
        type: 'file_uploaded',
        targetId: updatedItem.id,
        targetName: updatedItem.name,
        detail: 'Uploaded a new version',
      });
    }
    pushToast('success', `Uploaded a new version of “${updatedItem.name}”.`);
  };

  const commentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of comments) {
      counts[c.fileId] = (counts[c.fileId] ?? 0) + 1;
    }
    return counts;
  }, [comments]);

  const openNotesCount = useMemo(
    () => (activeRoom ? comments.filter((c) => c.status === 'open').length : 0),
    [activeRoom, comments]
  );

  // Hydrate per-user last-seen timestamps for Review Notes unread badges
  useEffect(() => {
    if (!userId) {
      setNotesSeenAtByRoom({});
      return;
    }
    try {
      const raw = localStorage.getItem(`folioroom_notes_seen_v1_${userId}`);
      if (!raw) {
        setNotesSeenAtByRoom({});
        return;
      }
      const parsed = JSON.parse(raw) as Record<string, number>;
      setNotesSeenAtByRoom(parsed && typeof parsed === 'object' ? parsed : {});
    } catch {
      setNotesSeenAtByRoom({});
    }
  }, [userId]);

  // Mark active room's Review Notes as read whenever the user views the Review Notes tab
  useEffect(() => {
    if (!userId || !activeRoomId || activeSection !== 'notes') return;
    const latestCommentMs = comments.reduce((max, c) => {
      const ms = c.createdAt?.getTime() ?? 0;
      return ms > max ? ms : max;
    }, Date.now());
    setNotesSeenAtByRoom((prev) => {
      if ((prev[activeRoomId] ?? 0) >= latestCommentMs) return prev;
      const next = { ...prev, [activeRoomId]: latestCommentMs };
      try {
        localStorage.setItem(`folioroom_notes_seen_v1_${userId}`, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, [userId, activeRoomId, activeSection, comments]);

  const unreadCountsByRoom = useMemo(() => {
    const map: Record<string, number> = {};
    if (!userId) return map;
    for (const room of allRooms) {
      const seenAt = notesSeenAtByRoom[room.id] ?? 0;
      if (room.id === activeRoomId) {
        const count = comments.filter(
          (c) =>
            c.status === 'open' &&
            c.authorUid !== userId &&
            (c.createdAt?.getTime() ?? 0) > seenAt
        ).length;
        if (count > 0) map[room.id] = count;
      } else {
        const metaList = statsMap[room.id]?.openCommentsMeta;
        if (metaList && metaList.length > 0) {
          const count = metaList.filter(
            (c) => c.authorUid !== userId && c.createdAtMs > seenAt
          ).length;
          if (count > 0) map[room.id] = count;
        }
      }
    }
    return map;
  }, [allRooms, activeRoomId, comments, statsMap, notesSeenAtByRoom, userId]);

  const unreadNotesCount = activeRoomId ? unreadCountsByRoom[activeRoomId] ?? 0 : 0;

  const handleMarkAllRoomsRead = useCallback(() => {
    if (!userId) return;
    const now = Date.now();
    const next: Record<string, number> = { ...notesSeenAtByRoom };
    for (const room of allRooms) {
      let maxMs = Math.max(now, next[room.id] ?? 0);
      if (room.id === activeRoomId) {
        for (const c of comments) {
          const ms = c.createdAt?.getTime() ?? 0;
          if (ms > maxMs) maxMs = ms;
        }
      } else {
        const metaList = statsMap[room.id]?.openCommentsMeta ?? [];
        for (const m of metaList) {
          if (m.createdAtMs > maxMs) maxMs = m.createdAtMs;
        }
      }
      next[room.id] = maxMs;
    }
    setNotesSeenAtByRoom(next);
    try {
      localStorage.setItem(`folioroom_notes_seen_v1_${userId}`, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    pushToast('success', 'Marked all room review notes as read.');
  }, [userId, allRooms, activeRoomId, comments, statsMap, notesSeenAtByRoom, pushToast]);

  const changesRequestedCount = useMemo(
    () =>
      activeRoom
        ? Object.values(fileMeta).filter((m) => m.status === 'changes_requested').length
        : 0,
    [activeRoom, fileMeta]
  );

  const { viewCounts, lastVisitByEmail } = useMemo(() => {
    const views: Record<string, number> = {};
    const visits: Record<string, Date> = {};
    for (const ev of auditEvents) {
      if (ev.type === 'file_view' && ev.targetId) {
        views[ev.targetId] = (views[ev.targetId] ?? 0) + 1;
      }
      if (ev.type === 'room_visit' && ev.actorEmail && ev.createdAt) {
        const key = ev.actorEmail.toLowerCase();
        const prev = visits[key];
        if (!prev || ev.createdAt.getTime() > prev.getTime()) {
          visits[key] = ev.createdAt;
        }
      }
    }
    return { viewCounts: views, lastVisitByEmail: visits };
  }, [auditEvents]);

  const statusCounts = useMemo(() => {
    const counts: Record<DeliverableStatus, number> = {
      draft: 0,
      in_review: 0,
      changes_requested: 0,
      approved: 0,
    };
    for (const item of items) {
      if (item.category === 'folder') continue;
      counts[resolveEffectiveStatus(item.id, fileMeta)] += 1;
    }
    return counts;
  }, [items, fileMeta]);

  const roomProgress = useMemo(() => {
    if (!activeRoom) return null;
    if (milestones.length > 0) {
      const done = milestones.filter((m) => m.status === 'completed').length;
      const total = milestones.length;
      return {
        percent: Math.round((done / total) * 100),
        label: `${done}/${total} milestone${total === 1 ? '' : 's'} complete`,
      };
    }
    const deliverableFiles = items.filter((item) => item.category !== 'folder');
    if (deliverableFiles.length === 0) return null;
    const approved = deliverableFiles.filter(
      (item) => resolveEffectiveStatus(item.id, fileMeta) === 'approved'
    ).length;
    return {
      percent: Math.round((approved / deliverableFiles.length) * 100),
      label: `${approved}/${deliverableFiles.length} approved`,
    };
  }, [activeRoom, milestones, items, fileMeta]);

  const roomReadiness = useMemo(() => {
    if (!activeRoom) return null;
    const todayIso = new Date().toISOString().slice(0, 10);
    const deliverableFiles = items.filter((it) => it.category !== 'folder');
    const approvedCount = deliverableFiles.filter(
      (it) => resolveEffectiveStatus(it.id, fileMeta) === 'approved'
    ).length;
    const changesCount = deliverableFiles.filter(
      (it) => resolveEffectiveStatus(it.id, fileMeta) === 'changes_requested'
    ).length;
    const overdueDeliverables = deliverableFiles.filter((it) => {
      const dd = fileMeta[it.id]?.dueDate;
      return Boolean(dd && dd < todayIso && resolveEffectiveStatus(it.id, fileMeta) !== 'approved');
    }).length;
    const milestonesDone = milestones.filter((m) => m.status === 'completed').length;
    const overdueMilestones = milestones.filter(
      (m) => m.dueDate && m.status !== 'completed' && m.dueDate < todayIso
    ).length;
    const blockerCount = overdueMilestones + overdueDeliverables + changesCount + openNotesCount;
    const totalWeight = milestones.length + deliverableFiles.length;
    const doneWeight = milestonesDone + approvedCount;
    const readinessPercent =
      totalWeight > 0 ? Math.round((doneWeight / totalWeight) * 100) : 0;
    return {
      readinessPercent,
      approvedCount,
      totalFiles: deliverableFiles.length,
      milestonesDone,
      milestonesTotal: milestones.length,
      overdueMilestones,
      overdueDeliverables,
      changesCount,
      openNotes: openNotesCount,
      blockerCount,
    };
  }, [activeRoom, items, fileMeta, milestones, openNotesCount]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all') {
        if (item.category === 'folder') return false;
        if (resolveEffectiveStatus(item.id, fileMeta) !== statusFilter) return false;
      }
      if (favoritesOnly) {
        if (item.category === 'folder' || !favoriteFileIds.has(item.id)) return false;
      }
      if (q && !isRemoteSearch) {
        const note = fileMeta[item.id]?.summaryNote?.toLowerCase() ?? '';
        return item.name.toLowerCase().includes(q) || note.includes(q);
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === 'name' && a.category === 'folder' && b.category !== 'folder') return -1;
      if (sortKey === 'name' && a.category !== 'folder' && b.category === 'folder') return 1;
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = a.name.localeCompare(b.name, undefined, { numeric: true });
          break;
        case 'modifiedTime':
          cmp =
            new Date(a.modifiedTime ?? 0).getTime() -
            new Date(b.modifiedTime ?? 0).getTime();
          break;
        case 'size':
          cmp = Number(a.size ?? 0) - Number(b.size ?? 0);
          break;
        case 'category':
          cmp = a.category.localeCompare(b.category);
          break;
        case 'status':
          cmp =
            STATUS_META[resolveEffectiveStatus(a.id, fileMeta)].order -
            STATUS_META[resolveEffectiveStatus(b.id, fileMeta)].order;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    items,
    searchQuery,
    isRemoteSearch,
    categoryFilter,
    statusFilter,
    favoritesOnly,
    favoriteFileIds,
    fileMeta,
    sortKey,
    sortDir,
  ]);

  // Prev / Next previewable files for keyboard navigation
  const previewableList = useMemo(
    () => filteredItems.filter((i) => i.category !== 'folder'),
    [filteredItems]
  );
  const currentPreviewIdx = previewItem
    ? previewableList.findIndex((i) => i.id === previewItem.id)
    : -1;

  // J / K (+ Enter) keyboard navigation across deliverable cards and rows
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (needsAuth || activeSection !== 'deliverables' || commandOpen || shortcutsOpen) return;
      if (
        roomModalOpen ||
        Boolean(shareModalRoom) ||
        reportModalOpen ||
        digestModalOpen ||
        actionQueueOpen ||
        browseModalOpen ||
        uploadModalOpen ||
        newFolderModalOpen ||
        quickCreateOpen ||
        bulkMoveOpen ||
        Boolean(renameTarget) ||
        Boolean(moveTarget) ||
        Boolean(confirmRequest)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key !== 'j' && key !== 'k' && e.key !== 'Enter') return;
      if (previewableList.length === 0) return;

      if (key === 'j' || key === 'k') {
        e.preventDefault();
        const dir = key === 'j' ? 1 : -1;
        if (previewItem) {
          const curIdx = previewableList.findIndex((i) => i.id === previewItem.id);
          const nextIdx =
            curIdx === -1
              ? 0
              : Math.max(0, Math.min(previewableList.length - 1, curIdx + dir));
          const next = previewableList[nextIdx];
          setPreviewItem(next);
          setFocusedItemId(next.id);
          return;
        }
        const curIdx = focusedItemId
          ? previewableList.findIndex((i) => i.id === focusedItemId)
          : -1;
        const nextIdx =
          curIdx === -1
            ? dir === 1
              ? 0
              : previewableList.length - 1
            : Math.max(0, Math.min(previewableList.length - 1, curIdx + dir));
        const nextId = previewableList[nextIdx].id;
        setFocusedItemId(nextId);
        requestAnimationFrame(() => {
          const el = document.querySelector(`[data-item-id="${CSS.escape(nextId)}"]`);
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
      } else if (e.key === 'Enter' && !previewItem && focusedItemId) {
        const match = previewableList.find((i) => i.id === focusedItemId);
        if (match) {
          e.preventDefault();
          setPreviewItem(match);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    needsAuth,
    activeSection,
    commandOpen,
    shortcutsOpen,
    roomModalOpen,
    shareModalRoom,
    reportModalOpen,
    digestModalOpen,
    actionQueueOpen,
    browseModalOpen,
    uploadModalOpen,
    newFolderModalOpen,
    quickCreateOpen,
    bulkMoveOpen,
    renameTarget,
    moveTarget,
    confirmRequest,
    previewableList,
    previewItem,
    focusedItemId,
  ]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'modifiedTime' || key === 'size' ? 'desc' : 'asc');
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--background)] text-[var(--muted)] text-sm">
        Checking session…
      </div>
    );
  }

  if (needsAuth || !user || !token) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        theme={theme}
        onChangeTheme={setTheme}
      />
    );
  }

  const compact = theme === 'compact';
  const coverSrc =
    activeRoom?.coverImageUrl && !coverError
      ? activeRoom.coverImageUrl
      : theme === 'dark'
        ? DARK_COVER
        : LIGHT_COVER;

  const accentTone = activeRoom ? ACCENT_TONE_META[activeRoom.accentTone] : ACCENT_TONE_META.cobalt;
  const monogramBg = theme === 'dark' ? accentTone.darkSwatch : accentTone.swatch;

  const ROOM_ACCENT_PALETTE: Record<
    AccentTone,
    {
      light: { accent: string; hover: string; soft: string };
      dark: { accent: string; hover: string; soft: string };
    }
  > = {
    slate: {
      light: { accent: '#334155', hover: '#1E293B', soft: '#F1F5F9' },
      dark: { accent: '#94A3B8', hover: '#CBD5E1', soft: '#1E293B' },
    },
    cobalt: {
      light: { accent: '#1E40AF', hover: '#1D3A9E', soft: '#EFF4FF' },
      dark: { accent: '#60A5FA', hover: '#93C5FD', soft: '#17253B' },
    },
    emerald: {
      light: { accent: '#166534', hover: '#14532D', soft: '#ECFDF5' },
      dark: { accent: '#4ADE80', hover: '#86EFAC', soft: '#0F291E' },
    },
    amber: {
      light: { accent: '#92400E', hover: '#78350F', soft: '#FFFBEB' },
      dark: { accent: '#FBBF24', hover: '#FCD34D', soft: '#2B210E' },
    },
  };

  const roomAccentStyle: React.CSSProperties | undefined =
    activeRoom && activeSection !== 'rooms'
      ? ({
          '--accent':
            theme === 'dark'
              ? ROOM_ACCENT_PALETTE[activeRoom.accentTone].dark.accent
              : ROOM_ACCENT_PALETTE[activeRoom.accentTone].light.accent,
          '--accent-hover':
            theme === 'dark'
              ? ROOM_ACCENT_PALETTE[activeRoom.accentTone].dark.hover
              : ROOM_ACCENT_PALETTE[activeRoom.accentTone].light.hover,
          '--accent-soft':
            theme === 'dark'
              ? ROOM_ACCENT_PALETTE[activeRoom.accentTone].dark.soft
              : ROOM_ACCENT_PALETTE[activeRoom.accentTone].light.soft,
        } as React.CSSProperties)
      : undefined;

  return (
    <div
      style={roomAccentStyle}
      className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]"
    >
      {!presentationMode && (
        <TopBar
          activeSection={activeSection}
          hasActiveRoom={Boolean(currentFolder && canManageDrive)}
          openNotesCount={openNotesCount}
          unreadNotesCount={unreadNotesCount}
          changesRequestedCount={changesRequestedCount}
          onSelectSection={setActiveSection}
          onPrimaryAction={() => {
            if (activeSection === 'deliverables' && currentFolder && canManageDrive) {
              setUploadModalOpen(true);
            } else {
              setEditingRoom(null);
              setRoomModalInitialTab(undefined);
              setRoomModalOpen(true);
            }
          }}
          onToggleMobileSidebar={() => setMobileSidebarOpen((v) => !v)}
        />
      )}

      {/* Presentation Mode minimal exit bar + floating Client Sign-Off bar */}
      {presentationMode && (
        <>
          <div className="sticky top-0 z-30 h-12 px-6 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-sm flex items-center justify-between gap-4">
            <span className="text-xs font-medium text-[var(--muted)] truncate">
              Presentation mode · {activeRoom?.clientName || ''} {activeRoom?.title || currentFolder?.name}
            </span>
            <button
              type="button"
              onClick={() => setPresentationMode(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Exit presentation
            </button>
          </div>

          {activeRoom && roomReadiness && (
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 surface-glass border border-[var(--border-strong)] rounded-full shadow-xl px-4 py-2 flex items-center gap-3 max-w-[94vw]"
            >
              <div className="flex items-center gap-2 text-xs whitespace-nowrap">
                <span className="font-semibold text-[var(--foreground)] font-mono-tabular">
                  {roomReadiness.approvedCount}/{roomReadiness.totalFiles} approved
                </span>
                <div className="hidden sm:block w-16 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{
                      width: `${
                        roomReadiness.totalFiles > 0
                          ? Math.round(
                              (roomReadiness.approvedCount / roomReadiness.totalFiles) * 100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {previewItem &&
                previewItem.category !== 'folder' &&
                (isRoomOwner ||
                  (effectiveRole === 'reviewer' &&
                    activeRoom.approvalMode === 'single_status')) && (
                  <div className="flex items-center gap-1.5 pl-3 border-l border-[var(--border)]">
                    <span className="hidden md:inline text-[11px] text-[var(--muted)] max-w-[140px] truncate">
                      {previewItem.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleUpdateStatus(previewItem, 'approved')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        resolveEffectiveStatus(previewItem.id, fileMeta) === 'approved'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateStatus(previewItem, 'changes_requested')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        resolveEffectiveStatus(previewItem.id, fileMeta) === 'changes_requested'
                          ? 'bg-red-600 text-white'
                          : 'bg-red-500/12 text-red-700 dark:text-red-300 hover:bg-red-600 hover:text-white'
                      }`}
                    >
                      Changes
                    </button>
                  </div>
                )}

              <button
                type="button"
                onClick={() => setPresentationMode(false)}
                className="ml-1 pl-2.5 border-l border-[var(--border)] text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer whitespace-nowrap"
              >
                Exit
              </button>
            </motion.div>
          )}
        </>
      )}

      <div className="flex-1 flex min-h-0">
        {!presentationMode && (
          <Sidebar
            user={user}
            ownedRooms={ownedRooms}
            sharedRooms={sharedRooms}
            activeRoom={activeRoom}
            adHocFolder={adHocFolder}
            currentFolderId={currentFolder?.id ?? null}
            folderTree={folderTree}
            expandedFolderIds={expandedFolderIds}
            activeSection={activeSection}
            openNotesCount={openNotesCount}
            unreadNotesCount={unreadNotesCount}
            unreadCountsByRoom={unreadCountsByRoom}
            changesRequestedCount={changesRequestedCount}
            actionQueueCount={actionQueueCounts.total}
            actionQueueOverdueCount={actionQueueCounts.overdue}
            mobileOpen={mobileSidebarOpen}
            canDragMove={canManageDrive}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            onSelectRoom={openRoom}
            onSelectSection={setActiveSection}
            onOpenNewRoom={() => {
              setEditingRoom(null);
              setRoomModalOpen(true);
            }}
            onOpenAdHocPicker={() => setBrowseModalOpen(true)}
            onOpenCommandPalette={() => setCommandOpen(true)}
            onOpenActionQueue={() => setActionQueueOpen(true)}
            onSelectFolderNode={handleSelectTreeNode}
            onToggleFolderExpand={handleToggleFolderExpand}
            onDropFileOnFolder={handleDropFileOnFolder}
            onSignOut={handleSignOut}
          />
        )}

        <main
          className={`flex-1 min-w-0 px-4 sm:px-8 py-6 lg:py-8 ${
            presentationMode ? 'max-w-7xl mx-auto' : 'max-w-[1440px]'
          }`}
        >
          {sessionExpired && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-[var(--surface)] text-sm"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Your Google Drive session expired. Re-authenticate to continue.</span>
              </div>
              <button
                type="button"
                onClick={handleLogin}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] text-white cursor-pointer"
              >
                Sign in again
              </button>
            </div>
          )}

          {activeSection === 'rooms' && (
            <RoomDirectoryView
              ownedRooms={ownedRooms}
              sharedRooms={sharedRooms}
              legacyRooms={legacyRooms}
              migratingLegacy={migratingLegacy}
              statsMap={statsMap}
              unreadCountsByRoom={unreadCountsByRoom}
              templatesCount={templates.length}
              loading={roomsLoading}
              theme={theme}
              onOpenRoom={openRoom}
              onOpenActionItem={handleOpenActionItem}
              onOpenActionQueue={() => setActionQueueOpen(true)}
              onDuplicateRoom={(room) => void handleDuplicateRoom(room)}
              onCreateRoom={() => {
                setEditingRoom(null);
                setRoomModalInitialTab(undefined);
                setRoomModalOpen(true);
              }}
              onBrowseAdHoc={() => setBrowseModalOpen(true)}
              onEditRoom={(room) => {
                setEditingRoom(room);
                setRoomModalInitialTab(undefined);
                setRoomModalOpen(true);
              }}
              onShareRoom={(room) => {
                setMembers([]);
                setShareModalRoom(room);
                void listRoomMembers(room.id)
                  .then(setMembers)
                  .catch((err) => {
                    pushToast(
                      'error',
                      err instanceof Error ? err.message : 'Could not load collaborators.',
                    );
                  });
              }}
              onTogglePin={handleTogglePin}
              onToggleArchive={handleToggleArchive}
              onCopyRoomLink={handleCopyRoomLink}
              onSaveAsTemplate={(room) => void handleSaveRoomAsTemplate(room)}
              onDeleteRoom={handleRequestDeleteRoom}
              onMigrateLegacy={handleMigrateLegacyRooms}
              onMarkAllRoomsRead={handleMarkAllRoomsRead}
            />
          )}

          {activeSection === 'deliverables' && (
            <div
              className="relative space-y-6 animate-fade-up"
              onDragEnter={(e) => {
                if (!currentFolder || !canManageDrive) return;
                const types = Array.from(e.dataTransfer.types);
                const isExternalFile =
                  types.includes('Files') &&
                  !types.includes('application/x-folioroom-file') &&
                  !types.includes('application/x-folioroom-featured');
                if (!isExternalFile) return;
                e.preventDefault();
                fileDragDepthRef.current += 1;
                setIsFileDragActive(true);
              }}
              onDragOver={(e) => {
                if (!currentFolder || !canManageDrive) return;
                const types = Array.from(e.dataTransfer.types);
                const isExternalFile =
                  types.includes('Files') &&
                  !types.includes('application/x-folioroom-file') &&
                  !types.includes('application/x-folioroom-featured');
                if (!isExternalFile) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDragLeave={() => {
                if (fileDragDepthRef.current <= 0) return;
                fileDragDepthRef.current -= 1;
                if (fileDragDepthRef.current === 0) {
                  setIsFileDragActive(false);
                }
              }}
              onDrop={(e) => {
                const types = Array.from(e.dataTransfer.types);
                const isExternalFile =
                  types.includes('Files') &&
                  !types.includes('application/x-folioroom-file') &&
                  !types.includes('application/x-folioroom-featured');
                fileDragDepthRef.current = 0;
                setIsFileDragActive(false);
                if (!isExternalFile || !currentFolder || !canManageDrive) return;
                e.preventDefault();
                if (e.dataTransfer.files?.length > 0) {
                  void handleDropUploadFiles(e.dataTransfer.files);
                }
              }}
            >
              {(isFileDragActive || uploadingDroppedFiles) && currentFolder && (
                <div className="pointer-events-none fixed inset-4 z-40 rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[var(--background)]/80 backdrop-blur-sm flex items-center justify-center">
                  <div className="px-6 py-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg text-center space-y-1.5">
                    <Upload className={`w-6 h-6 mx-auto text-[var(--accent)] ${uploadingDroppedFiles ? 'animate-pulse' : ''}`} />
                    <p className="text-sm font-semibold text-[var(--foreground)]">
                      {uploadingDroppedFiles
                        ? `Uploading to “${currentFolder.name}”…`
                        : `Drop files to upload to “${currentFolder.name}”`}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      Files will be saved directly to Google Drive.
                    </p>
                  </div>
                </div>
              )}
              {!currentFolder ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
                  <FolderOpen className="w-9 h-9 text-[var(--muted)] mx-auto mb-3" />
                  <h1 className="font-display text-2xl font-medium text-[var(--foreground)] mb-2">
                    Open a project folder
                  </h1>
                  <p className="text-sm text-[var(--muted)] max-w-md mx-auto mb-6">
                    Select a saved deal room from the sidebar, create a new room, or browse any
                    Google Drive folder directly.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRoom(null);
                        setRoomModalOpen(true);
                      }}
                      className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white cursor-pointer"
                    >
                      New Deal Room
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrowseModalOpen(true)}
                      className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] cursor-pointer"
                    >
                      Browse Google Drive
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Branded Room Cover Header (collapsible for denser workspace) */}
                  {activeRoom &&
                    (coverCollapsed ? (
                      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {activeRoom.logoUrl && !logoError ? (
                            <img
                              src={activeRoom.logoUrl}
                              alt={activeRoom.clientName}
                              referrerPolicy="no-referrer"
                              onError={() => setLogoError(true)}
                              className="w-8 h-8 rounded-md object-contain bg-white border border-[var(--border)] shrink-0"
                            />
                          ) : (
                            <div
                              className="w-8 h-8 rounded-md flex items-center justify-center text-xs font-semibold text-white shrink-0"
                              style={{ backgroundColor: monogramBg }}
                            >
                              {getClientMonogram(activeRoom.clientName)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <h1 className="font-display text-lg font-medium text-[var(--foreground)] truncate">
                                {activeRoom.title}
                              </h1>
                              <span className="text-xs text-[var(--muted)]">
                                {activeRoom.clientName}
                              </span>
                              {roomProgress && (
                                <span className="text-xs font-mono-tabular text-emerald-700 dark:text-emerald-400">
                                  · {roomProgress.percent}%
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {!presentationMode && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyBriefingSummary(activeRoom)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
                              title="Copy full client briefing summary"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Copy brief</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyRoomLink(activeRoom)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Copy link</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setReportModalOpen(true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Report</span>
                            </button>
                            {isRoomOwner && (
                              <button
                                type="button"
                                onClick={() => setDigestModalOpen(true)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
                                title="Schedule or preview automated email digest"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Digest</span>
                              </button>
                            )}
                            {isRoomOwner && (
                              <button
                                type="button"
                                onClick={() => setShareModalRoom(activeRoom)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                Share
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={toggleCoverCollapsed}
                              className="p-1.5 rounded-md border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                              title="Expand cover banner"
                              aria-label="Expand cover banner"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="relative rounded-xl overflow-hidden border border-[var(--border)] min-h-[168px] flex items-end bg-[var(--surface)]">
                        <img
                          src={coverSrc}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={() => setCoverError(true)}
                          className="absolute inset-0 w-full h-full object-cover animate-cover-breath"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/48 to-black/20" />
                        <div className="relative z-10 w-full p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                          <div className="flex items-start gap-4 min-w-0">
                            {activeRoom.logoUrl && !logoError ? (
                              <img
                                src={activeRoom.logoUrl}
                                alt={activeRoom.clientName}
                                referrerPolicy="no-referrer"
                                onError={() => setLogoError(true)}
                                className="w-12 h-12 rounded-lg object-contain bg-white border border-white/25 shrink-0"
                              />
                            ) : (
                              <div
                                className="w-12 h-12 rounded-lg flex items-center justify-center text-sm font-semibold text-white shrink-0 border border-white/25"
                                style={{ backgroundColor: monogramBg }}
                              >
                                {getClientMonogram(activeRoom.clientName)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-white/80 mb-0.5">
                                {activeRoom.clientName} · {effectiveRole}
                              </p>
                              <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-white truncate">
                                {activeRoom.title}
                              </h1>
                              {activeRoom.description && (
                                <p className="text-sm text-white/80 mt-1 max-w-2xl line-clamp-2">
                                  {activeRoom.description}
                                </p>
                              )}
                              {(activeRoom.keyContactName || activeRoom.keyContactEmail) && (
                                <div className="mt-2.5 inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-white/12 border border-white/20 backdrop-blur-sm text-[11px] text-white/90">
                                  <UserIcon className="w-3 h-3 text-white/75 shrink-0" />
                                  <span className="font-medium">
                                    {activeRoom.keyContactName || 'Key contact'}
                                  </span>
                                  {activeRoom.keyContactEmail && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void copyTextToClipboard(
                                          activeRoom.keyContactEmail!,
                                          `Copied ${activeRoom.keyContactEmail}`
                                        )
                                      }
                                      className="inline-flex items-center gap-1 text-white/80 hover:text-white underline-offset-2 hover:underline cursor-pointer"
                                      title="Copy contact email"
                                    >
                                      <span>{activeRoom.keyContactEmail}</span>
                                      <Copy className="w-2.5 h-2.5" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {!presentationMode && (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleCopyBriefingSummary(activeRoom)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/15 text-white border border-white/25 hover:bg-white/25 backdrop-blur-sm cursor-pointer whitespace-nowrap"
                                title="Copy full client briefing summary"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                Copy brief
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyRoomLink(activeRoom)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/15 text-white border border-white/25 hover:bg-white/25 backdrop-blur-sm cursor-pointer whitespace-nowrap"
                                title="Copy direct room link"
                              >
                                <Link2 className="w-3.5 h-3.5" />
                                Copy link
                              </button>
                              <button
                                type="button"
                                onClick={() => setReportModalOpen(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/15 text-white border border-white/25 hover:bg-white/25 backdrop-blur-sm cursor-pointer whitespace-nowrap"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                Report
                              </button>
                              <button
                                type="button"
                                onClick={() => setPresentationMode(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/15 text-white border border-white/25 hover:bg-white/25 backdrop-blur-sm cursor-pointer whitespace-nowrap"
                              >
                                <Maximize2 className="w-3.5 h-3.5" />
                                Present
                              </button>
                              {isRoomOwner && (
                                <button
                                  type="button"
                                  onClick={() => setDigestModalOpen(true)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/15 text-white border border-white/25 hover:bg-white/25 backdrop-blur-sm cursor-pointer whitespace-nowrap"
                                  title="Schedule or preview automated email digest"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                  Digest
                                </button>
                              )}
                              {isRoomOwner && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setShareModalRoom(activeRoom)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white text-[#11161D] hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                  >
                                    <Share2 className="w-3.5 h-3.5" />
                                    Share
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingRoom(activeRoom);
                                      setRoomModalInitialTab(undefined);
                                      setRoomModalOpen(true);
                                    }}
                                    className="p-1.5 rounded-lg bg-white/15 text-white border border-white/25 hover:bg-white/25 backdrop-blur-sm cursor-pointer"
                                    title="Room settings"
                                    aria-label="Room settings"
                                  >
                                    <Settings2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={toggleCoverCollapsed}
                                className="p-1.5 rounded-lg bg-white/15 text-white border border-white/25 hover:bg-white/25 backdrop-blur-sm cursor-pointer"
                                title="Collapse cover banner"
                                aria-label="Collapse cover banner"
                              >
                                <ChevronUp className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                        {roomProgress && (
                          <div className="absolute inset-x-0 bottom-0 z-10">
                            <div className="flex items-center justify-end px-4 pb-1.5 text-[11px] font-mono-tabular text-white/85 pointer-events-none">
                              <span>
                                {roomProgress.percent}% · {roomProgress.label}
                              </span>
                            </div>
                            <div className="h-[3px] w-full bg-white/20">
                              <div
                                className="h-full bg-emerald-400 transition-all duration-500"
                                style={{ width: `${roomProgress.percent}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    ))}

                  {/* Client Welcome Briefing Card */}
                  {activeRoom &&
                    currentFolder.id === activeRoom.driveFolderId &&
                    (activeRoom.welcomeMessage ||
                      activeRoom.targetDate ||
                      activeRoom.keyContactName ||
                      activeRoom.keyContactEmail) && (
                      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-2 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <span className="font-semibold text-[var(--foreground)]">
                              Welcome brief
                            </span>
                            {activeRoom.targetDate && (
                              <span className="inline-flex items-center gap-1 text-[var(--muted)] font-mono-tabular">
                                <Calendar className="w-3.5 h-3.5" />
                                Target: {activeRoom.targetDate}
                              </span>
                            )}
                            {(activeRoom.keyContactName || activeRoom.keyContactEmail) && (
                              <span className="inline-flex items-center gap-1 text-[var(--muted)]">
                                <Mail className="w-3.5 h-3.5" />
                                {activeRoom.keyContactName && (
                                  <span>{activeRoom.keyContactName}</span>
                                )}
                                {activeRoom.keyContactEmail && (
                                  <a
                                    href={`mailto:${activeRoom.keyContactEmail}`}
                                    className="text-[var(--accent)] hover:underline"
                                  >
                                    {activeRoom.keyContactName
                                      ? `(${activeRoom.keyContactEmail})`
                                      : activeRoom.keyContactEmail}
                                  </a>
                                )}
                              </span>
                            )}
                          </div>
                          {activeRoom.welcomeMessage && (
                            <p className="text-sm text-[var(--foreground-secondary)] leading-relaxed whitespace-pre-wrap max-w-3xl">
                              {activeRoom.welcomeMessage}
                            </p>
                          )}
                        </div>
                        {isRoomOwner && !presentationMode && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRoom(activeRoom);
                              setRoomModalInitialTab('briefing');
                              setRoomModalOpen(true);
                            }}
                            className="text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Edit brief
                          </button>
                        )}
                      </section>
                    )}

                  {/* Breadcrumbs & Quick Actions Row */}
                  {!presentationMode && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <nav
                        aria-label="Folder breadcrumbs"
                        className="flex flex-wrap items-center gap-1 text-xs text-[var(--muted)]"
                      >
                        <button
                          type="button"
                          onClick={() => setActiveSection('rooms')}
                          className="hover:text-[var(--foreground)] cursor-pointer"
                        >
                          Rooms
                        </button>
                        {breadcrumbs.map((crumb, idx) => (
                          <span key={crumb.id} className="inline-flex items-center gap-1">
                            <ChevronRight className="w-3 h-3" />
                            <button
                              type="button"
                              onClick={() => {
                                setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                                setSearchQuery('');
                                void loadFolder(crumb.id, token);
                              }}
                              className={`truncate max-w-[200px] hover:text-[var(--foreground)] cursor-pointer ${
                                idx === breadcrumbs.length - 1
                                  ? 'font-medium text-[var(--foreground)]'
                                  : ''
                              }`}
                            >
                              {crumb.name}
                            </button>
                          </span>
                        ))}
                      </nav>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!activeRoom && adHocFolder && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRoom(null);
                              setRoomModalOpen(true);
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                          >
                            Save as Deal Room
                          </button>
                        )}
                        {canManageDrive && (
                          <>
                            <button
                              type="button"
                              onClick={() => setQuickCreateOpen(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
                            >
                              <FilePlus2 className="w-3.5 h-3.5" />
                              New Doc / Deck
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewFolderModalOpen(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
                            >
                              <FolderPlus className="w-3.5 h-3.5" />
                              New Folder
                            </button>
                            <button
                              type="button"
                              onClick={() => setUploadModalOpen(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              Upload
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={handleRefresh}
                          className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                          title="Refresh"
                          aria-label="Refresh folder"
                        >
                          <RefreshCw className={`w-4 h-4 ${itemsLoading ? 'animate-spin' : ''}`} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Drive Access Denied Warning Banner */}
                  {accessDenied && (
                    <div
                      role="alert"
                      className="rounded-xl border border-amber-300 dark:border-amber-800 bg-[var(--surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-[var(--foreground)]">
                            Google Drive folder access needed
                          </p>
                          <p className="text-xs text-[var(--muted)] mt-0.5">
                            Your signed-in account ({user.email}) cannot read “
                            {currentFolder.name}” in Google Drive yet. Ask the room owner to
                            share this folder with your email.
                          </p>
                        </div>
                      </div>
                      <a
                        href={`https://drive.google.com/drive/folders/${encodeURIComponent(
                          currentFolder.id
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[var(--border)] hover:bg-[var(--surface-subtle)] whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Request in Drive
                      </a>
                    </div>
                  )}

                  {/* Start Here Pinned Executive Strip */}
                  {activeRoom && featuredFiles.length > 0 && currentFolder.id === activeRoom.driveFolderId && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--muted)]">
                        <div className="flex items-center gap-2">
                          <Star className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-current" />
                          <span>Start here</span>
                        </div>
                        {isRoomOwner && !presentationMode && featuredFiles.length > 1 && (
                          <span className="text-[11px] font-normal text-[var(--muted)]">
                            Drag to reorder
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {featuredFiles.map((file) => {
                          const canReorder = isRoomOwner && !presentationMode && featuredFiles.length > 1;
                          const isDragging = draggedFeaturedId === file.id;
                          const isDragTarget = dragOverFeaturedId === file.id && draggedFeaturedId !== file.id;
                          return (
                            <button
                              key={file.id}
                              type="button"
                              draggable={canReorder}
                              onDragStart={(e) => {
                                if (!canReorder) return;
                                e.dataTransfer.setData('application/x-folioroom-featured', file.id);
                                e.dataTransfer.effectAllowed = 'move';
                                setDraggedFeaturedId(file.id);
                              }}
                              onDragOver={(e) => {
                                if (!canReorder || !draggedFeaturedId || draggedFeaturedId === file.id) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                                setDragOverFeaturedId(file.id);
                              }}
                              onDragLeave={() => {
                                if (dragOverFeaturedId === file.id) setDragOverFeaturedId(null);
                              }}
                              onDrop={(e) => {
                                const sourceId = e.dataTransfer.getData('application/x-folioroom-featured');
                                setDraggedFeaturedId(null);
                                setDragOverFeaturedId(null);
                                if (!canReorder || !sourceId || sourceId === file.id) return;
                                e.preventDefault();
                                e.stopPropagation();
                                void handleReorderFeatured(sourceId, file.id);
                              }}
                              onDragEnd={() => {
                                setDraggedFeaturedId(null);
                                setDragOverFeaturedId(null);
                              }}
                              onClick={() => setPreviewItem(file)}
                              className={`group p-3.5 rounded-xl border bg-[var(--surface)] text-left transition-colors cursor-pointer ${
                                isDragTarget
                                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                  : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                              } ${isDragging ? 'opacity-50' : ''}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-medium text-[var(--foreground)] group-hover:text-[var(--accent)] truncate">
                                  {file.name}
                                </p>
                                {canReorder && (
                                  <GripVertical className="w-3.5 h-3.5 text-[var(--muted)]/60 opacity-0 group-hover:opacity-100 shrink-0 mt-0.5" />
                                )}
                              </div>
                              <p className="text-xs text-[var(--muted)] mt-1">
                                {STATUS_META[resolveEffectiveStatus(file.id, fileMeta)].label}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Room Readiness Summary */}
                  {activeRoom && roomReadiness && currentFolder.id === activeRoom.driveFolderId && (
                    <section
                      aria-label="Room readiness summary"
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 min-w-0">
                        <div className="flex items-center gap-2.5">
                          <span className="font-display text-xl font-medium text-[var(--foreground)] font-mono-tabular">
                            {roomReadiness.readinessPercent}%
                          </span>
                          <div>
                            <p className="text-[11px] font-semibold text-[var(--foreground)] leading-tight">
                              Room readiness
                            </p>
                            <div className="mt-1 w-24 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${roomReadiness.readinessPercent}%` }}
                                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                className={`h-full rounded-full ${
                                  roomReadiness.blockerCount > 0
                                    ? 'bg-amber-500'
                                    : roomReadiness.readinessPercent === 100
                                      ? 'bg-emerald-600 dark:bg-emerald-500'
                                      : 'bg-[var(--accent)]'
                                }`}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                          <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="font-sans text-[var(--foreground-secondary)]">
                              {roomReadiness.approvedCount}/{roomReadiness.totalFiles} approved
                            </span>
                          </span>
                          {roomReadiness.milestonesTotal > 0 && (
                            <span className="font-mono-tabular">
                              {roomReadiness.milestonesDone}/{roomReadiness.milestonesTotal}{' '}
                              <span className="font-sans">milestones</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {roomReadiness.blockerCount === 0 ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            No active blockers
                          </span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--muted)] mr-0.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              Blockers:
                            </span>
                            {(roomReadiness.overdueMilestones > 0 ||
                              roomReadiness.overdueDeliverables > 0) && (
                              <button
                                type="button"
                                onClick={() => setViewMode('timeline')}
                                className="px-2 py-0.5 rounded-md border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400 font-mono-tabular hover:bg-red-500/15 cursor-pointer"
                              >
                                {roomReadiness.overdueMilestones + roomReadiness.overdueDeliverables}{' '}
                                overdue
                              </button>
                            )}
                            {roomReadiness.changesCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setStatusFilter('changes_requested')}
                                className="px-2 py-0.5 rounded-md border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400 font-mono-tabular hover:bg-red-500/15 cursor-pointer"
                              >
                                {roomReadiness.changesCount} changes
                              </button>
                            )}
                            {roomReadiness.openNotes > 0 && (
                              <button
                                type="button"
                                onClick={() => setActiveSection('notes')}
                                className="px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 font-mono-tabular hover:bg-amber-500/15 cursor-pointer"
                              >
                                {roomReadiness.openNotes} open notes
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </section>
                  )}

                  {/* Milestones Checklist */}
                  {activeRoom && currentFolder.id === activeRoom.driveFolderId && (
                    <MilestonePanel
                      milestones={milestones}
                      items={items}
                      allRoomFiles={allRoomFiles}
                      roomFilesLoading={roomFilesLoading}
                      fileMeta={fileMeta}
                      reviewerEmails={activeRoom.reviewerEmails}
                      members={members}
                      approvalMode={activeRoom.approvalMode}
                      signoffsByFileId={effectiveSignoffsByFileId}
                      isOwner={isRoomOwner}
                      presentationMode={presentationMode}
                      onLoadRoomFiles={handleLoadAllRoomFiles}
                      onAddMilestone={handleAddMilestone}
                      onUpdateMilestone={handleUpdateMilestone}
                      onReorderMilestones={handleReorderMilestones}
                      onDeleteMilestone={handleDeleteMilestone}
                      onOpenLinkedFile={(fid) => void handleOpenFileById(fid)}
                      onCopyMilestoneReminder={handleCopyMilestoneReminder}
                    />
                  )}

                  {/* Toolbar: Search Scope, Filters, Views, Theme */}
                  <div className="space-y-3">
                    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 flex-1 max-w-3xl">
                        <div className="relative flex-1 min-w-[200px]">
                          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => {
                              setSearchQuery(e.target.value);
                              if (!e.target.value && isRemoteSearch) {
                                void loadFolder(currentFolder.id, token);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && searchQuery.trim()) {
                                void handleRunRemoteSearch();
                              }
                            }}
                            placeholder={
                              searchScope === 'content'
                                ? 'Search inside Docs, Slides, PDFs…'
                                : 'Filter deliverables, decks, or specs…'
                            }
                            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                          />
                        </div>

                        <select
                          value={searchScope}
                          onChange={(e) => setSearchScope(e.target.value as SearchScope)}
                          aria-label="Search scope"
                          className="px-2.5 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                        >
                          <option value="folder">This folder</option>
                          <option value="room">Entire room</option>
                          <option value="content">Inside content</option>
                        </select>

                        {searchQuery.trim() && searchScope !== 'folder' && (
                          <button
                            type="button"
                            disabled={remoteSearching}
                            onClick={() => void handleRunRemoteSearch()}
                            className="px-3 py-2 text-xs font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            {remoteSearching ? 'Searching…' : 'Search'}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]">
                          {(
                            [
                              { id: 'cards', label: 'Cards', icon: LayoutGrid },
                              { id: 'index', label: 'Index', icon: List },
                              { id: 'phases', label: 'Phases', icon: Layers },
                              { id: 'board', label: 'Board', icon: Columns3 },
                              { id: 'timeline', label: 'Timeline', icon: CalendarDays },
                            ] as const
                          ).map(({ id, label, icon: Icon }) => {
                            const isActive = viewMode === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => setViewMode(id)}
                                className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                                  isActive
                                    ? 'text-[var(--foreground)]'
                                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                                }`}
                              >
                                {isActive && (
                                  <motion.span
                                    layoutId="view-mode-pill"
                                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                                    className="absolute inset-0 rounded-md bg-[var(--surface)] shadow-sm pointer-events-none"
                                  />
                                )}
                                <Icon className="relative z-10 w-3.5 h-3.5" />
                                <span className="relative z-10">{label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {!presentationMode && (
                          <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]">
                            {(
                              [
                                { id: 'editorial', label: 'Editorial', icon: Sun },
                                { id: 'compact', label: 'Compact', icon: Rows3 },
                                { id: 'dark', label: 'Dark', icon: Moon },
                              ] as const
                            ).map(({ id, label, icon: Icon }) => {
                              const isActive = theme === id;
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => setTheme(id)}
                                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                                    isActive
                                      ? 'text-[var(--foreground)]'
                                      : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                                  }`}
                                >
                                  {isActive && (
                                    <motion.span
                                      layoutId="theme-mode-pill"
                                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                                      className="absolute inset-0 rounded-md bg-[var(--surface)] shadow-sm pointer-events-none"
                                    />
                                  )}
                                  <Icon className="relative z-10 w-3.5 h-3.5" />
                                  <span className="relative z-10 hidden sm:inline">{label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {FILTER_TABS.map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setCategoryFilter(tab.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                              categoryFilter === tab.id
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                        {activeRoom && (
                          <button
                            type="button"
                            aria-pressed={favoritesOnly}
                            onClick={() => setFavoritesOnly((v) => !v)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                              favoritesOnly
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)]'
                            }`}
                          >
                            <Bookmark className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
                            Saved
                            {favoriteFileIds.size > 0 && (
                              <span className="font-mono-tabular text-[11px] opacity-80">
                                {favoriteFileIds.size}
                              </span>
                            )}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {viewMode === 'index' && activeRoom && (
                          <select
                            value={indexGroupBy}
                            onChange={(e) => setIndexGroupBy(e.target.value as IndexGroupBy)}
                            aria-label="Group deliverables"
                            className="px-2.5 py-1 text-xs rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] cursor-pointer"
                          >
                            <option value="none">No grouping</option>
                            <option value="status">Group by status</option>
                            <option value="dueDate">Group by due date</option>
                          </select>
                        )}
                        {filteredItems.length > 0 && (
                          <button
                            type="button"
                            onClick={handleExportFilteredCsv}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
                            title="Export filtered deliverables as CSV"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Export CSV
                          </button>
                        )}
                        <p className="text-xs text-[var(--muted)] font-mono-tabular">
                          {isRemoteSearch
                            ? `${searchScope === 'content' ? 'Full-text' : 'Room'} search · `
                            : ''}
                          {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'}
                        </p>
                      </div>
                    </div>

                    {activeRoom && (
                      <div
                        className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--border)]"
                        role="group"
                        aria-label="Filter deliverables by approval status"
                      >
                        <span className="text-[11px] font-medium text-[var(--muted)] mr-1">
                          Status:
                        </span>
                        <button
                          type="button"
                          aria-pressed={statusFilter === 'all'}
                          onClick={() => setStatusFilter('all')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                            statusFilter === 'all'
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                          }`}
                        >
                          All
                        </button>
                        {STATUS_LIST.map((st) => {
                          const active = statusFilter === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setStatusFilter(active ? 'all' : st)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                              }`}
                            >
                              <span className={active ? '' : STATUS_META[st].textClass}>
                                {STATUS_META[st].label}
                              </span>
                              <span className="font-mono-tabular text-[10px] opacity-75">
                                {statusCounts[st]}
                              </span>
                            </button>
                          );
                        })}

                        {/* Saved filter presets per room */}
                        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                          {filterPresets.map((preset) => {
                            const matches =
                              categoryFilter === preset.categoryFilter &&
                              statusFilter === preset.statusFilter &&
                              favoritesOnly === preset.favoritesOnly;
                            return (
                              <span
                                key={preset.id}
                                className={`inline-flex items-center rounded-md border text-[11px] font-medium transition-colors ${
                                  matches
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCategoryFilter(preset.categoryFilter);
                                    setStatusFilter(preset.statusFilter);
                                    setFavoritesOnly(preset.favoritesOnly);
                                  }}
                                  className="px-2 py-1 cursor-pointer hover:text-[var(--foreground)]"
                                >
                                  {preset.name}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFilterPreset(preset.id)}
                                  aria-label={`Delete preset ${preset.name}`}
                                  className="pr-1.5 text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })}
                          {presetFormOpen ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                handleSaveFilterPreset();
                              }}
                              className="inline-flex items-center gap-1"
                            >
                              <input
                                type="text"
                                autoFocus
                                value={presetNameDraft}
                                onChange={(e) => setPresetNameDraft(e.target.value)}
                                placeholder="Preset name…"
                                className="w-28 px-2 py-1 text-[11px] rounded-md border border-[var(--accent)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="px-2 py-1 text-[11px] font-medium rounded-md bg-[var(--accent)] text-white cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPresetFormOpen(false);
                                  setPresetNameDraft('');
                                }}
                                className="p-1 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                                aria-label="Cancel preset"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </form>
                          ) : (
                            (categoryFilter !== 'all' || statusFilter !== 'all' || favoritesOnly) && (
                              <button
                                type="button"
                                onClick={() => setPresetFormOpen(true)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-dashed border-[var(--border-strong)] text-[var(--muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer whitespace-nowrap"
                              >
                                <BookmarkPlus className="w-3 h-3" />
                                Save preset
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Sticky Multi-Select Bulk Action Bar */}
                  <AnimatePresence>
                  {selectedIds.size > 0 && canManageDrive && !presentationMode && (
                    <motion.div
                      initial={{ opacity: 0, y: -10, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.985 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="sticky top-16 z-20 rounded-xl border border-[var(--accent)]/60 surface-glass px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-md"
                    >
                      <div className="flex items-center gap-2 text-xs font-medium text-[var(--foreground)]">
                        <span className="tabular-nums">{selectedIds.size} selected</span>
                        <button
                          type="button"
                          onClick={() => setSelectedIds(new Set())}
                          className="text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                          aria-label="Clear selection"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {activeRoom && (
                          <>
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                void handleBulkPhase(e.target.value as DeliverablePhase);
                                e.target.value = '';
                              }}
                              className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--border)] bg-[var(--background)]"
                            >
                              <option value="">Set phase…</option>
                              {PHASE_LIST.map((p) => (
                                <option key={p} value={p}>
                                  {PHASE_META[p].label}
                                </option>
                              ))}
                            </select>
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                void handleBulkStatus(e.target.value as DeliverableStatus);
                                e.target.value = '';
                              }}
                              className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--border)] bg-[var(--background)]"
                            >
                              <option value="">Set status…</option>
                              {STATUS_LIST.map((s) => (
                                <option key={s} value={s}>
                                  {STATUS_META[s].label}
                                </option>
                              ))}
                            </select>
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="date"
                                value={bulkDueDate}
                                onChange={(e) => setBulkDueDate(e.target.value)}
                                aria-label="Bulk due date"
                                className="px-2 py-1 text-xs rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                              />
                              <button
                                type="button"
                                disabled={!bulkDueDate}
                                onClick={() => void handleBulkDueDate(bulkDueDate)}
                                className="px-2 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                              >
                                Set due
                              </button>
                            </div>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={handleBulkCopyLinks}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          Copy links
                        </button>
                        <button
                          type="button"
                          onClick={handleBulkExportCsv}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Manifest CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => setBulkMoveOpen(true)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                        >
                          <FolderInput className="w-3.5 h-3.5" />
                          Move
                        </button>
                        <button
                          type="button"
                          onClick={handleBulkTrash}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--danger)] hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Trash
                        </button>
                      </div>
                    </motion.div>
                  )}
                  </AnimatePresence>

                  {itemsError && !accessDenied && (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg border border-red-300 dark:border-red-800 bg-[var(--surface)] text-sm text-[var(--danger)]"
                    >
                      <span>{itemsError}</span>
                      <button
                        type="button"
                        onClick={handleRefresh}
                        className="text-xs font-medium underline cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {itemsLoading || remoteSearching ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <div
                          key={n}
                          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
                        >
                          <div className="aspect-[16/10] skeleton-shimmer" />
                          <div className="p-4 space-y-2">
                            <div className="h-4 w-3/4 rounded skeleton-shimmer" />
                            <div className="h-3 w-1/2 rounded skeleton-shimmer" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : filteredItems.length === 0 ? (
                    !accessDenied && (
                      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
                        <FolderOpen className="w-8 h-8 text-[var(--muted)] mx-auto mb-3" />
                        <h2 className="font-display text-xl font-medium text-[var(--foreground)] mb-1.5">
                          {items.length === 0
                            ? 'This folder is empty'
                            : 'No matching deliverables'}
                        </h2>
                        <p className="text-sm text-[var(--muted)] max-w-sm mx-auto mb-6">
                          {items.length === 0
                            ? 'Upload decks, specs, or create a live Google Doc directly inside this folder.'
                            : 'Try clearing your search query or switching filters.'}
                        </p>
                      </div>
                    )
                  ) : viewMode === 'cards' ? (
                    <CardsView
                      items={filteredItems}
                      fileMeta={fileMeta}
                      phaseRules={activeRoom?.phaseRules ?? []}
                      featuredFileIds={activeRoom?.featuredFileIds ?? []}
                      favoriteFileIds={favoriteFileIds}
                      commentCounts={commentCounts}
                      viewCounts={activeRoom ? viewCounts : undefined}
                      folderCounts={folderCounts}
                      focusedItemId={focusedItemId}
                      selectedIds={selectedIds}
                      canManageDrive={canManageDrive}
                      canPinFeatured={Boolean(activeRoom && isRoomOwner)}
                      canEditStatus={Boolean(
                        activeRoom &&
                          (isRoomOwner ||
                            (effectiveRole === 'reviewer' &&
                              activeRoom.approvalMode === 'single_status'))
                      )}
                      presentationMode={presentationMode}
                      compact={compact}
                      onToggleSelect={handleToggleSelect}
                      onToggleFeatured={handleToggleFeatured}
                      onToggleFavorite={activeRoom ? handleToggleFavorite : undefined}
                      onOpenFolder={handleOpenSubfolder}
                      onPreviewFile={setPreviewItem}
                      onInlineStatusChange={handleUpdateStatus}
                      onCopyFileLink={handleCopyFileLink}
                      onRenameItem={setRenameTarget}
                      onMoveItem={setMoveTarget}
                      onTrashItem={handleRequestTrashItem}
                      onDropFileOnFolder={handleDropFileOnFolder}
                      onDropFileOnPhase={handleDropFileOnPhase}
                    />
                  ) : viewMode === 'index' ? (
                    <IndexTableView
                      items={filteredItems}
                      fileMeta={fileMeta}
                      phaseRules={activeRoom?.phaseRules ?? []}
                      featuredFileIds={activeRoom?.featuredFileIds ?? []}
                      favoriteFileIds={favoriteFileIds}
                      commentCounts={commentCounts}
                      viewCounts={activeRoom ? viewCounts : undefined}
                      folderCounts={folderCounts}
                      focusedItemId={focusedItemId}
                      selectedIds={selectedIds}
                      canManageDrive={canManageDrive}
                      canPinFeatured={Boolean(activeRoom && isRoomOwner)}
                      canEditStatus={Boolean(
                        activeRoom &&
                          (isRoomOwner ||
                            (effectiveRole === 'reviewer' &&
                              activeRoom.approvalMode === 'single_status'))
                      )}
                      presentationMode={presentationMode}
                      compact={compact}
                      sortKey={sortKey}
                      sortDir={sortDir}
                      groupBy={indexGroupBy}
                      onSort={handleSort}
                      onToggleSelect={handleToggleSelect}
                      onToggleSelectAll={() => {
                        const allSelected =
                          filteredItems.length > 0 &&
                          filteredItems.every((i) => selectedIds.has(i.id));
                        setSelectedIds(
                          allSelected ? new Set() : new Set(filteredItems.map((i) => i.id))
                        );
                      }}
                      onToggleFeatured={handleToggleFeatured}
                      onToggleFavorite={activeRoom ? handleToggleFavorite : undefined}
                      onOpenFolder={handleOpenSubfolder}
                      onPreviewFile={setPreviewItem}
                      onInlineStatusChange={handleUpdateStatus}
                      onCopyFileLink={handleCopyFileLink}
                      onRenameItem={setRenameTarget}
                      onMoveItem={setMoveTarget}
                      onTrashItem={handleRequestTrashItem}
                      onDropFileOnFolder={handleDropFileOnFolder}
                      onDropFileOnPhase={handleDropFileOnPhase}
                    />
                  ) : viewMode === 'board' ? (
                    <KanbanBoardView
                      items={filteredItems}
                      fileMeta={fileMeta}
                      phaseRules={activeRoom?.phaseRules ?? []}
                      featuredFileIds={activeRoom?.featuredFileIds ?? []}
                      favoriteFileIds={favoriteFileIds}
                      commentCounts={commentCounts}
                      viewCounts={activeRoom ? viewCounts : undefined}
                      folderCounts={folderCounts}
                      focusedItemId={focusedItemId}
                      selectedIds={selectedIds}
                      canManageDrive={canManageDrive}
                      canPinFeatured={Boolean(activeRoom && isRoomOwner)}
                      canEditStatus={Boolean(
                        activeRoom &&
                          (isRoomOwner ||
                            (effectiveRole === 'reviewer' &&
                              activeRoom.approvalMode === 'single_status'))
                      )}
                      presentationMode={presentationMode}
                      compact={compact}
                      onToggleSelect={handleToggleSelect}
                      onToggleFeatured={handleToggleFeatured}
                      onToggleFavorite={activeRoom ? handleToggleFavorite : undefined}
                      onOpenFolder={handleOpenSubfolder}
                      onPreviewFile={setPreviewItem}
                      onInlineStatusChange={handleUpdateStatus}
                      onInlineDueDateChange={handleInlineDueDateChange}
                      onQuickCreateInStatus={
                        canManageDrive
                          ? (st) => {
                              setPendingCreateStatus(st);
                              setQuickCreateOpen(true);
                            }
                          : undefined
                      }
                      onCopyFileLink={handleCopyFileLink}
                      onRenameItem={setRenameTarget}
                      onMoveItem={setMoveTarget}
                      onTrashItem={handleRequestTrashItem}
                      onDropFileOnFolder={handleDropFileOnFolder}
                      onDropFileOnPhase={handleDropFileOnPhase}
                    />
                  ) : viewMode === 'timeline' ? (
                    <TimelineView
                      items={filteredItems}
                      fileMeta={fileMeta}
                      phaseRules={activeRoom?.phaseRules ?? []}
                      milestones={milestones}
                      isOwner={Boolean(activeRoom && isRoomOwner)}
                      presentationMode={presentationMode}
                      onPreviewFile={setPreviewItem}
                      onOpenLinkedFile={(fid) => void handleOpenFileById(fid)}
                      onCompleteMilestone={handleCompleteMilestone}
                      onUpdateDueDate={handleInlineDueDateChange}
                    />
                  ) : (
                    <PhaseSectionsView
                      items={filteredItems}
                      fileMeta={fileMeta}
                      phaseRules={activeRoom?.phaseRules ?? []}
                      featuredFileIds={activeRoom?.featuredFileIds ?? []}
                      favoriteFileIds={favoriteFileIds}
                      commentCounts={commentCounts}
                      viewCounts={activeRoom ? viewCounts : undefined}
                      folderCounts={folderCounts}
                      focusedItemId={focusedItemId}
                      selectedIds={selectedIds}
                      canManageDrive={canManageDrive}
                      canPinFeatured={Boolean(activeRoom && isRoomOwner)}
                      canEditStatus={Boolean(
                        activeRoom &&
                          (isRoomOwner ||
                            (effectiveRole === 'reviewer' &&
                              activeRoom.approvalMode === 'single_status'))
                      )}
                      presentationMode={presentationMode}
                      compact={compact}
                      onToggleSelect={handleToggleSelect}
                      onToggleFeatured={handleToggleFeatured}
                      onToggleFavorite={activeRoom ? handleToggleFavorite : undefined}
                      onOpenFolder={handleOpenSubfolder}
                      onPreviewFile={setPreviewItem}
                      onInlineStatusChange={handleUpdateStatus}
                      onCopyFileLink={handleCopyFileLink}
                      onRenameItem={setRenameTarget}
                      onMoveItem={setMoveTarget}
                      onTrashItem={handleRequestTrashItem}
                      onDropFileOnFolder={handleDropFileOnFolder}
                      onDropFileOnPhase={handleDropFileOnPhase}
                    />
                  )}
                </>
              )}
            </div>
          )}

          {activeSection === 'notes' && (
            <ReviewNotesView
              activeRoom={activeRoom}
              role={effectiveRole}
              currentUserId={user.uid}
              comments={comments}
              onToggleStatus={handleToggleCommentStatus}
              onResolveAllForFile={handleResolveAllFileComments}
              onDeleteComment={handleRequestDeleteComment}
              onReplyToFile={handleReplyToFile}
              onOpenFileById={(fid, name) => void handleOpenFileById(fid, name)}
              onGoToRooms={() => setActiveSection('rooms')}
            />
          )}

          {activeSection === 'activity' && (
            <ActivityView
              activeRoom={activeRoom}
              items={items}
              fileMeta={fileMeta}
              members={members}
              comments={comments}
              auditEvents={auditEvents}
              auditLoading={auditLoading}
              auditError={auditError}
              auditFromCache={auditFromCache}
              auditLimit={auditLimit}
              viewCounts={viewCounts}
              lastVisitByEmail={lastVisitByEmail}
              isOwner={Boolean(activeRoom && isRoomOwner)}
              onOpenDigestModal={
                activeRoom && isRoomOwner ? () => setDigestModalOpen(true) : undefined
              }
              onLoadMore={() => setAuditLimit((prev) => Math.min(prev + 100, 300))}
              onPreviewItem={setPreviewItem}
              onOpenFileById={(fid, name) => void handleOpenFileById(fid, name)}
              onGoToRooms={() => setActiveSection('rooms')}
            />
          )}
        </main>
      </div>

      {/* Overlays & Modals */}
      <PreviewDrawer
        item={previewItem}
        token={token}
        hasSavedRoom={Boolean(activeRoom)}
        role={effectiveRole}
        approvalMode={activeRoom?.approvalMode ?? 'single_status'}
        phaseRules={activeRoom?.phaseRules ?? []}
        featured={Boolean(previewItem && activeRoom?.featuredFileIds.includes(previewItem.id))}
        meta={previewItem ? fileMeta[previewItem.id] ?? null : null}
        signoffs={signoffs}
        reviewerEmails={activeRoom?.reviewerEmails ?? []}
        members={members}
        currentUserId={user.uid}
        comments={comments}
        canPrev={currentPreviewIdx > 0}
        canNext={currentPreviewIdx >= 0 && currentPreviewIdx < previewableList.length - 1}
        presentationMode={presentationMode}
        onPrev={() => {
          if (currentPreviewIdx > 0) setPreviewItem(previewableList[currentPreviewIdx - 1]);
        }}
        onNext={() => {
          if (currentPreviewIdx >= 0 && currentPreviewIdx < previewableList.length - 1) {
            setPreviewItem(previewableList[currentPreviewIdx + 1]);
          }
        }}
        onClose={() => setPreviewItem(null)}
        onCopyFileLink={handleCopyFileLink}
        onDownloadFile={handleDownloadFile}
        onCopyReminder={handleCopyReminderDraft}
        onToggleFeatured={handleToggleFeatured}
        onVersionUploaded={handleVersionUploaded}
        onSaveMeta={handleSaveFileMeta}
        onUpdateStatus={handleUpdateStatus}
        onSaveSignoff={handleSaveSignoff}
        onAddComment={handleAddComment}
        onToggleCommentStatus={handleToggleCommentStatus}
        onResolveAllComments={handleResolveAllFileComments}
        onDeleteComment={handleRequestDeleteComment}
        onRenameItem={setRenameTarget}
        onMoveItem={setMoveTarget}
        onTrashItem={handleRequestTrashItem}
      />

      <CrossRoomActionQueue
        open={actionQueueOpen}
        ownedRooms={ownedRooms}
        sharedRooms={sharedRooms}
        statsMap={statsMap}
        loading={actionQueueLoading}
        theme={theme}
        onClose={() => setActionQueueOpen(false)}
        onRefresh={() => void handleRefreshActionQueue()}
        onOpenActionItem={handleOpenActionItem}
        onOpenRoom={openRoom}
        onCompleteMilestone={handleCompleteMilestoneFromQueue}
        onResolveNote={handleResolveNoteFromQueue}
        onCopyText={(text, msg) => void copyTextToClipboard(text, msg)}
        onToast={pushToast}
      />

      <RoomReportModal
        open={reportModalOpen}
        room={activeRoom}
        items={items}
        allRoomFiles={allRoomFiles}
        roomFilesLoading={roomFilesLoading}
        fileMeta={fileMeta}
        milestones={milestones}
        comments={comments}
        members={members}
        auditEvents={auditEvents}
        viewCounts={viewCounts}
        lastVisitByEmail={lastVisitByEmail}
        onLoadRoomFiles={handleLoadAllRoomFiles}
        onClose={() => setReportModalOpen(false)}
        onToast={pushToast}
      />

      <EmailDigestModal
        open={digestModalOpen}
        room={activeRoom}
        ownerId={user.uid}
        ownerEmail={user.email ?? ''}
        items={allRoomFiles.length > 0 ? allRoomFiles : items}
        fileMeta={fileMeta}
        milestones={milestones}
        comments={comments}
        members={members}
        auditEvents={auditEvents}
        viewCounts={viewCounts}
        lastVisitByEmail={lastVisitByEmail}
        onClose={() => setDigestModalOpen(false)}
        onToast={pushToast}
      />

      <RoomSettingsModal
        open={roomModalOpen}
        token={token}
        editingRoom={editingRoom}
        initialFolder={!editingRoom && !activeRoom ? adHocFolder : null}
        initialTab={roomModalInitialTab}
        templates={templates}
        onDeleteTemplate={(tpl) => void handleDeleteTemplate(tpl)}
        onClose={() => {
          setRoomModalOpen(false);
          setEditingRoom(null);
          setRoomModalInitialTab(undefined);
        }}
        onSave={handleSaveRoomSettings}
        onAuthError={handleDriveAuthError}
      />

      <ShareRoomModal
        open={Boolean(shareModalRoom)}
        room={shareModalRoom}
        token={token}
        currentUserId={user.uid}
        members={members}
        onClose={() => setShareModalRoom(null)}
        onMembersChanged={(nextMembers, lists) => {
          setMembers(nextMembers);
          if (shareModalRoom) updateRoomState(shareModalRoom.id, lists);
        }}
        onRequestConfirm={setConfirmRequest}
        onAuthError={handleDriveAuthError}
        onToast={pushToast}
        lastVisitByEmail={lastVisitByEmail}
        onAuditMemberEvent={(room, event) => {
          recordAudit(room, {
            type: event.type,
            targetName: event.targetName,
            detail: event.detail,
          });
        }}
      />

      <CommandPalette
        open={commandOpen}
        rooms={allRooms}
        items={items}
        hasActiveRoom={Boolean(activeRoom)}
        isOwner={isRoomOwner}
        onClose={() => setCommandOpen(false)}
        onSelectRoom={openRoom}
        onSelectItem={(item) => {
          if (item.category === 'folder') handleOpenSubfolder(item);
          else setPreviewItem(item);
        }}
        onSetViewMode={setViewMode}
        onSetTheme={setTheme}
        onOpenNewRoom={() => {
          setEditingRoom(null);
          setRoomModalOpen(true);
        }}
        onOpenUpload={() => setUploadModalOpen(true)}
        onOpenShare={() => {
          if (activeRoom) setShareModalRoom(activeRoom);
        }}
        onOpenReport={() => {
          if (activeRoom) setReportModalOpen(true);
        }}
        onOpenDigest={() => {
          if (activeRoom && isRoomOwner) setDigestModalOpen(true);
        }}
        onCopyRoomLink={() => {
          if (activeRoom) handleCopyRoomLink(activeRoom);
        }}
        onGoToNotes={() => setActiveSection('notes')}
        onGoToActivity={() => setActiveSection('activity')}
        onEnterPresentation={() => setPresentationMode(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        actionQueueCount={actionQueueCounts.total}
        onOpenActionQueue={() => setActionQueueOpen(true)}
        recentItems={recentFiles}
        onSelectRecentItem={(fileId, name) => void handleOpenFileById(fileId, name)}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <BrowseDriveModal
        open={browseModalOpen}
        token={token}
        onClose={() => setBrowseModalOpen(false)}
        onOpenFolder={openAdHocDriveFolder}
        onAuthError={handleDriveAuthError}
      />

      {currentFolder && (
        <>
          <UploadModal
            open={uploadModalOpen}
            token={token}
            folderId={currentFolder.id}
            folderName={currentFolder.name}
            onClose={() => setUploadModalOpen(false)}
            onUploaded={(count, uploadedItems) => {
              if (activeRoom) {
                for (const uploaded of uploadedItems) {
                  recordAudit(activeRoom, {
                    type: 'file_uploaded',
                    targetId: uploaded.id,
                    targetName: uploaded.name,
                    detail: `Folder: ${currentFolder.name}${
                      uploaded.size ? ` · ${formatFileSize(uploaded.size)}` : ''
                    }`,
                  });
                }
              }
              pushToast(
                'success',
                `Uploaded ${count} ${count === 1 ? 'file' : 'files'} to Google Drive.`
              );
              void loadFolder(currentFolder.id, token);
            }}
            onAuthError={handleDriveAuthError}
          />
          <NewFolderModal
            open={newFolderModalOpen}
            parentName={currentFolder.name}
            onClose={() => setNewFolderModalOpen(false)}
            onCreate={handleCreateFolder}
          />
          <QuickCreateModal
            open={quickCreateOpen}
            folderName={
              pendingCreateStatus
                ? `${currentFolder.name} (${STATUS_META[pendingCreateStatus].label})`
                : currentFolder.name
            }
            onClose={() => {
              setQuickCreateOpen(false);
              setPendingCreateStatus(null);
            }}
            onCreate={handleQuickCreateFile}
          />
          <MoveModal
            item={moveTarget}
            token={token}
            currentFolderId={currentFolder.id}
            onClose={() => setMoveTarget(null)}
            onMove={handleMoveItem}
            onAuthError={handleDriveAuthError}
          />
          <BulkMoveModal
            open={bulkMoveOpen}
            count={selectedIds.size}
            token={token}
            currentFolderId={currentFolder.id}
            onClose={() => setBulkMoveOpen(false)}
            onConfirmMove={handleBulkMove}
            onAuthError={handleDriveAuthError}
          />
        </>
      )}

      <RenameModal
        item={renameTarget}
        onClose={() => setRenameTarget(null)}
        onRename={handleRenameItem}
      />

      <ConfirmModal request={confirmRequest} onClose={() => setConfirmRequest(null)} />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <FolioRoomApp />
      </MotionConfig>
    </ErrorBoundary>
  );
}
