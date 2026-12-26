import {
  ACCENT_TONE_META,
  formatDateTime,
  formatRelativeTime,
  MILESTONE_STATUS_META,
  resolveEffectiveStatus,
  SIGNOFF_META,
  STATUS_META,
} from './classify';
import type {
  AuditEvent,
  DealRoom,
  DeliverableSignoff,
  DigestFrequency,
  DriveItem,
  FileMeta,
  Milestone,
  ReviewComment,
  RoomMember,
} from '../types';

export const DAY_OF_WEEK_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const FREQUENCY_META: Record<
  DigestFrequency,
  { label: string; description: string; defaultLookback: number }
> = {
  daily: {
    label: 'Daily',
    description: 'Every morning summary of activity from the past 24 hours',
    defaultLookback: 1,
  },
  weekly: {
    label: 'Weekly',
    description: 'Executive recap sent once a week',
    defaultLookback: 7,
  },
  biweekly: {
    label: 'Biweekly',
    description: 'Every two weeks for longer engagement cycles',
    defaultLookback: 14,
  },
  monthly: {
    label: 'Monthly',
    description: 'High-level monthly progress and sign-off snapshot',
    defaultLookback: 30,
  },
};

export interface DigestDraftConfig {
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
}

export interface DigestSourceData {
  room: DealRoom;
  roomUrl: string;
  items: DriveItem[];
  fileMeta: Record<string, FileMeta>;
  milestones: Milestone[];
  comments: ReviewComment[];
  members: RoomMember[];
  auditEvents: AuditEvent[];
  signoffsByFileId: Record<string, DeliverableSignoff[]>;
  viewCounts: Record<string, number>;
  lastVisitByEmail: Record<string, Date>;
}

export interface DigestSnapshot {
  subject: string;
  preheader: string;
  periodLabel: string;
  generatedAtLabel: string;
  totalVisits: number;
  totalViews: number;
  activeStakeholders: number;
  approvedFiles: number;
  inReviewFiles: number;
  changesFiles: number;
  totalDeliverables: number;
  recentEventsCount: number;
  topViewedFiles: Array<{ name: string; views: number; statusLabel: string }>;
  stakeholderRows: Array<{
    name: string;
    email: string;
    role: string;
    lastSeen: string;
    views: number;
    signoffs: number;
  }>;
  signoffHighlights: Array<{
    fileName: string;
    reviewerName: string;
    decisionLabel: string;
    decisionKey: 'approved' | 'changes_requested' | 'recommended';
    note: string;
    updatedLabel: string;
  }>;
  openNotes: Array<{
    fileName: string;
    authorName: string;
    body: string;
    ageLabel: string;
  }>;
  milestoneRows: Array<{
    title: string;
    dueDate: string;
    statusLabel: string;
    overdue: boolean;
    completed: boolean;
  }>;
  html: string;
  plainText: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const COMMON_TIMEZONES = [
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
];

export function computeNextRunIso(
  frequency: DigestFrequency,
  dayOfWeek: number,
  dayOfMonth: number,
  sendTime: string,
  fromDate: Date = new Date()
): string {
  const match = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(sendTime);
  const hour = match ? Number(match[1]) : 9;
  const minute = match ? Number(match[2]) : 0;

  const candidate = new Date(fromDate.getTime());
  candidate.setSeconds(0, 0);
  candidate.setHours(hour, minute, 0, 0);

  if (frequency === 'daily') {
    if (candidate <= fromDate) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.toISOString();
  }

  if (frequency === 'weekly' || frequency === 'biweekly') {
    const targetDow = Math.min(6, Math.max(0, Math.round(dayOfWeek)));
    let diff = (targetDow - candidate.getDay() + 7) % 7;
    if (diff === 0 && candidate <= fromDate) {
      diff = frequency === 'biweekly' ? 14 : 7;
    } else if (frequency === 'biweekly' && diff > 0 && candidate <= fromDate) {
      diff += 7;
    }
    candidate.setDate(candidate.getDate() + diff);
    return candidate.toISOString();
  }

  // Monthly (clamped to 1..28 for universal calendar validity)
  const targetDom = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
  candidate.setDate(targetDom);
  if (candidate <= fromDate) {
    candidate.setMonth(candidate.getMonth() + 1);
    candidate.setDate(targetDom);
  }
  return candidate.toISOString();
}

export function describeScheduleCadence(config: DigestDraftConfig): string {
  const timePart = config.sendTime || '09:00';
  const tzShort = config.timezone.split('/').pop()?.replace(/_/g, ' ') || config.timezone;
  if (config.frequency === 'daily') {
    return `Daily at ${timePart} (${tzShort})`;
  }
  if (config.frequency === 'weekly') {
    return `Every ${DAY_OF_WEEK_LABELS[config.dayOfWeek] ?? 'Monday'} at ${timePart} (${tzShort})`;
  }
  if (config.frequency === 'biweekly') {
    return `Every other ${DAY_OF_WEEK_LABELS[config.dayOfWeek] ?? 'Monday'} at ${timePart} (${tzShort})`;
  }
  const suffix =
    config.dayOfMonth === 1
      ? 'st'
      : config.dayOfMonth === 2
        ? 'nd'
        : config.dayOfMonth === 3
          ? 'rd'
          : 'th';
  return `Monthly on the ${config.dayOfMonth}${suffix} at ${timePart} (${tzShort})`;
}

export function buildDigestSnapshot(
  source: DigestSourceData,
  config: DigestDraftConfig
): DigestSnapshot {
  const {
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
  } = source;

  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const lookbackDays = Math.min(90, Math.max(1, Math.round(config.lookbackDays || 7)));
  const cutoffMs = now.getTime() - lookbackDays * 86_400_000;
  const periodLabel =
    lookbackDays === 1 ? 'Last 24 hours' : `Last ${lookbackDays} days`;

  const deliverableFiles = items.filter((i) => i.category !== 'folder');
  const fileNameById = new Map<string, string>();
  for (const f of deliverableFiles) fileNameById.set(f.id, f.name);

  let approvedFiles = 0;
  let inReviewFiles = 0;
  let changesFiles = 0;
  for (const f of deliverableFiles) {
    const st = resolveEffectiveStatus(f.id, fileMeta);
    if (st === 'approved') approvedFiles += 1;
    else if (st === 'in_review') inReviewFiles += 1;
    else if (st === 'changes_requested') changesFiles += 1;
  }

  const recentEvents = auditEvents.filter((ev) => {
    const ts = ev.createdAt?.getTime() ?? 0;
    return ts >= cutoffMs;
  });

  const totalVisits = recentEvents.filter((ev) => ev.type === 'room_visit').length;
  const totalViews = recentEvents.filter((ev) => ev.type === 'file_view').length;
  const activeEmails = new Set(
    recentEvents
      .map((ev) => ev.actorEmail.trim().toLowerCase())
      .filter(Boolean)
  );
  const activeStakeholders = activeEmails.size;

  // Top viewed files (prefer recent views, fall back to cumulative viewCounts)
  const recentViewMap = new Map<string, { name: string; views: number }>();
  for (const ev of recentEvents) {
    if (ev.type !== 'file_view' || !ev.targetId) continue;
    const prev = recentViewMap.get(ev.targetId);
    recentViewMap.set(ev.targetId, {
      name: ev.targetName || fileNameById.get(ev.targetId) || 'Deliverable',
      views: (prev?.views ?? 0) + 1,
    });
  }
  const topViewedFiles = (
    recentViewMap.size > 0
      ? Array.from(recentViewMap.entries()).map(([fid, entry]) => ({
          fid,
          name: entry.name,
          views: entry.views,
        }))
      : Object.entries(viewCounts)
          .filter(([, count]) => count > 0)
          .map(([fid, count]) => ({
            fid,
            name: fileNameById.get(fid) || 'Deliverable',
            views: count,
          }))
  )
    .sort((a, b) => b.views - a.views)
    .slice(0, 5)
    .map((entry) => ({
      name: entry.name,
      views: entry.views,
      statusLabel: STATUS_META[resolveEffectiveStatus(entry.fid, fileMeta)].label,
    }));

  // Stakeholder engagement table
  const viewsByEmail = new Map<string, number>();
  const signoffsByEmail = new Map<string, number>();
  for (const ev of recentEvents) {
    const email = ev.actorEmail.trim().toLowerCase();
    if (!email) continue;
    if (ev.type === 'file_view') {
      viewsByEmail.set(email, (viewsByEmail.get(email) ?? 0) + 1);
    } else if (ev.type === 'signoff_decision' || ev.type === 'status_change') {
      signoffsByEmail.set(email, (signoffsByEmail.get(email) ?? 0) + 1);
    }
  }
  const stakeholderRows = members.slice(0, 8).map((m) => {
    const email = m.email.trim().toLowerCase();
    const lastVisit = lastVisitByEmail[email];
    return {
      name: m.displayName || m.email,
      email: m.email,
      role: m.role === 'reviewer' ? 'Reviewer' : 'Viewer',
      lastSeen: lastVisit ? formatRelativeTime(lastVisit) : 'Not yet visited',
      views: viewsByEmail.get(email) ?? 0,
      signoffs: signoffsByEmail.get(email) ?? 0,
    };
  });

  // Sign-off highlights
  const signoffList: Array<{
    fileName: string;
    reviewerName: string;
    decisionLabel: string;
    decisionKey: 'approved' | 'changes_requested' | 'recommended';
    note: string;
    updatedLabel: string;
    ts: number;
  }> = [];
  for (const [fid, list] of Object.entries(signoffsByFileId)) {
    const fname = fileNameById.get(fid) || 'Deliverable';
    for (const s of list) {
      signoffList.push({
        fileName: fname,
        reviewerName: s.reviewerName || s.reviewerEmail,
        decisionLabel: SIGNOFF_META[s.decision].label,
        decisionKey: s.decision,
        note: s.note,
        updatedLabel: s.updatedAt ? formatRelativeTime(s.updatedAt) : 'Recent',
        ts: s.updatedAt?.getTime() ?? 0,
      });
    }
  }
  const signoffHighlights = signoffList
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 6)
    .map(({ ts: _ts, ...rest }) => rest);

  // Open review notes
  const openNotes = comments
    .filter((c) => c.status === 'open')
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
    .slice(0, 6)
    .map((c) => ({
      fileName: c.fileName,
      authorName: c.authorName,
      body: c.body.length > 160 ? `${c.body.slice(0, 157)}…` : c.body,
      ageLabel: c.createdAt ? formatRelativeTime(c.createdAt) : 'Open',
    }));

  // Milestones
  const milestoneRows = milestones.slice(0, 8).map((m) => {
    const overdue = Boolean(m.dueDate && m.status !== 'completed' && m.dueDate < todayIso);
    return {
      title: m.title,
      dueDate: m.dueDate || 'No date',
      statusLabel: MILESTONE_STATUS_META[m.status].label,
      overdue,
      completed: m.status === 'completed',
    };
  });

  const overdueMilestonesCount = milestoneRows.filter((m) => m.overdue).length;
  const openNotesCount = comments.filter((c) => c.status === 'open').length;
  const accentHex = ACCENT_TONE_META[room.accentTone || 'cobalt'].swatch;
  const subject = `[${room.clientName}] ${room.title} — ${periodLabel} Digest`;
  const preheader = `${approvedFiles}/${deliverableFiles.length} approved · ${totalViews} views · ${openNotesCount} open notes${overdueMilestonesCount > 0 ? ` · ${overdueMilestonesCount} overdue` : ''}`;
  const generatedAtLabel = formatDateTime(now);
  const progressPct =
    deliverableFiles.length > 0
      ? Math.round((approvedFiles / deliverableFiles.length) * 100)
      : 0;

  const customIntroClean = config.customIntro.trim();

  // Plain-text version
  const lines: string[] = [
    `${room.clientName.toUpperCase()} — ${room.title}`,
    `${periodLabel} Deal Room Digest · Generated ${generatedAtLabel}`,
    '='.repeat(56),
    '',
  ];
  if (customIntroClean) {
    lines.push(customIntroClean, '');
  }
  lines.push(
    `SNAPSHOT`,
    `- Deliverables Approved: ${approvedFiles}/${deliverableFiles.length} (${progressPct}%)`,
    `- In Review: ${inReviewFiles} | Changes Requested: ${changesFiles}`,
    `- Open Review Notes: ${openNotesCount}`,
    `- Overdue Milestones: ${overdueMilestonesCount}`,
    ''
  );
  if (config.includeEngagement) {
    lines.push(
      `CLIENT ENGAGEMENT (${periodLabel})`,
      `- Room Visits: ${totalVisits}`,
      `- Deliverable Views: ${totalViews}`,
      `- Active Stakeholders: ${activeStakeholders}`,
      ''
    );
    if (topViewedFiles.length > 0) {
      lines.push('Top viewed deliverables:');
      for (const f of topViewedFiles) {
        lines.push(`  • ${f.name} — ${f.views} ${f.views === 1 ? 'view' : 'views'} (${f.statusLabel})`);
      }
      lines.push('');
    }
    if (stakeholderRows.length > 0) {
      lines.push('Stakeholders:');
      for (const s of stakeholderRows) {
        lines.push(`  • ${s.name} (${s.role}) — Last seen: ${s.lastSeen} | ${s.views} views, ${s.signoffs} sign-offs`);
      }
      lines.push('');
    }
  }
  if (config.includeSignoffs) {
    lines.push('SIGN-OFFS & DECISIONS');
    if (signoffHighlights.length === 0) {
      lines.push('  No individual reviewer sign-offs recorded yet.');
    } else {
      for (const s of signoffHighlights) {
        lines.push(`  • ${s.reviewerName}: ${s.decisionLabel} on "${s.fileName}" (${s.updatedLabel})${s.note ? ` — "${s.note}"` : ''}`);
      }
    }
    lines.push('');
  }
  if (config.includeReviews) {
    lines.push(`OPEN REVIEW NOTES (${openNotesCount})`);
    if (openNotes.length === 0) {
      lines.push('  All review notes are resolved.');
    } else {
      for (const n of openNotes) {
        lines.push(`  • ${n.fileName} — ${n.authorName} (${n.ageLabel}): ${n.body}`);
      }
    }
    lines.push('');
  }
  if (config.includeMilestones && milestoneRows.length > 0) {
    lines.push('MILESTONES');
    for (const m of milestoneRows) {
      lines.push(`  • [${m.completed ? 'x' : ' '}] ${m.title} — ${m.overdue ? `OVERDUE ${m.dueDate}` : m.dueDate} (${m.statusLabel})`);
    }
    lines.push('');
  }
  lines.push(`Open Deal Room: ${roomUrl}`);
  lines.push(`Schedule: ${describeScheduleCadence(config)}`);

  // Email-safe inline-styled HTML version
  const decisionBadgeStyle = (key: 'approved' | 'changes_requested' | 'recommended') => {
    if (key === 'approved') return 'background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;';
    if (key === 'changes_requested') return 'background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;';
    return 'background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;';
  };

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f3ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#181c20;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f3ef;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e1d9;border-radius:12px;overflow:hidden;">
          <!-- Accent Bar -->
          <tr>
            <td style="height:4px;background:${escapeHtml(accentHex)};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <!-- Header -->
          <tr>
            <td style="padding:26px 28px 20px 28px;border-bottom:1px solid #eceae3;">
              <p style="margin:0 0 6px 0;font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${escapeHtml(accentHex)};">
                ${escapeHtml(room.clientName)} &middot; ${escapeHtml(periodLabel)} Digest
              </p>
              <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:500;line-height:1.25;color:#14181c;">
                ${escapeHtml(room.title)}
              </h1>
              <p style="margin:8px 0 0 0;font-size:12px;color:#64707d;">
                Prepared for deal room owner &middot; ${escapeHtml(generatedAtLabel)}
              </p>
            </td>
          </tr>

          ${
            customIntroClean
              ? `<tr>
            <td style="padding:18px 28px 0 28px;">
              <div style="background:#faf9f6;border-left:3px solid ${escapeHtml(accentHex)};padding:12px 14px;border-radius:0 6px 6px 0;font-size:13px;line-height:1.55;color:#2f3740;">
                ${escapeHtml(customIntroClean).replace(/\n/g, '<br/>')}
              </div>
            </td>
          </tr>`
              : ''
          }

          <!-- KPI Strip -->
          <tr>
            <td style="padding:22px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="25%" style="padding:10px 8px;background:#faf9f6;border:1px solid #eceae3;border-radius:8px;text-align:center;">
                    <div style="font-size:20px;font-weight:600;color:#047857;">${approvedFiles}/${deliverableFiles.length}</div>
                    <div style="font-size:10px;color:#64707d;margin-top:2px;text-transform:uppercase;letter-spacing:0.04em;">Approved</div>
                  </td>
                  <td width="8"></td>
                  <td width="25%" style="padding:10px 8px;background:#faf9f6;border:1px solid #eceae3;border-radius:8px;text-align:center;">
                    <div style="font-size:20px;font-weight:600;color:${escapeHtml(accentHex)};">${totalViews}</div>
                    <div style="font-size:10px;color:#64707d;margin-top:2px;text-transform:uppercase;letter-spacing:0.04em;">Views</div>
                  </td>
                  <td width="8"></td>
                  <td width="25%" style="padding:10px 8px;background:#faf9f6;border:1px solid #eceae3;border-radius:8px;text-align:center;">
                    <div style="font-size:20px;font-weight:600;color:${openNotesCount > 0 ? '#b45309' : '#14181c'};">${openNotesCount}</div>
                    <div style="font-size:10px;color:#64707d;margin-top:2px;text-transform:uppercase;letter-spacing:0.04em;">Open Notes</div>
                  </td>
                  <td width="8"></td>
                  <td width="25%" style="padding:10px 8px;background:#faf9f6;border:1px solid #eceae3;border-radius:8px;text-align:center;">
                    <div style="font-size:20px;font-weight:600;color:${changesFiles + overdueMilestonesCount > 0 ? '#b91c1c' : '#14181c'};">${changesFiles + overdueMilestonesCount}</div>
                    <div style="font-size:10px;color:#64707d;margin-top:2px;text-transform:uppercase;letter-spacing:0.04em;">Blockers</div>
                  </td>
                </tr>
              </table>

              <!-- Progress bar -->
              <div style="margin-top:14px;">
                <div style="display:flex;justify-content:space-between;font-size:11px;color:#64707d;margin-bottom:5px;">
                  <span>Deliverable approval progress</span>
                  <span style="font-weight:600;color:#14181c;">${progressPct}%</span>
                </div>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eceae3;border-radius:99px;height:6px;overflow:hidden;">
                  <tr>
                    <td style="width:${progressPct}%;background:#059669;height:6px;border-radius:99px;font-size:0;line-height:0;">&nbsp;</td>
                    <td style="height:6px;font-size:0;line-height:0;">&nbsp;</td>
                  </tr>
                </table>
              </div>
            </td>
          </tr>

          ${
            config.includeEngagement
              ? `<!-- Engagement Section -->
          <tr>
            <td style="padding:4px 28px 20px 28px;border-top:1px solid #eceae3;">
              <h2 style="margin:18px 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#475569;">
                Client Engagement &middot; ${escapeHtml(periodLabel)}
              </h2>
              <p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
                <strong>${totalVisits}</strong> room ${totalVisits === 1 ? 'visit' : 'visits'}, <strong>${totalViews}</strong> file ${totalViews === 1 ? 'preview' : 'previews'}, and <strong>${activeStakeholders}</strong> active ${activeStakeholders === 1 ? 'stakeholder' : 'stakeholders'}.
              </p>
              ${
                topViewedFiles.length > 0
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:12px;">
                ${topViewedFiles
                  .map(
                    (f) => `<tr>
                  <td style="padding:7px 0;border-bottom:1px solid #f1efe9;font-size:13px;color:#181c20;">${escapeHtml(f.name)}</td>
                  <td align="right" style="padding:7px 0;border-bottom:1px solid #f1efe9;font-size:12px;color:#64707d;white-space:nowrap;">${f.views} ${f.views === 1 ? 'view' : 'views'} &middot; ${escapeHtml(f.statusLabel)}</td>
                </tr>`
                  )
                  .join('')}
              </table>`
                  : `<p style="margin:0 0 12px 0;font-size:12px;color:#64707d;">No deliverable previews recorded yet.</p>`
              }
              ${
                stakeholderRows.length > 0
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:12px;">
                <tr style="background:#faf9f6;">
                  <th align="left" style="padding:6px 8px;color:#64707d;font-weight:600;">Stakeholder</th>
                  <th align="left" style="padding:6px 8px;color:#64707d;font-weight:600;">Last seen</th>
                  <th align="right" style="padding:6px 8px;color:#64707d;font-weight:600;">Views</th>
                  <th align="right" style="padding:6px 8px;color:#64707d;font-weight:600;">Sign-offs</th>
                </tr>
                ${stakeholderRows
                  .map(
                    (s) => `<tr>
                  <td style="padding:6px 8px;border-bottom:1px solid #f1efe9;color:#181c20;">${escapeHtml(s.name)} <span style="color:#94a3b8;">(${escapeHtml(s.role)})</span></td>
                  <td style="padding:6px 8px;border-bottom:1px solid #f1efe9;color:#64707d;">${escapeHtml(s.lastSeen)}</td>
                  <td align="right" style="padding:6px 8px;border-bottom:1px solid #f1efe9;color:#181c20;">${s.views}</td>
                  <td align="right" style="padding:6px 8px;border-bottom:1px solid #f1efe9;color:#181c20;">${s.signoffs}</td>
                </tr>`
                  )
                  .join('')}
              </table>`
                  : ''
              }
            </td>
          </tr>`
              : ''
          }

          ${
            config.includeSignoffs
              ? `<!-- Sign-offs Section -->
          <tr>
            <td style="padding:4px 28px 20px 28px;border-top:1px solid #eceae3;">
              <h2 style="margin:18px 0 10px 0;font-size:12px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#475569;">
                Reviewer Sign-offs
              </h2>
              ${
                signoffHighlights.length === 0
                  ? `<p style="margin:0;font-size:12px;color:#64707d;">No individual reviewer sign-offs recorded yet.</p>`
                  : `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
                ${signoffHighlights
                  .map(
                    (s) => `<tr>
                  <td style="padding:8px 0;border-bottom:1px solid #f1efe9;">
                    <div style="font-size:13px;color:#181c20;">
                      <strong>${escapeHtml(s.reviewerName)}</strong> &middot; ${escapeHtml(s.fileName)}
                      <span style="display:inline-block;margin-left:6px;padding:1px 7px;border-radius:99px;font-size:10px;font-weight:600;${decisionBadgeStyle(s.decisionKey)}">${escapeHtml(s.decisionLabel)}</span>
                    </div>
                    ${s.note ? `<div style="margin-top:3px;font-size:12px;color:#475569;">&ldquo;${escapeHtml(s.note)}&rdquo;</div>` : ''}
                  </td>
                  <td align="right" valign="top" style="padding:8px 0;border-bottom:1px solid #f1efe9;font-size:11px;color:#94a3b8;white-space:nowrap;">${escapeHtml(s.updatedLabel)}</td>
                </tr>`
                  )
                  .join('')}
              </table>`
              }
            </td>
          </tr>`
              : ''
          }

          ${
            config.includeReviews
              ? `<!-- Open Review Notes -->
          <tr>
            <td style="padding:4px 28px 20px 28px;border-top:1px solid #eceae3;">
              <h2 style="margin:18px 0 10px 0;font-size:12px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#475569;">
                Open Review Notes (${openNotesCount})
              </h2>
              ${
                openNotes.length === 0
                  ? `<p style="margin:0;font-size:12px;color:#047857;">All review notes are resolved.</p>`
                  : openNotes
                      .map(
                        (n) => `<div style="padding:9px 12px;margin-bottom:8px;background:#faf9f6;border:1px solid #eceae3;border-radius:8px;">
                <div style="font-size:11px;color:#64707d;margin-bottom:3px;"><strong>${escapeHtml(n.authorName)}</strong> on ${escapeHtml(n.fileName)} &middot; ${escapeHtml(n.ageLabel)}</div>
                <div style="font-size:13px;color:#181c20;line-height:1.45;">${escapeHtml(n.body)}</div>
              </div>`
                      )
                      .join('')
              }
            </td>
          </tr>`
              : ''
          }

          ${
            config.includeMilestones && milestoneRows.length > 0
              ? `<!-- Milestones -->
          <tr>
            <td style="padding:4px 28px 20px 28px;border-top:1px solid #eceae3;">
              <h2 style="margin:18px 0 10px 0;font-size:12px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#475569;">
                Milestones
              </h2>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
                ${milestoneRows
                  .map(
                    (m) => `<tr>
                  <td style="padding:6px 0;border-bottom:1px solid #f1efe9;font-size:13px;color:${m.completed ? '#94a3b8' : '#181c20'};${m.completed ? 'text-decoration:line-through;' : ''}">${escapeHtml(m.title)}</td>
                  <td align="right" style="padding:6px 0;border-bottom:1px solid #f1efe9;font-size:12px;white-space:nowrap;color:${m.overdue ? '#b91c1c' : '#64707d'};font-weight:${m.overdue ? '600' : '400'};">${m.overdue ? `Overdue ${escapeHtml(m.dueDate)}` : `${escapeHtml(m.dueDate)} &middot; ${escapeHtml(m.statusLabel)}`}</td>
                </tr>`
                  )
                  .join('')}
              </table>
            </td>
          </tr>`
              : ''
          }

          <!-- CTA -->
          <tr>
            <td style="padding:20px 28px 26px 28px;border-top:1px solid #eceae3;text-align:center;">
              <a href="${escapeHtml(roomUrl)}" style="display:inline-block;padding:11px 22px;background:${escapeHtml(accentHex)};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;border-radius:8px;">
                Open Deal Room
              </a>
              <p style="margin:14px 0 0 0;font-size:11px;color:#94a3b8;line-height:1.5;">
                Cadence: ${escapeHtml(describeScheduleCadence(config))}<br/>
                Sent to room owner &amp; selected digest recipients via FolioRoom.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject,
    preheader,
    periodLabel,
    generatedAtLabel,
    totalVisits,
    totalViews,
    activeStakeholders,
    approvedFiles,
    inReviewFiles,
    changesFiles,
    totalDeliverables: deliverableFiles.length,
    recentEventsCount: recentEvents.length,
    topViewedFiles,
    stakeholderRows,
    signoffHighlights,
    openNotes,
    milestoneRows,
    html,
    plainText: lines.join('\n'),
  };
}
