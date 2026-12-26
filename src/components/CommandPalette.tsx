import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  CalendarDays,
  Clock,
  Columns3,
  FileText,
  Folder,
  FolderOpen,
  Inbox,
  Keyboard,
  LayoutGrid,
  Layers,
  Link2,
  List,
  Mail,
  Maximize2,
  MessageSquareText,
  Moon,
  Plus,
  Search,
  Share2,
  Sun,
  Upload,
} from 'lucide-react';
import type { DealRoom, DriveItem, ThemeMode, ViewMode } from '../types';

interface PaletteAction {
  id: string;
  group: 'Recent' | 'Rooms' | 'Deliverables' | 'Views & Actions';
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  rooms: DealRoom[];
  items: DriveItem[];
  hasActiveRoom: boolean;
  isOwner: boolean;
  onClose: () => void;
  onSelectRoom: (room: DealRoom) => void;
  onSelectItem: (item: DriveItem) => void;
  onSetViewMode: (mode: ViewMode) => void;
  onSetTheme: (theme: ThemeMode) => void;
  onOpenNewRoom: () => void;
  onOpenUpload: () => void;
  onOpenShare: () => void;
  onOpenReport?: () => void;
  onOpenDigest?: () => void;
  onCopyRoomLink?: () => void;
  onGoToNotes?: () => void;
  onGoToActivity?: () => void;
  onEnterPresentation: () => void;
  onOpenShortcuts?: () => void;
  actionQueueCount?: number;
  onOpenActionQueue?: () => void;
  recentItems?: Array<{ id: string; name: string; category: string }>;
  onSelectRecentItem?: (itemId: string, name: string) => void;
}

export function CommandPalette({
  open,
  rooms,
  items,
  hasActiveRoom,
  isOwner,
  onClose,
  onSelectRoom,
  onSelectItem,
  onSetViewMode,
  onSetTheme,
  onOpenNewRoom,
  onOpenUpload,
  onOpenShare,
  onOpenReport,
  onOpenDigest,
  onCopyRoomLink,
  onGoToNotes,
  onGoToActivity,
  onEnterPresentation,
  onOpenShortcuts,
  actionQueueCount = 0,
  onOpenActionQueue,
  recentItems = [],
  onSelectRecentItem,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [];

    if (onSelectRecentItem && recentItems.length > 0) {
      for (const recent of recentItems) {
        list.push({
          id: `recent-${recent.id}`,
          group: 'Recent',
          label: recent.name,
          hint: 'Recently viewed',
          icon: <Clock className="w-4 h-4 text-[var(--accent)]" />,
          run: () => onSelectRecentItem(recent.id, recent.name),
        });
      }
    }

    for (const room of rooms) {
      list.push({
        id: `room-${room.id}`,
        group: 'Rooms',
        label: room.title,
        hint: room.archived ? `${room.clientName} · Archived` : room.clientName,
        icon: <FolderOpen className="w-4 h-4 text-[var(--accent)]" />,
        run: () => onSelectRoom(room),
      });
    }

    for (const item of items) {
      list.push({
        id: `item-${item.id}`,
        group: 'Deliverables',
        label: item.name,
        hint: item.category === 'folder' ? 'Folder' : item.category,
        icon:
          item.category === 'folder' ? (
            <Folder className="w-4 h-4 text-[var(--accent)]" />
          ) : (
            <FileText className="w-4 h-4 text-[var(--muted)]" />
          ),
        run: () => onSelectItem(item),
      });
    }

    list.push(
      {
        id: 'view-cards',
        group: 'Views & Actions',
        label: 'Switch to Visual Cards',
        icon: <LayoutGrid className="w-4 h-4" />,
        run: () => onSetViewMode('cards'),
      },
      {
        id: 'view-index',
        group: 'Views & Actions',
        label: 'Switch to Structured Index',
        icon: <List className="w-4 h-4" />,
        run: () => onSetViewMode('index'),
      },
      {
        id: 'view-phases',
        group: 'Views & Actions',
        label: 'Switch to Phase Sections',
        icon: <Layers className="w-4 h-4" />,
        run: () => onSetViewMode('phases'),
      },
      {
        id: 'view-board',
        group: 'Views & Actions',
        label: 'Switch to Kanban Board',
        hint: 'Status columns',
        icon: <Columns3 className="w-4 h-4" />,
        run: () => onSetViewMode('board'),
      },
      {
        id: 'view-timeline',
        group: 'Views & Actions',
        label: 'Switch to Timeline & Calendar',
        hint: 'Due dates',
        icon: <CalendarDays className="w-4 h-4" />,
        run: () => onSetViewMode('timeline'),
      },
      {
        id: 'theme-editorial',
        group: 'Views & Actions',
        label: 'Theme: Editorial Light',
        icon: <Sun className="w-4 h-4" />,
        run: () => onSetTheme('editorial'),
      },
      {
        id: 'theme-dark',
        group: 'Views & Actions',
        label: 'Theme: Executive Dark',
        icon: <Moon className="w-4 h-4" />,
        run: () => onSetTheme('dark'),
      },
      {
        id: 'action-new-room',
        group: 'Views & Actions',
        label: 'Create new deal room',
        icon: <Plus className="w-4 h-4" />,
        run: onOpenNewRoom,
      }
    );

    if (onOpenShortcuts) {
      list.push({
        id: 'action-shortcuts',
        group: 'Views & Actions',
        label: 'Keyboard shortcuts',
        hint: '?',
        icon: <Keyboard className="w-4 h-4" />,
        run: onOpenShortcuts,
      });
    }

    if (onOpenActionQueue) {
      list.push({
        id: 'action-cross-room-queue',
        group: 'Views & Actions',
        label: 'Open Cross-Room Action Queue',
        hint: actionQueueCount > 0 ? `${actionQueueCount} pending` : 'All active rooms',
        icon: <Inbox className="w-4 h-4 text-[var(--accent)]" />,
        run: onOpenActionQueue,
      });
    }

    if (hasActiveRoom) {
      if (onGoToNotes) {
        list.push({
          id: 'action-notes',
          group: 'Views & Actions',
          label: 'Open Review Notes',
          icon: <MessageSquareText className="w-4 h-4" />,
          run: onGoToNotes,
        });
      }
      if (onGoToActivity) {
        list.push({
          id: 'action-activity',
          group: 'Views & Actions',
          label: 'Open Activity Log',
          icon: <Activity className="w-4 h-4" />,
          run: onGoToActivity,
        });
      }
      if (onOpenReport) {
        list.push({
          id: 'action-report',
          group: 'Views & Actions',
          label: 'Open Room Status Report',
          hint: 'PDF / CSV / Digest',
          icon: <FileText className="w-4 h-4" />,
          run: onOpenReport,
        });
      }
      if (onCopyRoomLink) {
        list.push({
          id: 'action-copy-link',
          group: 'Views & Actions',
          label: 'Copy Direct Room Link',
          icon: <Link2 className="w-4 h-4" />,
          run: onCopyRoomLink,
        });
      }
      list.push({
        id: 'action-present',
        group: 'Views & Actions',
        label: 'Enter Presentation Mode',
        hint: 'Chrome-free client view',
        icon: <Maximize2 className="w-4 h-4" />,
        run: onEnterPresentation,
      });
      if (isOwner) {
        if (onOpenDigest) {
          list.push({
            id: 'action-email-digest',
            group: 'Views & Actions',
            label: 'Schedule / Preview Email Digest',
            hint: 'Automated summary',
            icon: <Mail className="w-4 h-4 text-[var(--accent)]" />,
            run: onOpenDigest,
          });
        }
        list.push(
          {
            id: 'action-upload',
            group: 'Views & Actions',
            label: 'Upload files to current folder',
            icon: <Upload className="w-4 h-4" />,
            run: onOpenUpload,
          },
          {
            id: 'action-share',
            group: 'Views & Actions',
            label: 'Share room & manage collaborators',
            icon: <Share2 className="w-4 h-4" />,
            run: onOpenShare,
          }
        );
      }
    }

    return list;
  }, [
    rooms,
    items,
    hasActiveRoom,
    isOwner,
    onSelectRoom,
    onSelectItem,
    onSetViewMode,
    onSetTheme,
    onOpenNewRoom,
    onOpenUpload,
    onOpenShare,
    onOpenReport,
    onOpenDigest,
    onCopyRoomLink,
    onGoToNotes,
    onGoToActivity,
    onEnterPresentation,
    onOpenShortcuts,
    actionQueueCount,
    onOpenActionQueue,
    recentItems,
    onSelectRecentItem,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 14);
    return actions
      .filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          (a.hint ?? '').toLowerCase().includes(q) ||
          a.group.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, Math.max(filtered.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].run();
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Quick switcher"
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.8 }}
            className="relative z-10 w-full max-w-lg rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border)]">
              <Search className="w-4 h-4 text-[var(--muted)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Jump to a room, deliverable, view, or action…"
                className="flex-1 bg-transparent text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
              />
              <kbd className="text-[11px] font-mono-tabular px-1.5 py-0.5 rounded border border-[var(--border)] text-[var(--muted)]">
                Esc
              </kbd>
            </div>

            <div className="max-h-80 overflow-y-auto py-2 px-1.5">
              {filtered.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-[var(--muted)]">
                  No matching rooms, deliverables, or commands.
                </p>
              ) : (
                filtered.map((action, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        action.run();
                        onClose();
                      }}
                      className={`relative w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 text-left text-sm cursor-pointer transition-colors ${
                        isActive
                          ? 'text-[var(--foreground)]'
                          : 'text-[var(--foreground-secondary)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="palette-active-row"
                          transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                          className="absolute inset-0 rounded-lg bg-[var(--accent-soft)] pointer-events-none"
                        />
                      )}
                      <div className="relative z-10 flex items-center gap-3 min-w-0">
                        <span className="shrink-0">{action.icon}</span>
                        <span className="truncate font-medium">{action.label}</span>
                      </div>
                      <span className="relative z-10 text-[11px] text-[var(--muted)] whitespace-nowrap shrink-0">
                        {action.hint || action.group}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
