import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarClock,
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  Loader2,
  Mail,
  Monitor,
  Plus,
  Send,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateTime } from '../lib/classify';
import {
  buildDigestSnapshot,
  COMMON_TIMEZONES,
  computeNextRunIso,
  DAY_OF_WEEK_LABELS,
  describeScheduleCadence,
  FREQUENCY_META,
  getBrowserTimezone,
  type DigestDraftConfig,
} from '../lib/digestEmail';
import {
  deleteRoomDigestSchedule,
  getRoomDigestSchedule,
  listRoomSignoffs,
  saveRoomDigestSchedule,
} from '../lib/firebase';
import {
  LIMITS,
  type AuditEvent,
  type DealRoom,
  type DeliverableSignoff,
  type DigestFrequency,
  type DriveItem,
  type EmailDigestSchedule,
  type FileMeta,
  type Milestone,
  type ReviewComment,
  type RoomMember,
} from '../types';

interface EmailDigestModalProps {
  open: boolean;
  room: DealRoom | null;
  ownerId: string;
  ownerEmail: string;
  items: DriveItem[];
  fileMeta: Record<string, FileMeta>;
  milestones: Milestone[];
  comments: ReviewComment[];
  members: RoomMember[];
  auditEvents: AuditEvent[];
  viewCounts: Record<string, number>;
  lastVisitByEmail: Record<string, Date>;
  onClose: () => void;
  onToast: (tone: 'info' | 'success' | 'error', text: string) => void;
}

type ModalTab = 'schedule' | 'preview';
type PreviewMode = 'html' | 'text';
type ViewportMode = 'desktop' | 'mobile';

function makeDefaultConfig(ownerEmail: string): DigestDraftConfig {
  const cleanEmail = ownerEmail.trim().toLowerCase();
  return {
    enabled: true,
    frequency: 'weekly',
    dayOfWeek: 1, // Monday
    dayOfMonth: 1,
    sendTime: '09:00',
    timezone: getBrowserTimezone(),
    recipients: cleanEmail ? [cleanEmail] : [],
    lookbackDays: 7,
    includeEngagement: true,
    includeReviews: true,
    includeSignoffs: true,
    includeMilestones: true,
    customIntro: '',
  };
}

export function EmailDigestModal({
  open,
  room,
  ownerId,
  ownerEmail,
  items,
  fileMeta,
  milestones,
  comments,
  members,
  auditEvents,
  viewCounts,
  lastVisitByEmail,
  onClose,
  onToast,
}: EmailDigestModalProps) {
  const [tab, setTab] = useState<ModalTab>('schedule');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('html');
  const [viewportMode, setViewportMode] = useState<ViewportMode>('desktop');

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loggingSent, setLoggingSent] = useState(false);
  const [savedSchedule, setSavedSchedule] = useState<EmailDigestSchedule | null>(null);
  const [config, setConfig] = useState<DigestDraftConfig>(() => makeDefaultConfig(ownerEmail));
  const [recipientInput, setRecipientInput] = useState('');
  const [signoffsByFileId, setSignoffsByFileId] = useState<Record<string, DeliverableSignoff[]>>({});
  const [copiedKind, setCopiedKind] = useState<'html' | 'text' | null>(null);

  const roomId = room?.id ?? null;

  useEffect(() => {
    if (!open || !room || !ownerId) return;
    let cancelled = false;
    setLoading(true);
    setTab('schedule');
    setCopiedKind(null);
    setRecipientInput('');

    const fileIds = items.filter((i) => i.category !== 'folder').map((i) => i.id);

    Promise.all([
      getRoomDigestSchedule(room.id, ownerId).catch(() => null),
      fileIds.length > 0
        ? listRoomSignoffs(room.id, fileIds).catch(() => ({} as Record<string, DeliverableSignoff[]>))
        : Promise.resolve({} as Record<string, DeliverableSignoff[]>),
    ])
      .then(([existing, signoffs]) => {
        if (cancelled) return;
        setSignoffsByFileId(signoffs);
        if (existing) {
          setSavedSchedule(existing);
          setConfig({
            enabled: existing.enabled,
            frequency: existing.frequency,
            dayOfWeek: existing.dayOfWeek,
            dayOfMonth: existing.dayOfMonth,
            sendTime: existing.sendTime,
            timezone: existing.timezone,
            recipients: existing.recipients,
            lookbackDays: existing.lookbackDays,
            includeEngagement: existing.includeEngagement,
            includeReviews: existing.includeReviews,
            includeSignoffs: existing.includeSignoffs,
            includeMilestones: existing.includeMilestones,
            customIntro: existing.customIntro,
          });
        } else {
          setSavedSchedule(null);
          setConfig(makeDefaultConfig(ownerEmail));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, roomId, ownerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const roomUrl = useMemo(() => {
    if (!room) return '';
    try {
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('room', room.id);
      return url.toString();
    } catch {
      return '';
    }
  }, [room?.id]);

  const snapshot = useMemo(() => {
    if (!room) return null;
    return buildDigestSnapshot(
      {
        room,
        roomUrl,
        items,
        fileMeta,
        milestones,
        comments,
        members,
        auditEvents,
        signoffsByFileId,
        viewCounts,
        lastVisitByEmail,
      },
      config
    );
  }, [
    room,
    roomUrl,
    items,
    fileMeta,
    milestones,
    comments,
    members,
    auditEvents,
    signoffsByFileId,
    viewCounts,
    lastVisitByEmail,
    config,
  ]);

  const computedNextRunIso = useMemo(
    () =>
      computeNextRunIso(
        config.frequency,
        config.dayOfWeek,
        config.dayOfMonth,
        config.sendTime
      ),
    [config.frequency, config.dayOfWeek, config.dayOfMonth, config.sendTime]
  );

  const timezoneOptions = useMemo(() => {
    const set = new Set(COMMON_TIMEZONES);
    if (config.timezone) set.add(config.timezone);
    return Array.from(set);
  }, [config.timezone]);

  const updateConfig = <K extends keyof DigestDraftConfig>(
    key: K,
    value: DigestDraftConfig[K]
  ) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const addRecipient = () => {
    const cleaned = recipientInput.trim().toLowerCase();
    if (!cleaned) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      onToast('error', 'Enter a valid email address.');
      return;
    }
    if (config.recipients.includes(cleaned)) {
      setRecipientInput('');
      return;
    }
    if (config.recipients.length >= LIMITS.MAX_DIGEST_RECIPIENTS) {
      onToast('error', `Maximum ${LIMITS.MAX_DIGEST_RECIPIENTS} digest recipients allowed.`);
      return;
    }
    updateConfig('recipients', [...config.recipients, cleaned]);
    setRecipientInput('');
  };

  const removeRecipient = (email: string) => {
    updateConfig(
      'recipients',
      config.recipients.filter((r) => r !== email)
    );
  };

  const handleSave = async () => {
    if (!room || !ownerId) return;
    if (config.enabled && config.recipients.length === 0) {
      onToast('error', 'Add at least one recipient email before enabling the digest.');
      return;
    }
    setSaving(true);
    try {
      const nextRunIso = computeNextRunIso(
        config.frequency,
        config.dayOfWeek,
        config.dayOfMonth,
        config.sendTime
      );
      const saved = await saveRoomDigestSchedule(
        room.id,
        ownerId,
        {
          ...config,
          nextRunIso,
          lastSentIso: savedSchedule?.lastSentIso ?? '',
        },
        savedSchedule
      );
      setSavedSchedule(saved);
      onToast(
        'success',
        saved.enabled
          ? `Digest schedule saved · ${describeScheduleCadence(config)}`
          : 'Digest schedule saved (paused).'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save digest schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!room || !savedSchedule) return;
    setDeleting(true);
    try {
      await deleteRoomDigestSchedule(room.id, savedSchedule.id);
      setSavedSchedule(null);
      setConfig(makeDefaultConfig(ownerEmail));
      onToast('success', 'Removed digest schedule for this room.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not remove digest schedule.');
    } finally {
      setDeleting(false);
    }
  };

  const handleMarkSnapshotSent = async () => {
    if (!room || !ownerId) return;
    setLoggingSent(true);
    try {
      const nowIso = new Date().toISOString();
      const nextRunIso = computeNextRunIso(
        config.frequency,
        config.dayOfWeek,
        config.dayOfMonth,
        config.sendTime
      );
      const saved = await saveRoomDigestSchedule(
        room.id,
        ownerId,
        {
          ...config,
          nextRunIso,
          lastSentIso: nowIso,
        },
        savedSchedule
      );
      setSavedSchedule(saved);
      onToast('success', 'Recorded digest snapshot timestamp and updated next run.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not record digest timestamp.');
    } finally {
      setLoggingSent(false);
    }
  };

  const handleCopy = async (kind: 'html' | 'text') => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(kind === 'html' ? snapshot.html : snapshot.plainText);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind((prev) => (prev === kind ? null : prev)), 2000);
      onToast('success', kind === 'html' ? 'Copied HTML email markup.' : 'Copied plain-text digest.');
    } catch {
      onToast('error', 'Could not copy to clipboard.');
    }
  };

  const handleDownloadHtml = () => {
    if (!snapshot || !room) return;
    const blob = new Blob([snapshot.html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = room.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${slug || 'deal-room'}-digest.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast('success', 'Downloaded HTML email digest.');
  };

  const mailtoHref = useMemo(() => {
    if (!snapshot) return '#';
    const to = config.recipients.join(',');
    const body = snapshot.plainText.slice(0, 1800);
    return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(snapshot.subject)}&body=${encodeURIComponent(body)}`;
  }, [snapshot, config.recipients]);

  if (!open || !room) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          aria-hidden="true"
        />

        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Automated Email Digest"
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 10 }}
          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
          className="relative z-10 w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-medium text-[var(--foreground)] truncate">
                  Automated email digest
                </h2>
                <p className="text-xs text-[var(--muted)] truncate">
                  {room.clientName} · {room.title}
                  {savedSchedule && (
                    <span
                      className={`ml-2 font-medium ${
                        savedSchedule.enabled
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      · {savedSchedule.enabled ? 'Scheduled' : 'Paused'}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]"
                role="tablist"
                aria-label="Digest views"
              >
                {(
                  [
                    { id: 'schedule', label: 'Schedule', icon: CalendarClock },
                    { id: 'preview', label: 'Preview email', icon: Mail },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(id)}
                      className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        active
                          ? 'text-[var(--foreground)]'
                          : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="digest-modal-tab-pill"
                          transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                          className="absolute inset-0 rounded-md bg-[var(--surface)] shadow-sm pointer-events-none"
                        />
                      )}
                      <Icon className="relative z-10 w-3.5 h-3.5" />
                      <span className="relative z-10">{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close email digest modal"
                className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6">
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-[var(--muted)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
                Loading saved schedule and live sign-off data…
              </div>
            ) : tab === 'schedule' ? (
              <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-6">
                {/* Left: Schedule Form */}
                <div className="space-y-5">
                  {/* Enable / Pause toggle */}
                  <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/50">
                    <div>
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        Digest schedule status
                      </p>
                      <p className="text-xs text-[var(--muted)] mt-0.5">
                        {config.enabled
                          ? describeScheduleCadence(config)
                          : 'Paused — save to keep preferences without scheduling.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={config.enabled}
                      onClick={() => updateConfig('enabled', !config.enabled)}
                      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                        config.enabled ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 translate-y-0 ${
                          config.enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Cadence */}
                  <div className="space-y-2.5">
                    <label className="text-xs font-semibold text-[var(--foreground)] block">
                      Frequency
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(['daily', 'weekly', 'biweekly', 'monthly'] as DigestFrequency[]).map(
                        (freq) => {
                          const active = config.frequency === freq;
                          return (
                            <button
                              key={freq}
                              type="button"
                              onClick={() => {
                                updateConfig('frequency', freq);
                                updateConfig('lookbackDays', FREQUENCY_META[freq].defaultLookback);
                              }}
                              className={`px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]'
                              }`}
                            >
                              {FREQUENCY_META[freq].label}
                            </button>
                          );
                        }
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--muted)]">
                      {FREQUENCY_META[config.frequency].description}
                    </p>
                  </div>

                  {/* Day, Time, Timezone */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(config.frequency === 'weekly' || config.frequency === 'biweekly') && (
                      <div className="space-y-1">
                        <label
                          htmlFor="digest-dow"
                          className="text-xs font-medium text-[var(--foreground-secondary)]"
                        >
                          Day of week
                        </label>
                        <select
                          id="digest-dow"
                          value={config.dayOfWeek}
                          onChange={(e) => updateConfig('dayOfWeek', Number(e.target.value))}
                          className="w-full px-2.5 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                        >
                          {DAY_OF_WEEK_LABELS.map((label, idx) => (
                            <option key={label} value={idx}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {config.frequency === 'monthly' && (
                      <div className="space-y-1">
                        <label
                          htmlFor="digest-dom"
                          className="text-xs font-medium text-[var(--foreground-secondary)]"
                        >
                          Day of month
                        </label>
                        <select
                          id="digest-dom"
                          value={config.dayOfMonth}
                          onChange={(e) => updateConfig('dayOfMonth', Number(e.target.value))}
                          className="w-full px-2.5 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                        >
                          {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                            <option key={day} value={day}>
                              Day {day}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label
                        htmlFor="digest-time"
                        className="text-xs font-medium text-[var(--foreground-secondary)]"
                      >
                        Send time
                      </label>
                      <input
                        id="digest-time"
                        type="time"
                        value={config.sendTime}
                        onChange={(e) => updateConfig('sendTime', e.target.value)}
                        className="w-full px-2.5 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] font-mono-tabular"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="digest-tz"
                        className="text-xs font-medium text-[var(--foreground-secondary)]"
                      >
                        Timezone
                      </label>
                      <select
                        id="digest-tz"
                        value={config.timezone}
                        onChange={(e) => updateConfig('timezone', e.target.value)}
                        className="w-full px-2.5 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                      >
                        {timezoneOptions.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Recipients */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-[var(--foreground)] block">
                      Recipients ({config.recipients.length}/{LIMITS.MAX_DIGEST_RECIPIENTS})
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="email"
                        value={recipientInput}
                        onChange={(e) => setRecipientInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addRecipient();
                          }
                        }}
                        placeholder="Add owner or stakeholder email…"
                        className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      />
                      <button
                        type="button"
                        onClick={addRecipient}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </div>
                    {config.recipients.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {config.recipients.map((email) => (
                          <span
                            key={email}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] text-xs text-[var(--foreground-secondary)]"
                          >
                            <span className="truncate max-w-[220px]">{email}</span>
                            <button
                              type="button"
                              onClick={() => removeRecipient(email)}
                              aria-label={`Remove ${email}`}
                              className="text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Included Sections */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[var(--foreground)]">
                        Digest content sections
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
                        <span>Window:</span>
                        <select
                          value={config.lookbackDays}
                          onChange={(e) => updateConfig('lookbackDays', Number(e.target.value))}
                          className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                        >
                          <option value={1}>Last 24 hours</option>
                          <option value={7}>Last 7 days</option>
                          <option value={14}>Last 14 days</option>
                          <option value={30}>Last 30 days</option>
                        </select>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(
                        [
                          {
                            key: 'includeEngagement',
                            label: 'Client engagement',
                            hint: 'Visits, views, top files & last seen',
                          },
                          {
                            key: 'includeSignoffs',
                            label: 'Reviewer sign-offs',
                            hint: 'Approvals, changes & recommendations',
                          },
                          {
                            key: 'includeReviews',
                            label: 'Open review notes',
                            hint: 'Unresolved stakeholder comments',
                          },
                          {
                            key: 'includeMilestones',
                            label: 'Milestones & deadlines',
                            hint: 'Upcoming and overdue checkpoints',
                          },
                        ] as const
                      ).map((opt) => (
                        <label
                          key={opt.key}
                          className="flex items-start gap-2.5 p-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]/60 transition-colors cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={config[opt.key]}
                            onChange={(e) => updateConfig(opt.key, e.target.checked)}
                            className="mt-0.5 accent-[var(--accent)]"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[var(--foreground)]">
                              {opt.label}
                            </p>
                            <p className="text-[11px] text-[var(--muted)]">{opt.hint}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Custom Intro */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="digest-intro" className="font-semibold text-[var(--foreground)]">
                        Optional executive note
                      </label>
                      <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                        {config.customIntro.length}/{LIMITS.DIGEST_INTRO_MAX}
                      </span>
                    </div>
                    <textarea
                      id="digest-intro"
                      rows={3}
                      maxLength={LIMITS.DIGEST_INTRO_MAX}
                      value={config.customIntro}
                      onChange={(e) => updateConfig('customIntro', e.target.value)}
                      placeholder="Add a brief framing message included at the top of each digest email…"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                  </div>
                </div>

                {/* Right: Live Summary Card */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/40 p-5 space-y-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Next scheduled snapshot
                      </p>
                      <p className="font-display text-lg font-medium text-[var(--foreground)] mt-1">
                        {config.enabled ? formatDateTime(computedNextRunIso) : 'Paused'}
                      </p>
                      <p className="text-xs text-[var(--muted)] mt-0.5">
                        {config.enabled
                          ? describeScheduleCadence(config)
                          : 'Enable the schedule above to activate cadence tracking.'}
                      </p>
                    </div>

                    {savedSchedule?.lastSentIso && (
                      <div className="pt-3 border-t border-[var(--border)] text-xs text-[var(--muted)]">
                        Last snapshot logged:{' '}
                        <span className="font-medium text-[var(--foreground)]">
                          {formatDateTime(savedSchedule.lastSentIso)}
                        </span>
                      </div>
                    )}

                    {snapshot && (
                      <div className="pt-3 border-t border-[var(--border)] grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-[11px] text-[var(--muted)]">Approved</p>
                          <p className="font-mono-tabular text-base font-semibold text-emerald-700 dark:text-emerald-400">
                            {snapshot.approvedFiles}/{snapshot.totalDeliverables}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[var(--muted)]">Views ({snapshot.periodLabel})</p>
                          <p className="font-mono-tabular text-base font-semibold text-[var(--accent)]">
                            {snapshot.totalViews}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[var(--muted)]">Sign-offs recorded</p>
                          <p className="font-mono-tabular text-base font-semibold text-[var(--foreground)]">
                            {snapshot.signoffHighlights.length}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[var(--muted)]">Open review notes</p>
                          <p className="font-mono-tabular text-base font-semibold text-amber-700 dark:text-amber-400">
                            {snapshot.openNotes.length}
                          </p>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setTab('preview')}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5 text-[var(--accent)]" />
                      Preview formatted email
                    </button>
                  </div>

                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-[11.5px] leading-relaxed text-[var(--muted)] space-y-1.5">
                    <p className="font-semibold text-[var(--foreground-secondary)]">
                      Delivery note
                    </p>
                    <p>
                      Digest schedules are saved securely to your deal room in Firestore (owner-only).
                      Automatic background sending requires connecting a mail transport provider; in
                      the meantime, use <strong>Preview email</strong> to copy HTML, download the
                      digest, or launch a pre-filled draft in your email app.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              /* Preview Tab */
              snapshot && (
                <div className="space-y-4">
                  {/* Preview toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]">
                        <button
                          type="button"
                          onClick={() => setPreviewMode('html')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                            previewMode === 'html'
                              ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                              : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          HTML Email
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode('text')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                            previewMode === 'text'
                              ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                              : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Plain text
                        </button>
                      </div>

                      {previewMode === 'html' && (
                        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]">
                          <button
                            type="button"
                            onClick={() => setViewportMode('desktop')}
                            aria-label="Desktop email preview"
                            className={`p-1.5 rounded-md cursor-pointer ${
                              viewportMode === 'desktop'
                                ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                                : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                            }`}
                          >
                            <Monitor className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewportMode('mobile')}
                            aria-label="Mobile email preview"
                            className={`p-1.5 rounded-md cursor-pointer ${
                              viewportMode === 'mobile'
                                ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                                : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                            }`}
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopy(previewMode)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        {copiedKind === previewMode ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKind === previewMode
                          ? 'Copied'
                          : previewMode === 'html'
                            ? 'Copy HTML'
                            : 'Copy text'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadHtml}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download .html
                      </button>
                      <a
                        href={mailtoHref}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Open in mail app
                      </a>
                    </div>
                  </div>

                  {/* Email Envelope Header */}
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/50 px-4 py-3 space-y-1 text-xs">
                    <div className="flex gap-2">
                      <span className="text-[var(--muted)] w-14 shrink-0">To:</span>
                      <span className="text-[var(--foreground)] truncate">
                        {config.recipients.length > 0
                          ? config.recipients.join(', ')
                          : 'No recipients selected yet'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-[var(--muted)] w-14 shrink-0">Subject:</span>
                      <span className="font-medium text-[var(--foreground)] truncate">
                        {snapshot.subject}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-[var(--muted)] w-14 shrink-0">Preview:</span>
                      <span className="text-[var(--muted)] truncate">{snapshot.preheader}</span>
                    </div>
                  </div>

                  {/* Email Body Preview */}
                  {previewMode === 'html' ? (
                    <div className="flex justify-center rounded-xl border border-[var(--border)] bg-[#e9e7e0] dark:bg-[#11161d] p-4 overflow-hidden">
                      <iframe
                        title="Email digest HTML preview"
                        srcDoc={snapshot.html}
                        sandbox=""
                        className={`bg-white rounded-lg shadow-sm border border-black/10 transition-[width] duration-200 ${
                          viewportMode === 'mobile' ? 'w-[375px]' : 'w-full max-w-[660px]'
                        } h-[560px]`}
                      />
                    </div>
                  ) : (
                    <pre className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-5 text-xs leading-relaxed font-mono text-[var(--foreground-secondary)] whitespace-pre-wrap overflow-x-auto max-h-[560px]">
                      {snapshot.plainText}
                    </pre>
                  )}
                </div>
              )
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 border-t border-[var(--border)] bg-[var(--surface-subtle)]/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              {savedSchedule && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] text-[var(--danger)] hover:bg-red-500/10 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleting ? 'Removing…' : 'Delete schedule'}
                </button>
              )}
              <button
                type="button"
                disabled={loggingSent || loading}
                onClick={() => void handleMarkSnapshotSent()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {loggingSent ? 'Logging…' : 'Log snapshot sent'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={saving || loading}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {saving ? 'Saving…' : 'Save schedule'}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
