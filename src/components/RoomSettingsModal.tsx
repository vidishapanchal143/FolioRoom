import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Upload, X } from 'lucide-react';
import {
  ACCENT_TONE_META,
  APPROVAL_MODE_META,
  isSafeHttpsUrl,
  PHASE_LIST,
  PHASE_META,
} from '../lib/classify';
import {
  getDriveImagePreviewUrl,
  listImagesInRoom,
  uploadDriveFile,
} from '../lib/drive';
import {
  LIMITS,
  type AccentTone,
  type ApprovalMode,
  type DealRoom,
  type DeliverablePhase,
  type DriveItem,
  type PhaseRule,
  type RoomTemplate,
} from '../types';
import { DriveFolderPickerWidget } from './Modals';

interface RoomSettingsModalProps {
  open: boolean;
  token: string;
  editingRoom: DealRoom | null;
  initialFolder?: { id: string; name: string } | null;
  initialTab?: SettingsTab;
  templates?: RoomTemplate[];
  onDeleteTemplate?: (template: RoomTemplate) => void;
  onClose: () => void;
  onSave: (input: {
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
  }) => Promise<void>;
  onAuthError: (err: unknown) => void;
}

type SettingsTab = 'general' | 'briefing' | 'branding' | 'workflow';

export function RoomSettingsModal({
  open,
  token,
  editingRoom,
  initialFolder,
  initialTab,
  templates = [],
  onDeleteTemplate,
  onClose,
  onSave,
  onAuthError,
}: RoomSettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [title, setTitle] = useState('');
  const [clientName, setClientName] = useState('');
  const [description, setDescription] = useState('');
  const [accentTone, setAccentTone] = useState<AccentTone>('cobalt');
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>('single_status');
  const [logoUrl, setLogoUrl] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [phaseRules, setPhaseRules] = useState<PhaseRule[]>([]);
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [keyContactName, setKeyContactName] = useState('');
  const [keyContactEmail, setKeyContactEmail] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [newRuleKeyword, setNewRuleKeyword] = useState('');
  const [newRulePhase, setNewRulePhase] = useState<DeliverablePhase>('decks');
  const [selectedFolder, setSelectedFolder] = useState<{ id: string; name: string } | null>(
    null
  );

  const [driveImages, setDriveImages] = useState<DriveItem[]>([]);
  const [uploadingTarget, setUploadingTarget] = useState<'logo' | 'cover' | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab ?? 'general');
    setFormError(null);
    setSelectedTemplateId('');
    if (editingRoom) {
      setTitle(editingRoom.title);
      setClientName(editingRoom.clientName);
      setDescription(editingRoom.description);
      setAccentTone(editingRoom.accentTone);
      setApprovalMode(editingRoom.approvalMode);
      setLogoUrl(editingRoom.logoUrl);
      setCoverImageUrl(editingRoom.coverImageUrl);
      setPhaseRules(editingRoom.phaseRules ?? []);
      setWelcomeMessage(editingRoom.welcomeMessage ?? '');
      setTargetDate(editingRoom.targetDate ?? '');
      setKeyContactName(editingRoom.keyContactName ?? '');
      setKeyContactEmail(editingRoom.keyContactEmail ?? '');
      setSelectedFolder({
        id: editingRoom.driveFolderId,
        name: editingRoom.driveFolderName,
      });
    } else {
      setTitle(initialFolder?.name ?? '');
      setClientName('');
      setDescription('');
      setAccentTone('cobalt');
      setApprovalMode('single_status');
      setLogoUrl('');
      setCoverImageUrl('');
      setPhaseRules([]);
      setWelcomeMessage('');
      setTargetDate('');
      setKeyContactName('');
      setKeyContactEmail('');
      setSelectedFolder(initialFolder ?? null);
    }
  }, [open, editingRoom, initialFolder, initialTab]);

  useEffect(() => {
    if (!open || tab !== 'branding' || !selectedFolder) return;
    let active = true;
    listImagesInRoom(token, selectedFolder.id)
      .then((imgs) => {
        if (active) setDriveImages(imgs);
      })
      .catch(() => {
        if (active) setDriveImages([]);
      });
    return () => {
      active = false;
    };
  }, [open, tab, selectedFolder, token]);

  if (!open) return null;

  const handleUploadBrandAsset = async (
    file: File | undefined,
    target: 'logo' | 'cover'
  ) => {
    if (!file || !selectedFolder) return;
    setUploadingTarget(target);
    setFormError(null);
    try {
      const uploaded = await uploadDriveFile(token, file, selectedFolder.id);
      const url = getDriveImagePreviewUrl(uploaded.id);
      if (target === 'logo') setLogoUrl(url);
      else setCoverImageUrl(url);
      setDriveImages((prev) => [uploaded, ...prev]);
    } catch (err) {
      onAuthError(err);
      setFormError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingTarget(null);
    }
  };

  const addPhaseRule = () => {
    const kw = newRuleKeyword.trim();
    if (!kw || phaseRules.length >= LIMITS.MAX_PHASE_RULES) return;
    setPhaseRules((prev) => [...prev, { keyword: kw.slice(0, 48), phase: newRulePhase }]);
    setNewRuleKeyword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFolder) {
      setTab('general');
      setFormError('Please select a Google Drive root folder.');
      return;
    }
    const cleanClient = clientName.trim();
    if (!cleanClient) {
      setTab('general');
      setFormError('Please enter a client name.');
      return;
    }
    if (!isSafeHttpsUrl(logoUrl) || !isSafeHttpsUrl(coverImageUrl)) {
      setTab('branding');
      setFormError('Logo and cover image URLs must start with https://');
      return;
    }

    const chosenTemplate = !editingRoom
      ? templates.find((t) => t.id === selectedTemplateId)
      : undefined;

    setSaving(true);
    setFormError(null);
    try {
      await onSave({
        title: (title.trim() || selectedFolder.name).slice(0, LIMITS.ROOM_TITLE_MAX),
        clientName: cleanClient.slice(0, LIMITS.CLIENT_NAME_MAX),
        description: description.trim().slice(0, LIMITS.ROOM_DESCRIPTION_MAX),
        driveFolderId: selectedFolder.id,
        driveFolderName: selectedFolder.name.slice(0, LIMITS.DRIVE_FOLDER_NAME_MAX),
        accentTone,
        approvalMode,
        logoUrl: logoUrl.trim().slice(0, LIMITS.URL_MAX),
        coverImageUrl: coverImageUrl.trim().slice(0, LIMITS.URL_MAX),
        phaseRules,
        welcomeMessage: welcomeMessage.trim().slice(0, LIMITS.WELCOME_MESSAGE_MAX),
        targetDate: targetDate.trim().slice(0, LIMITS.DUE_DATE_MAX),
        keyContactName: keyContactName.trim().slice(0, LIMITS.KEY_CONTACT_NAME_MAX),
        keyContactEmail: keyContactEmail
          .trim()
          .toLowerCase()
          .slice(0, LIMITS.KEY_CONTACT_EMAIL_MAX),
        seedMilestoneTitles: chosenTemplate?.milestoneTitles,
      });
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save room settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full max-w-2xl rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden animate-fade-up max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
              {editingRoom ? 'Room settings' : 'New deal room'}
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Configure Drive folder link, branding, approval policy, and auto-phase rules.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings tabs */}
        <div className="px-6 pt-3 border-b border-[var(--border)] flex items-center gap-5 text-sm overflow-x-auto">
          {(
            [
              { id: 'general', label: 'General & Folder' },
              { id: 'briefing', label: 'Welcome Brief' },
              { id: 'branding', label: 'Branding' },
              { id: 'workflow', label: 'Approvals & Rules' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'border-[var(--accent)] text-[var(--foreground)]'
                  : 'border-transparent text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            {tab === 'general' && (
              <>
                {!editingRoom && templates.length > 0 && (
                  <div className="p-3.5 rounded-lg border border-[var(--border)] bg-[var(--background)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="room-template-select"
                        className="text-xs font-medium text-[var(--foreground)]"
                      >
                        Start from saved template
                      </label>
                      {selectedTemplateId && onDeleteTemplate && (
                        <button
                          type="button"
                          onClick={() => {
                            const tpl = templates.find((t) => t.id === selectedTemplateId);
                            if (tpl) {
                              onDeleteTemplate(tpl);
                              setSelectedTemplateId('');
                            }
                          }}
                          className="text-[11px] text-[var(--danger)] hover:underline cursor-pointer"
                        >
                          Delete template
                        </button>
                      )}
                    </div>
                    <select
                      id="room-template-select"
                      value={selectedTemplateId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedTemplateId(id);
                        const tpl = templates.find((t) => t.id === id);
                        if (tpl) {
                          setAccentTone(tpl.accentTone);
                          setApprovalMode(tpl.approvalMode);
                          setPhaseRules(tpl.phaseRules);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                    >
                      <option value="">Blank deal room</option>
                      {templates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name} ({tpl.milestoneTitles.length} milestones,{' '}
                          {tpl.phaseRules.length} rules)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                      Room title
                    </label>
                    <input
                      type="text"
                      maxLength={LIMITS.ROOM_TITLE_MAX}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={selectedFolder?.name || 'Q1 Brand Relaunch'}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                      Client name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.CLIENT_NAME_MAX}
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Acme Corp"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                    Short overview
                  </label>
                  <textarea
                    rows={2}
                    maxLength={LIMITS.ROOM_DESCRIPTION_MAX}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Executive overview shown in the deal room cover…"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-medium text-[var(--muted)]">
                      Google Drive root folder *
                    </span>
                    {selectedFolder && (
                      <span className="text-xs font-medium text-[var(--accent)] truncate max-w-[260px]">
                        Selected: {selectedFolder.name}
                      </span>
                    )}
                  </div>
                  <DriveFolderPickerWidget
                    token={token}
                    selectedFolder={selectedFolder}
                    onSelectFolder={(folder) => {
                      setSelectedFolder(folder);
                      if (!title.trim()) setTitle(folder.name);
                    }}
                    onAuthError={onAuthError}
                  />
                </div>
              </>
            )}

            {tab === 'briefing' && (
              <div className="space-y-4">
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  Add an optional welcome note, target deadline, and primary contact shown at the
                  top of the client deal room.
                </p>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[var(--muted)]">
                      Client welcome message
                    </label>
                    <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                      {welcomeMessage.length}/{LIMITS.WELCOME_MESSAGE_MAX}
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    maxLength={LIMITS.WELCOME_MESSAGE_MAX}
                    value={welcomeMessage}
                    onChange={(e) => setWelcomeMessage(e.target.value)}
                    placeholder="Welcome to the Q1 launch room. Start with the pinned executive deck below and leave feedback by Friday."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                    Target signoff or launch date
                  </label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full sm:w-56 px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border)]">
                  <div>
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                      Primary contact name
                    </label>
                    <input
                      type="text"
                      maxLength={LIMITS.KEY_CONTACT_NAME_MAX}
                      value={keyContactName}
                      onChange={(e) => setKeyContactName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
                      Primary contact email
                    </label>
                    <input
                      type="email"
                      maxLength={LIMITS.KEY_CONTACT_EMAIL_MAX}
                      value={keyContactEmail}
                      onChange={(e) => setKeyContactEmail(e.target.value)}
                      placeholder="alex@studio.com"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === 'branding' && (
              <div className="space-y-5">
                <div>
                  <span className="block text-xs font-medium text-[var(--muted)] mb-2">
                    Accent marker
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(ACCENT_TONE_META) as AccentTone[]).map((tone) => {
                      const meta = ACCENT_TONE_META[tone];
                      const active = accentTone === tone;
                      return (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => setAccentTone(tone)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium cursor-pointer ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--foreground)]'
                              : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: meta.swatch }}
                          />
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Client Logo */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[var(--muted)]">
                      Client logo (HTTPS URL or Drive image)
                    </label>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        void handleUploadBrandAsset(e.target.files?.[0], 'logo')
                      }
                    />
                    <button
                      type="button"
                      disabled={!selectedFolder || uploadingTarget === 'logo'}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingTarget === 'logo' ? 'Uploading…' : 'Upload to Drive'}
                    </button>
                  </div>
                  <input
                    type="url"
                    maxLength={LIMITS.URL_MAX}
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://... (leave blank to use client monogram)"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                {/* Cover Image */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[var(--muted)]">
                      Room cover banner (HTTPS URL or Drive image)
                    </label>
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        void handleUploadBrandAsset(e.target.files?.[0], 'cover')
                      }
                    />
                    <button
                      type="button"
                      disabled={!selectedFolder || uploadingTarget === 'cover'}
                      onClick={() => coverInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingTarget === 'cover' ? 'Uploading…' : 'Upload to Drive'}
                    </button>
                  </div>
                  <input
                    type="url"
                    maxLength={LIMITS.URL_MAX}
                    value={coverImageUrl}
                    onChange={(e) => setCoverImageUrl(e.target.value)}
                    placeholder="https://... (leave blank for architectural cover)"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                {/* Pick from existing images in Drive folder */}
                {driveImages.length > 0 && (
                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-[var(--muted)]">
                      Pick from images inside this Drive folder
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-40 overflow-y-auto">
                      {driveImages.map((img) => {
                        const url = getDriveImagePreviewUrl(img.id);
                        return (
                          <div
                            key={img.id}
                            className="rounded-lg border border-[var(--border)] p-2 space-y-1.5 bg-[var(--background)]"
                          >
                            <div className="aspect-[16/9] rounded overflow-hidden bg-[var(--surface-subtle)]">
                              {img.thumbnailLink && (
                                <img
                                  src={img.thumbnailLink}
                                  alt={img.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              )}
                            </div>
                            <p className="text-[11px] text-[var(--foreground)] truncate">
                              {img.name}
                            </p>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => setLogoUrl(url)}
                                className="flex-1 text-[10px] py-1 rounded border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                              >
                                Logo
                              </button>
                              <button
                                type="button"
                                onClick={() => setCoverImageUrl(url)}
                                className="flex-1 text-[10px] py-1 rounded border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                              >
                                Cover
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'workflow' && (
              <div className="space-y-6">
                <div className="space-y-2.5">
                  <span className="block text-xs font-semibold text-[var(--foreground)]">
                    Approval policy
                  </span>
                  <div className="space-y-2">
                    {(['single_status', 'per_reviewer', 'owner_final'] as ApprovalMode[]).map(
                      (mode) => {
                        const meta = APPROVAL_MODE_META[mode];
                        const active = approvalMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setApprovalMode(mode)}
                            className={`w-full px-4 py-3 rounded-lg border text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'border-[var(--border)] hover:bg-[var(--surface-subtle)]'
                            }`}
                          >
                            <div className="text-sm font-medium text-[var(--foreground)]">
                              {meta.label}
                            </div>
                            <div className="text-xs text-[var(--muted)] mt-0.5">
                              {meta.description}
                            </div>
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* Custom Auto-Phase Naming Rules */}
                <div className="pt-4 border-t border-[var(--border)] space-y-3">
                  <div>
                    <span className="block text-xs font-semibold text-[var(--foreground)]">
                      Custom auto-phase naming rules ({phaseRules.length}/
                      {LIMITS.MAX_PHASE_RULES})
                    </span>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      Files whose names contain a keyword are automatically grouped into that
                      phase unless manually overridden.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      maxLength={48}
                      value={newRuleKeyword}
                      onChange={(e) => setNewRuleKeyword(e.target.value)}
                      placeholder="Keyword (e.g. wireframes)"
                      className="flex-1 min-w-[160px] px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                    <select
                      value={newRulePhase}
                      onChange={(e) =>
                        setNewRulePhase(e.target.value as DeliverablePhase)
                      }
                      className="px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                    >
                      {PHASE_LIST.map((p) => (
                        <option key={p} value={p}>
                          {PHASE_META[p].label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={addPhaseRule}
                      disabled={
                        !newRuleKeyword.trim() || phaseRules.length >= LIMITS.MAX_PHASE_RULES
                      }
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add rule
                    </button>
                  </div>

                  {phaseRules.length > 0 && (
                    <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                      {phaseRules.map((rule, idx) => (
                        <div
                          key={`${rule.keyword}-${idx}`}
                          className="px-3.5 py-2 flex items-center justify-between text-xs"
                        >
                          <div>
                            <span className="font-mono-tabular font-medium text-[var(--foreground)]">
                              “{rule.keyword}”
                            </span>
                            <span className="text-[var(--muted)] mx-2">→</span>
                            <span className="text-[var(--foreground-secondary)]">
                              {PHASE_META[rule.phase].label}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPhaseRules((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                            aria-label="Delete rule"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {formError && <p className="text-xs text-[var(--danger)]">{formError}</p>}
          </div>

          <div className="px-6 py-4 border-t border-[var(--border)] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : editingRoom ? 'Save settings' : 'Create deal room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
