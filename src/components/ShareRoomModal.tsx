import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Mail,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  deleteDrivePermission,
  listDrivePermissions,
  shareDriveFolderWithEmail,
} from '../lib/drive';
import { removeRoomMember, upsertRoomMember } from '../lib/firebase';
import { formatRelativeTime } from '../lib/classify';
import {
  LIMITS,
  type ConfirmRequest,
  type DealRoom,
  type DrivePermission,
  type MemberRole,
  type RoomMember,
} from '../types';

interface ShareRoomModalProps {
  open: boolean;
  room: DealRoom | null;
  token: string;
  currentUserId: string;
  members: RoomMember[];
  onClose: () => void;
  onMembersChanged: (
    members: RoomMember[],
    emailLists: {
      sharedEmails: string[];
      viewerEmails: string[];
      reviewerEmails: string[];
    }
  ) => void;
  onRequestConfirm: (req: ConfirmRequest) => void;
  onAuthError: (err: unknown) => void;
  onToast: (tone: 'info' | 'success' | 'error', text: string) => void;
  lastVisitByEmail?: Record<string, Date>;
  onAuditMemberEvent?: (
    room: DealRoom,
    event: {
      type: 'member_invited' | 'member_removed';
      targetName: string;
      detail: string;
    }
  ) => void;
}

export function ShareRoomModal({
  open,
  room,
  token,
  currentUserId,
  members,
  onClose,
  onMembersChanged,
  onRequestConfirm,
  onAuthError,
  onToast,
  lastVisitByEmail,
  onAuditMemberEvent,
}: ShareRoomModalProps) {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<MemberRole>('reviewer');
  const [shareInDrive, setShareInDrive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [drivePermissions, setDrivePermissions] = useState<DrivePermission[]>([]);
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !room) return;
    setEmail('');
    setDisplayName('');
    setRole('reviewer');
    setShareInDrive(true);
    setError(null);

    let active = true;
    setLoadingPerms(true);
    listDrivePermissions(token, room.driveFolderId)
      .then((list) => {
        if (active) setDrivePermissions(list);
      })
      .catch((err) => {
        onAuthError(err);
        if (active) setDrivePermissions([]);
      })
      .finally(() => {
        if (active) setLoadingPerms(false);
      });
    return () => {
      active = false;
    };
  }, [open, room, token, onAuthError]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !room) return null;

  const findDrivePermForEmail = (targetEmail: string) =>
    drivePermissions.find(
      (p) => (p.emailAddress ?? '').toLowerCase() === targetEmail.toLowerCase()
    );

  const performInvite = async (
    targetEmail: string,
    targetName: string,
    targetRole: MemberRole,
    alsoShareDrive: boolean
  ) => {
    setSubmitting(true);
    setError(null);
    let drivePermissionId = '';
    let driveAccessStatus: 'shared' | 'manual' | 'pending' | 'error' = 'manual';

    const existingPerm = findDrivePermForEmail(targetEmail);
    if (existingPerm) {
      drivePermissionId = existingPerm.id;
      driveAccessStatus = 'shared';
    } else if (alsoShareDrive) {
      try {
        const createdPerm = await shareDriveFolderWithEmail(
          token,
          room.driveFolderId,
          targetEmail,
          targetRole === 'reviewer' ? 'commenter' : 'reader'
        );
        drivePermissionId = createdPerm.id;
        driveAccessStatus = 'shared';
        setDrivePermissions((prev) => [...prev, createdPerm]);
      } catch (err) {
        onAuthError(err);
        driveAccessStatus = 'error';
        onToast(
          'error',
          'Invited in FolioRoom, but Drive sharing failed. You can share the folder manually in Google Drive.'
        );
      }
    }

    try {
      const result = await upsertRoomMember(room, currentUserId, {
        email: targetEmail,
        displayName: targetName,
        role: targetRole,
        drivePermissionId,
        driveAccessStatus,
      });

      const nextMembers = [
        ...members.filter((m) => m.email.toLowerCase() !== targetEmail),
        result.member,
      ];
      onMembersChanged(nextMembers, {
        sharedEmails: result.sharedEmails,
        viewerEmails: result.viewerEmails,
        reviewerEmails: result.reviewerEmails,
      });
      setEmail('');
      setDisplayName('');
      onAuditMemberEvent?.(room, {
        type: 'member_invited',
        targetName: targetName ? `${targetName} (${targetEmail})` : targetEmail,
        detail: `Granted ${targetRole} role${
          driveAccessStatus === 'shared' ? ' · Synced to Google Drive' : ''
        }`,
      });
      onToast('success', `Added ${targetEmail} as ${targetRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite collaborator.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitInvite = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!normalized || !normalized.includes('@') || normalized.length > LIMITS.AUTHOR_EMAIL_MAX) {
      setError('Please enter a valid email address.');
      return;
    }
    if (shareInDrive && !findDrivePermForEmail(normalized)) {
      onRequestConfirm({
        title: 'Share deal room and Google Drive folder?',
        description: `This grants ${normalized} ${
          role === 'reviewer' ? 'commenter' : 'viewer'
        } access to "${room.driveFolderName}" in Google Drive and invites them to this FolioRoom as a ${role}.`,
        itemNames: [`${normalized} (${role})`],
        confirmLabel: 'Invite & share folder',
        onConfirm: () => performInvite(normalized, displayName.trim(), role, true),
      });
    } else {
      void performInvite(normalized, displayName.trim(), role, false);
    }
  };

  const handleRoleToggle = (member: RoomMember, nextRole: MemberRole) => {
    if (member.role === nextRole) return;
    void performInvite(member.email, member.displayName, nextRole, false);
  };

  const handleGrantDriveForMember = (member: RoomMember) => {
    onRequestConfirm({
      title: 'Share Google Drive folder?',
      description: `Grant ${member.email} ${
        member.role === 'reviewer' ? 'commenter' : 'viewer'
      } access to "${room.driveFolderName}" in Google Drive?`,
      itemNames: [member.email],
      confirmLabel: 'Share folder',
      onConfirm: async () => {
        try {
          const created = await shareDriveFolderWithEmail(
            token,
            room.driveFolderId,
            member.email,
            member.role === 'reviewer' ? 'commenter' : 'reader'
          );
          setDrivePermissions((prev) => [...prev, created]);
          const updated = await upsertRoomMember(room, currentUserId, {
            email: member.email,
            displayName: member.displayName,
            role: member.role,
            drivePermissionId: created.id,
            driveAccessStatus: 'shared',
          });
          onMembersChanged(
            members.map((m) => (m.id === member.id ? updated.member : m)),
            {
              sharedEmails: updated.sharedEmails,
              viewerEmails: updated.viewerEmails,
              reviewerEmails: updated.reviewerEmails,
            }
          );
          onToast('success', `Shared Drive folder with ${member.email}.`);
        } catch (err) {
          onAuthError(err);
          onToast('error', err instanceof Error ? err.message : 'Drive share failed.');
        }
      },
    });
  };

  const handleRevokeMember = (member: RoomMember) => {
    const drivePerm = member.drivePermissionId
      ? drivePermissions.find((p) => p.id === member.drivePermissionId)
      : findDrivePermForEmail(member.email);

    onRequestConfirm({
      title: 'Remove collaborator?',
      description: drivePerm
        ? `This revokes ${member.email} from FolioRoom and removes their access to "${room.driveFolderName}" in Google Drive.`
        : `This revokes ${member.email} from this FolioRoom.`,
      itemNames: [member.email],
      confirmLabel: 'Remove collaborator',
      destructive: true,
      onConfirm: async () => {
        if (drivePerm && drivePerm.role !== 'owner') {
          try {
            await deleteDrivePermission(token, room.driveFolderId, drivePerm.id);
            setDrivePermissions((prev) => prev.filter((p) => p.id !== drivePerm.id));
          } catch (err) {
            onAuthError(err);
          }
        }
        const lists = await removeRoomMember(room, member);
        onMembersChanged(
          members.filter((m) => m.id !== member.id),
          lists
        );
        onAuditMemberEvent?.(room, {
          type: 'member_removed',
          targetName: member.displayName
            ? `${member.displayName} (${member.email})`
            : member.email,
          detail: `Revoked ${member.role} access${
            drivePerm ? ' · Removed from Google Drive' : ''
          }`,
        });
        onToast('success', `Removed ${member.email}.`);
      },
    });
  };

  const getRoomDeepLink = () => {
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('room', room.id);
    return url.toString();
  };

  const copyAppLink = async () => {
    try {
      await navigator.clipboard.writeText(getRoomDeepLink());
      onToast('success', 'Copied direct room link.');
    } catch {
      onToast('info', 'Copy the browser URL to share with invited collaborators.');
    }
  };

  const copyInviteEmailDraft = async (target?: RoomMember) => {
    const link = getRoomDeepLink();
    const roleLabel = target ? (target.role === 'reviewer' ? 'Reviewer' : 'Viewer') : 'Collaborator';
    const greeting = target?.displayName ? `Hi ${target.displayName},` : 'Hi,';
    const lines = [
      greeting,
      '',
      `You have been invited as a ${roleLabel} to the "${room.title}" client deal room for ${room.clientName} on FolioRoom.`,
      ...(room.welcomeMessage ? ['', room.welcomeMessage] : []),
      ...(room.targetDate ? ['', `Target date: ${room.targetDate}`] : []),
      '',
      `Open the deal room: ${link}`,
      '',
      'Please sign in with your invited Google email address to view and review the deliverables.',
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onToast(
        'success',
        target
          ? `Copied invite email for ${target.displayName || target.email}.`
          : 'Copied invite email draft.'
      );
    } catch {
      onToast('error', 'Could not copy invite draft.');
    }
  };

  const copyReminderDraft = async (member: RoomMember) => {
    const link = getRoomDeepLink();
    const greeting = member.displayName ? `Hi ${member.displayName},` : 'Hi,';
    const lines = [
      greeting,
      '',
      `Friendly reminder to review the latest deliverables in the "${room.title}" deal room for ${room.clientName}.`,
      ...(room.targetDate ? [`Target signoff date: ${room.targetDate}`] : []),
      '',
      `Direct link: ${link}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onToast('success', `Copied reminder draft for ${member.displayName || member.email}.`);
    } catch {
      onToast('error', 'Could not copy reminder draft.');
    }
  };

  const driveFolderUrl = `https://drive.google.com/drive/folders/${encodeURIComponent(
    room.driveFolderId
  )}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share deal room"
        className="relative z-10 w-full max-w-xl rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden animate-fade-up max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
              Share &amp; access
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Invite clients or reviewers by verified Google email for “{room.title}”.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Invite form */}
          <form onSubmit={handleSubmitInvite} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label className="block text-xs font-medium text-[var(--muted)] mb-1">
                  Google email *
                </label>
                <input
                  type="email"
                  required
                  maxLength={LIMITS.AUTHOR_EMAIL_MAX}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-[var(--muted)] mb-1">
                  Name (optional)
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.AUTHOR_NAME_MAX}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-[var(--muted)] mb-1">
                  Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as MemberRole)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="reviewer">Reviewer</option>
                  <option value="viewer">Viewer</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--foreground-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={shareInDrive}
                  onChange={(e) => setShareInDrive(e.target.checked)}
                  className="rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
                <span>Also share Google Drive folder ({role === 'reviewer' ? 'Commenter' : 'Viewer'})</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {submitting ? 'Inviting…' : 'Invite'}
              </button>
            </div>
            {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
          </form>

          {/* Current Members */}
          <div className="pt-4 border-t border-[var(--border)] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--muted)]">
                Invited collaborators ({members.length}/{LIMITS.MAX_COLLABORATORS})
              </h3>
              {loadingPerms && (
                <span className="text-[11px] text-[var(--muted)]">Checking Drive access…</span>
              )}
            </div>

            {members.length === 0 ? (
              <p className="text-xs text-[var(--muted)] py-2">
                Only you currently have access to this FolioRoom.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                {members.map((member) => {
                  const hasDriveAccess = Boolean(findDrivePermForEmail(member.email));
                  return (
                    <div
                      key={member.id}
                      className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--foreground)] truncate">
                          {member.displayName || member.email}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--muted)]">
                          <span className="truncate">{member.email}</span>
                          <span aria-hidden="true">·</span>
                          {hasDriveAccess ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3 h-3" />
                              Drive shared
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleGrantDriveForMember(member)}
                              className="text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                            >
                              Missing Drive access · Grant
                            </button>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {lastVisitByEmail?.[member.email.toLowerCase()]
                              ? `Visited ${formatRelativeTime(lastVisitByEmail[member.email.toLowerCase()])}`
                              : 'Not visited yet'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void (lastVisitByEmail?.[member.email.toLowerCase()]
                              ? copyReminderDraft(member)
                              : copyInviteEmailDraft(member))
                          }
                          className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                          title={
                            lastVisitByEmail?.[member.email.toLowerCase()]
                              ? 'Copy follow-up reminder draft'
                              : 'Copy invite email draft'
                          }
                          aria-label={`Copy message for ${member.email}`}
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                        <select
                          value={member.role}
                          onChange={(e) =>
                            handleRoleToggle(member, e.target.value as MemberRole)
                          }
                          aria-label={`Role for ${member.email}`}
                          className="px-2 py-1 text-xs rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                        >
                          <option value="reviewer">Reviewer</option>
                          <option value="viewer">Viewer</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRevokeMember(member)}
                          className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                          title="Revoke access"
                          aria-label={`Remove ${member.email}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick links & Drive permission summary */}
          <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {drivePermissions.length} {drivePermissions.length === 1 ? 'account' : 'accounts'}{' '}
                with Drive folder access
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyInviteEmailDraft()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                Copy invite email
              </button>
              <a
                href={driveFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in Drive
              </a>
              <button
                type="button"
                onClick={copyAppLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy link
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
