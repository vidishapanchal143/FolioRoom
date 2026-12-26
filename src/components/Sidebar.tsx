import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Inbox,
  LogOut,
  Pin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { DealRoom, FolderTreeNode, TopNavSection } from '../types';

interface SidebarProps {
  user: User;
  ownedRooms: DealRoom[];
  sharedRooms: DealRoom[];
  activeRoom: DealRoom | null;
  adHocFolder: { id: string; name: string } | null;
  currentFolderId: string | null;
  folderTree: FolderTreeNode[];
  expandedFolderIds: Set<string>;
  activeSection: TopNavSection;
  openNotesCount?: number;
  unreadNotesCount?: number;
  unreadCountsByRoom?: Record<string, number>;
  changesRequestedCount?: number;
  actionQueueCount?: number;
  actionQueueOverdueCount?: number;
  mobileOpen: boolean;
  canDragMove: boolean;
  onCloseMobile: () => void;
  onSelectRoom: (room: DealRoom) => void;
  onSelectSection: (section: TopNavSection) => void;
  onOpenNewRoom: () => void;
  onOpenAdHocPicker: () => void;
  onOpenCommandPalette: () => void;
  onOpenActionQueue?: () => void;
  onSelectFolderNode: (folder: { id: string; name: string }) => void;
  onToggleFolderExpand: (folderId: string) => void;
  onDropFileOnFolder: (fileId: string, targetFolder: { id: string; name: string }) => void;
  onSignOut: () => void;
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.trim() || 'U';
  const parts = source.split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export function Sidebar({
  user,
  ownedRooms,
  sharedRooms,
  activeRoom,
  adHocFolder,
  currentFolderId,
  folderTree,
  expandedFolderIds,
  activeSection,
  openNotesCount = 0,
  unreadNotesCount = 0,
  unreadCountsByRoom = {},
  changesRequestedCount = 0,
  actionQueueCount = 0,
  actionQueueOverdueCount = 0,
  mobileOpen,
  canDragMove,
  onCloseMobile,
  onSelectRoom,
  onSelectSection,
  onOpenNewRoom,
  onOpenAdHocPicker,
  onOpenCommandPalette,
  onOpenActionQueue,
  onSelectFolderNode,
  onToggleFolderExpand,
  onDropFileOnFolder,
  onSignOut,
}: SidebarProps) {
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const rootId = activeRoom?.driveFolderId ?? adHocFolder?.id ?? null;
  const rootName = activeRoom?.driveFolderName ?? adHocFolder?.name ?? null;

  const activeOwnedRooms = ownedRooms.filter((r) => !r.archived);
  const activeSharedRooms = sharedRooms.filter((r) => !r.archived);
  const archivedRooms = [...ownedRooms, ...sharedRooms].filter((r) => r.archived);
  const archivedExpanded = showArchived || Boolean(activeRoom?.archived);

  const makeDropProps = (folder: { id: string; name: string }) => {
    if (!canDragMove) return {};
    return {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes('application/x-folioroom-file')) {
          e.preventDefault();
          setDragOverFolderId(folder.id);
        }
      },
      onDragLeave: () => {
        setDragOverFolderId((prev) => (prev === folder.id ? null : prev));
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setDragOverFolderId(null);
        const fileId = e.dataTransfer.getData('application/x-folioroom-file');
        if (fileId && fileId !== folder.id) {
          onDropFileOnFolder(fileId, folder);
        }
      },
    };
  };

  const renderTree = (nodes: FolderTreeNode[], depth = 0) => {
    return nodes.map((node) => {
      const isExpanded = expandedFolderIds.has(node.id);
      const isCurrent = currentFolderId === node.id;
      const isDropTarget = dragOverFolderId === node.id;
      return (
        <div key={node.id}>
          <div
            {...makeDropProps({ id: node.id, name: node.name })}
            className={`group flex items-center gap-1 rounded-md pr-2 transition-colors ${
              isDropTarget
                ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)] text-[var(--accent)]'
                : isCurrent
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                  : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
            }`}
            style={{ paddingLeft: `${Math.min(depth * 14 + 6, 62)}px` }}
          >
            <button
              type="button"
              onClick={() => onToggleFolderExpand(node.id)}
              className="p-1.5 text-[var(--muted)] hover:text-[var(--foreground)] shrink-0"
              aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectFolderNode({ id: node.id, name: node.name });
                onCloseMobile();
              }}
              className="flex-1 min-w-0 flex items-center gap-2 py-1.5 text-left text-xs truncate cursor-pointer"
              title={node.name}
            >
              {isCurrent ? (
                <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--muted)]" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
          </div>
          {isExpanded && node.loading && (
            <div
              className="text-xs text-[var(--muted)] py-1"
              style={{ paddingLeft: `${Math.min((depth + 1) * 14 + 28, 84)}px` }}
            >
              Loading…
            </div>
          )}
          {isExpanded && !node.loading && node.children && node.children.length > 0 && (
            <div>{renderTree(node.children, depth + 1)}</div>
          )}
        </div>
      );
    });
  };

  const renderRoomButton = (room: DealRoom) => {
    const isSelected = activeRoom?.id === room.id;
    const unread = unreadCountsByRoom[room.id] ?? 0;
    return (
      <button
        key={room.id}
        type="button"
        onClick={() => {
          onSelectRoom(room);
          onCloseMobile();
        }}
        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left text-sm transition-colors cursor-pointer ${
          isSelected
            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
            : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="truncate leading-tight">{room.title}</div>
          <div className="truncate text-[11px] text-[var(--muted)] font-normal mt-0.5">
            {room.clientName}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {unread > 0 && (
            <span
              title={`${unread} unread ${unread === 1 ? 'comment' : 'comments'}`}
              className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-amber-500 text-white text-[10px] font-semibold font-mono-tabular leading-none"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
          {room.pinned && <Pin className="w-3 h-3 shrink-0 text-[var(--muted)]" />}
        </div>
      </button>
    );
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[var(--surface)] border-r border-[var(--border)]">
      {/* Mobile nav section links */}
      <div className="md:hidden px-3 pt-4 pb-3 border-b border-[var(--border)]">
        <div className="flex items-center justify-between px-2 mb-2">
          <span className="text-xs font-medium text-[var(--muted)]">Workspace</span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1 text-[var(--muted)] hover:text-[var(--foreground)]"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex flex-col gap-0.5">
          {(
            [
              { id: 'rooms', label: 'Rooms' },
              { id: 'deliverables', label: 'Deliverables' },
              { id: 'notes', label: 'Review Notes' },
              { id: 'activity', label: 'Activity' },
            ] as const
          ).map((item) => {
            const count =
              item.id === 'notes' && unreadNotesCount > 0
                ? unreadNotesCount
                : item.id === 'notes' && openNotesCount > 0
                  ? openNotesCount
                  : item.id === 'deliverables' && changesRequestedCount > 0
                    ? changesRequestedCount
                    : 0;
            const isUnreadBadge = item.id === 'notes' && unreadNotesCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                className={`flex items-center justify-between text-left px-2.5 py-2 rounded-md text-sm font-medium transition-colors ${
                  activeSection === item.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <span>{item.label}</span>
                {count > 0 && (
                  <span
                    className={
                      isUnreadBadge
                        ? 'min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-amber-500 text-white text-[10px] font-semibold font-mono-tabular leading-none'
                        : 'font-mono-tabular text-xs text-amber-700 dark:text-amber-400'
                    }
                  >
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick switcher & cross-room action queue */}
      <div className="px-3 pt-4 space-y-1.5">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--muted)] hover:text-[var(--foreground)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="w-3.5 h-3.5" />
            Quick jump…
          </span>
          <kbd className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded border border-[var(--border)]">
            ⌘K
          </kbd>
        </button>
        {onOpenActionQueue && (
          <button
            type="button"
            onClick={() => {
              onOpenActionQueue();
              onCloseMobile();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--surface-subtle)] text-xs text-[var(--foreground-secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Inbox className="w-3.5 h-3.5 shrink-0 text-[var(--muted)]" />
              <span className="truncate font-medium">Action queue</span>
            </span>
            {actionQueueCount > 0 && (
              <span
                title={
                  actionQueueOverdueCount > 0
                    ? `${actionQueueCount} pending (${actionQueueOverdueCount} overdue)`
                    : `${actionQueueCount} pending across active rooms`
                }
                className={`min-w-[18px] h-[18px] px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-semibold font-mono-tabular leading-none shrink-0 ${
                  actionQueueOverdueCount > 0
                    ? 'bg-red-600 text-white'
                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                }`}
              >
                {actionQueueCount > 99 ? '99+' : actionQueueCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Scrollable rooms + folder tree */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div>
          <div className="flex items-center justify-between px-2 mb-2">
            <span className="text-xs font-semibold text-[var(--muted)]">My rooms</span>
            <button
              type="button"
              onClick={() => {
                onOpenNewRoom();
                onCloseMobile();
              }}
              className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
              title="Create new deal room"
              aria-label="Create new deal room"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {activeOwnedRooms.length === 0 ? (
            <p className="px-2 text-xs text-[var(--muted)]">
              {ownedRooms.length > 0 ? 'No active rooms.' : 'No saved rooms yet.'}
            </p>
          ) : (
            <div className="space-y-0.5">{activeOwnedRooms.map(renderRoomButton)}</div>
          )}

          {activeSharedRooms.length > 0 && (
            <div className="mt-4">
              <span className="block px-2 mb-2 text-xs font-semibold text-[var(--muted)]">
                Shared with me
              </span>
              <div className="space-y-0.5">{activeSharedRooms.map(renderRoomButton)}</div>
            </div>
          )}

          {archivedRooms.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="w-full flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
              >
                {archivedExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <span>Archived ({archivedRooms.length})</span>
              </button>
              {archivedExpanded && (
                <div className="space-y-0.5 mt-1 opacity-75">
                  {archivedRooms.map(renderRoomButton)}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onOpenAdHocPicker();
              onCloseMobile();
            }}
            className="mt-2.5 w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Browse any Drive folder</span>
          </button>
        </div>

        {/* Active Room Folder Tree (with drop targets) */}
        {rootId && rootName && (
          <div className="pt-4 border-t border-[var(--border)]">
            <div className="px-2 mb-2">
              <span className="text-xs font-semibold text-[var(--muted)]">Folder tree</span>
            </div>
            <button
              type="button"
              {...makeDropProps({ id: rootId, name: rootName })}
              onClick={() => {
                onSelectFolderNode({ id: rootId, name: rootName });
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left text-xs transition-colors cursor-pointer mb-0.5 ${
                dragOverFolderId === rootId
                  ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)] text-[var(--accent)] font-medium'
                  : currentFolderId === rootId
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--foreground)] hover:bg-[var(--surface-subtle)] font-medium'
              }`}
              title={rootName}
            >
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{rootName}</span>
            </button>
            <div className="space-y-0.5">
              {folderTree.length > 0 ? (
                renderTree(folderTree, 0)
              ) : (
                <p className="px-2.5 py-1.5 text-[11px] text-[var(--muted)]">
                  No subfolders in this root.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Signed-in user footer */}
      <div className="p-3 border-t border-[var(--border)]">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Account avatar'}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-[var(--border)] shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[var(--surface-subtle)] border border-[var(--border)] flex items-center justify-center text-xs font-semibold text-[var(--foreground)] shrink-0">
              {getInitials(user.displayName, user.email)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-[var(--foreground)] truncate">
              {user.displayName || 'Google Account'}
            </p>
            <p className="text-[11px] text-[var(--muted)] truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] shrink-0 cursor-pointer"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-[calc(100vh-4rem)] sticky top-16">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
}
