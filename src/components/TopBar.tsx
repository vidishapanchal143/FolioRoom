import { motion } from 'framer-motion';
import { Menu, Plus, Upload } from 'lucide-react';
import type { TopNavSection } from '../types';

interface TopBarProps {
  activeSection: TopNavSection;
  hasActiveRoom: boolean;
  openNotesCount?: number;
  unreadNotesCount?: number;
  changesRequestedCount?: number;
  onSelectSection: (section: TopNavSection) => void;
  onPrimaryAction: () => void;
  onToggleMobileSidebar: () => void;
}

const NAV_ITEMS: { id: TopNavSection; label: string }[] = [
  { id: 'rooms', label: 'Rooms' },
  { id: 'deliverables', label: 'Deliverables' },
  { id: 'notes', label: 'Review Notes' },
  { id: 'activity', label: 'Activity' },
];

export function TopBar({
  activeSection,
  hasActiveRoom,
  openNotesCount = 0,
  unreadNotesCount = 0,
  changesRequestedCount = 0,
  onSelectSection,
  onPrimaryAction,
  onToggleMobileSidebar,
}: TopBarProps) {
  const showUpload = hasActiveRoom && activeSection === 'deliverables';

  return (
    <header className="sticky top-0 z-30 h-16 border-b border-[var(--border)] surface-glass">
      <div className="h-full px-4 sm:px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            className="lg:hidden p-2 -ml-2 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
            aria-label="Toggle workspace navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('rooms')}
            className="font-display text-xl font-semibold tracking-tight text-[var(--foreground)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            FolioRoom
          </button>
        </div>

        {/* Zone 2: 4 concise single-line text nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            const isUnreadNotes = item.id === 'notes' && unreadNotesCount > 0;
            const inlineCount =
              item.id === 'notes' && unreadNotesCount > 0
                ? unreadNotesCount
                : item.id === 'notes' && openNotesCount > 0
                  ? openNotesCount
                  : item.id === 'deliverables' && changesRequestedCount > 0
                    ? changesRequestedCount
                    : 0;
            const countTitle = isUnreadNotes
              ? `${unreadNotesCount} unread client ${unreadNotesCount === 1 ? 'comment' : 'comments'}`
              : item.id === 'notes'
                ? `${openNotesCount} open review ${openNotesCount === 1 ? 'note' : 'notes'}`
                : `${changesRequestedCount} ${
                    changesRequestedCount === 1 ? 'deliverable' : 'deliverables'
                  } requesting changes`;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`relative py-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                  isActive
                    ? 'text-[var(--foreground)]'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <span>{item.label}</span>
                {inlineCount > 0 && (
                  <span
                    title={countTitle}
                    className={
                      isUnreadNotes
                        ? 'min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-amber-500 text-white font-mono-tabular text-[10px] font-semibold leading-none'
                        : `font-mono-tabular text-[11px] font-medium ${
                            item.id === 'deliverables'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`
                    }
                  >
                    {inlineCount > 99 ? '99+' : inlineCount}
                  </span>
                )}
                {isActive && (
                  <motion.span
                    layoutId="topbar-active-indicator"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute left-0 right-0 bottom-0 h-[2px] bg-[var(--accent)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="btn-sheen inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            {showUpload ? (
              <>
                <Upload className="w-4 h-4 shrink-0" />
                <span>Upload</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 shrink-0" />
                <span>New Room</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
