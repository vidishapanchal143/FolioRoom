import type { DriveItem, DrivePermission, DriveRevision, FolderTreeNode } from '../types';
import { classifyMimeType } from './classify';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FILE_FIELDS =
  'id,name,mimeType,size,modifiedTime,thumbnailLink,iconLink,webViewLink,webContentLink,description,parents,owners(displayName,emailAddress,photoLink)';

export const GOOGLE_FILE_MIMES = {
  doc: 'application/vnd.google-apps.document',
  sheet: 'application/vnd.google-apps.spreadsheet',
  slide: 'application/vnd.google-apps.presentation',
} as const;

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please sign in again to continue.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DriveAccessDeniedError extends Error {
  constructor(
    message = 'You do not currently have Google Drive permission to view this folder. Ask the room owner to share the folder with your Google account.'
  ) {
    super(message);
    this.name = 'DriveAccessDeniedError';
  }
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

interface RawDriveFile {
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
  owners?: { displayName?: string; emailAddress?: string; photoLink?: string }[];
}

function escapeDriveQuery(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function mapDriveFile(raw: RawDriveFile): DriveItem {
  const { category, defaultPhase } = classifyMimeType(raw.mimeType, raw.name);
  return {
    id: raw.id,
    name: raw.name,
    mimeType: raw.mimeType,
    size: raw.size,
    modifiedTime: raw.modifiedTime,
    thumbnailLink: raw.thumbnailLink,
    iconLink: raw.iconLink,
    webViewLink: raw.webViewLink,
    webContentLink: raw.webContentLink,
    description: raw.description,
    parents: raw.parents,
    owners: raw.owners,
    category,
    defaultPhase,
  };
}

async function driveFetch<T>(
  url: string,
  token: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError();
  }

  if (res.status === 403 || res.status === 404) {
    let detail = '';
    try {
      const payload = await res.json();
      detail = payload?.error?.message ?? '';
    } catch {
      // ignore
    }
    if (
      res.status === 403 &&
      /permission|insufficient|access|forbidden/i.test(detail)
    ) {
      throw new DriveAccessDeniedError();
    }
    throw new DriveApiError(
      detail || `Google Drive request failed (${res.status}).`,
      res.status
    );
  }

  if (!res.ok) {
    let detail = `Google Drive request failed (${res.status}).`;
    try {
      const payload = await res.json();
      if (payload?.error?.message) {
        detail = payload.error.message;
      }
    } catch {
      // ignore
    }
    throw new DriveApiError(detail, res.status);
  }

  if (res.status === 204) {
    return {} as T;
  }

  return (await res.json()) as T;
}

export async function listFolderContents(
  token: string,
  folderId: string
): Promise<DriveItem[]> {
  const safeId = escapeDriveQuery(folderId);
  const query = `'${safeId}' in parents and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    pageSize: '100',
    orderBy: 'folder,name_natural',
    fields: `files(${FILE_FIELDS})`,
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch<{ files?: RawDriveFile[] }>(
    `${DRIVE_API}/files?${params.toString()}`,
    token
  );
  return (data.files ?? []).map(mapDriveFile);
}

export async function listImagesInRoom(
  token: string,
  rootFolderId: string
): Promise<DriveItem[]> {
  const safeId = escapeDriveQuery(rootFolderId);
  const query = `'${safeId}' in parents and mimeType contains 'image/' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    pageSize: '40',
    orderBy: 'modifiedTime desc',
    fields: `files(${FILE_FIELDS})`,
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const data = await driveFetch<{ files?: RawDriveFile[] }>(
    `${DRIVE_API}/files?${params.toString()}`,
    token
  );
  return (data.files ?? []).map(mapDriveFile);
}

export async function getFileMetaById(
  token: string,
  fileId: string
): Promise<DriveItem> {
  const params = new URLSearchParams({
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });
  const raw = await driveFetch<RawDriveFile>(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    token
  );
  return mapDriveFile(raw);
}

export async function listSubfolders(
  token: string,
  parentId: string
): Promise<FolderTreeNode[]> {
  const safeId = escapeDriveQuery(parentId);
  const query = `'${safeId}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    pageSize: '100',
    orderBy: 'name_natural',
    fields: 'files(id,name)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const data = await driveFetch<{ files?: { id: string; name: string }[] }>(
    `${DRIVE_API}/files?${params.toString()}`,
    token
  );
  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    loaded: false,
    children: [],
  }));
}

export async function browseFolders(
  token: string,
  options: { parentId?: string; searchQuery?: string }
): Promise<DriveItem[]> {
  const parts: string[] = [`mimeType = '${FOLDER_MIME}'`, 'trashed = false'];
  const trimmed = options.searchQuery?.trim();
  if (trimmed) {
    parts.push(`name contains '${escapeDriveQuery(trimmed)}'`);
  } else if (options.parentId) {
    parts.push(`'${escapeDriveQuery(options.parentId)}' in parents`);
  } else {
    parts.push(`'root' in parents`);
  }

  const params = new URLSearchParams({
    q: parts.join(' and '),
    pageSize: '60',
    orderBy: 'name_natural',
    fields: `files(${FILE_FIELDS})`,
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch<{ files?: RawDriveFile[] }>(
    `${DRIVE_API}/files?${params.toString()}`,
    token
  );
  return (data.files ?? []).map(mapDriveFile);
}

async function collectDescendantFolderIds(
  token: string,
  rootFolderId: string
): Promise<string[]> {
  const visited = new Set<string>([rootFolderId]);
  const frontier: string[] = [rootFolderId];
  let depth = 0;

  while (frontier.length > 0 && depth < 3 && visited.size < 40) {
    const batch = frontier.splice(0, 8);
    const results = await Promise.all(
      batch.map((id) => listSubfolders(token, id).catch(() => []))
    );
    for (const folders of results) {
      for (const folder of folders) {
        if (!visited.has(folder.id) && visited.size < 40) {
          visited.add(folder.id);
          frontier.push(folder.id);
        }
      }
    }
    depth += 1;
  }

  return Array.from(visited);
}

/**
 * Searches inside a deal-room's descendant folders by filename OR full-text content
 * inside Google Docs, Slides, Sheets, PDFs, and text documents.
 */
export async function searchInsideRoom(
  token: string,
  rootFolderId: string,
  searchQuery: string,
  mode: 'name' | 'fullText' = 'name'
): Promise<DriveItem[]> {
  const trimmed = searchQuery.trim();
  if (!trimmed) return listFolderContents(token, rootFolderId);

  const folderIds = await collectDescendantFolderIds(token, rootFolderId);
  const parentClause = folderIds
    .map((id) => `'${escapeDriveQuery(id)}' in parents`)
    .join(' or ');

  const safeQuery = escapeDriveQuery(trimmed);
  const matchClause =
    mode === 'fullText'
      ? `(fullText contains '${safeQuery}' or name contains '${safeQuery}')`
      : `name contains '${safeQuery}'`;

  const query = `(${parentClause}) and ${matchClause} and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    pageSize: '100',
    orderBy: 'folder,modifiedTime desc',
    fields: `files(${FILE_FIELDS})`,
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch<{ files?: RawDriveFile[] }>(
    `${DRIVE_API}/files?${params.toString()}`,
    token
  );
  return (data.files ?? []).map(mapDriveFile);
}

/**
 * Lists non-folder deliverables across a room's root folder and descendant subfolders
 * (bounded to 40 folders / depth 3) for cross-folder milestone linking.
 */
export async function listAllRoomFiles(
  token: string,
  rootFolderId: string
): Promise<DriveItem[]> {
  const folderIds = await collectDescendantFolderIds(token, rootFolderId);
  const parentClause = folderIds
    .map((id) => `'${escapeDriveQuery(id)}' in parents`)
    .join(' or ');
  const query = `(${parentClause}) and mimeType != '${FOLDER_MIME}' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    pageSize: '200',
    orderBy: 'modifiedTime desc',
    fields: `files(${FILE_FIELDS})`,
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const data = await driveFetch<{ files?: RawDriveFile[] }>(
    `${DRIVE_API}/files?${params.toString()}`,
    token
  );
  return (data.files ?? []).map(mapDriveFile);
}

export async function createDriveFolder(
  token: string,
  name: string,
  parentId: string
): Promise<DriveItem> {
  const params = new URLSearchParams({
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });
  const data = await driveFetch<RawDriveFile>(
    `${DRIVE_API}/files?${params.toString()}`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        mimeType: FOLDER_MIME,
        parents: [parentId],
      }),
    }
  );
  return mapDriveFile(data);
}

export async function createGoogleWorkspaceFile(
  token: string,
  name: string,
  kind: 'doc' | 'sheet' | 'slide',
  parentId: string
): Promise<DriveItem> {
  const params = new URLSearchParams({
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });
  const data = await driveFetch<RawDriveFile>(
    `${DRIVE_API}/files?${params.toString()}`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        mimeType: GOOGLE_FILE_MIMES[kind],
        parents: [parentId],
      }),
    }
  );
  return mapDriveFile(data);
}

export function uploadDriveFile(
  token: string,
  file: File,
  parentId: string,
  onProgress?: (percent: number) => void
): Promise<DriveItem> {
  return new Promise((resolve, reject) => {
    const metadata = {
      name: file.name,
      parents: [parentId],
    };

    const boundary = `folioroom_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const encoder = new TextEncoder();
    const preamble = encoder.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        metadata
      )}\r\n--${boundary}\r\nContent-Type: ${
        file.type || 'application/octet-stream'
      }\r\n\r\n`
    );
    const epilogue = encoder.encode(`\r\n--${boundary}--`);
    const multipartBody = new Blob([preamble, file, epilogue], {
      type: `multipart/related; boundary=${boundary}`,
    });

    const params = new URLSearchParams({
      uploadType: 'multipart',
      fields: FILE_FIELDS,
      supportsAllDrives: 'true',
    });

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${DRIVE_UPLOAD_API}/files?${params.toString()}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', `multipart/related; boundary=${boundary}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new DriveAuthError());
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as RawDriveFile;
          resolve(mapDriveFile(parsed));
        } catch {
          reject(new Error('Upload succeeded, but the response could not be parsed.'));
        }
        return;
      }
      let message = `Upload failed (${xhr.status}).`;
      try {
        const parsed = JSON.parse(xhr.responseText);
        if (parsed?.error?.message) message = parsed.error.message;
      } catch {
        // ignore
      }
      reject(new DriveApiError(message, xhr.status));
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading file to Google Drive.'));
    };

    xhr.send(multipartBody);
  });
}

export async function renameDriveItem(
  token: string,
  fileId: string,
  newName: string
): Promise<DriveItem> {
  const params = new URLSearchParams({
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });
  const data = await driveFetch<RawDriveFile>(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
  return mapDriveFile(data);
}

export async function moveDriveItem(
  token: string,
  fileId: string,
  oldParentId: string | undefined,
  newParentId: string
): Promise<DriveItem> {
  const params = new URLSearchParams({
    fields: FILE_FIELDS,
    addParents: newParentId,
    supportsAllDrives: 'true',
  });
  if (oldParentId) {
    params.set('removeParents', oldParentId);
  }
  const data = await driveFetch<RawDriveFile>(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }
  );
  return mapDriveFile(data);
}

export async function trashDriveItem(token: string, fileId: string): Promise<void> {
  const params = new URLSearchParams({
    supportsAllDrives: 'true',
  });
  await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

// ---------------- Drive Permissions Management ----------------

export async function listDrivePermissions(
  token: string,
  fileId: string
): Promise<DrivePermission[]> {
  const params = new URLSearchParams({
    fields: 'permissions(id,emailAddress,displayName,role,type)',
    supportsAllDrives: 'true',
  });
  const data = await driveFetch<{ permissions?: DrivePermission[] }>(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?${params.toString()}`,
    token
  );
  return data.permissions ?? [];
}

export async function shareDriveFolderWithEmail(
  token: string,
  folderId: string,
  email: string,
  role: 'reader' | 'commenter' | 'writer'
): Promise<DrivePermission> {
  const params = new URLSearchParams({
    fields: 'id,emailAddress,displayName,role,type',
    sendNotificationEmail: 'true',
    supportsAllDrives: 'true',
  });
  return driveFetch<DrivePermission>(
    `${DRIVE_API}/files/${encodeURIComponent(folderId)}/permissions?${params.toString()}`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'user',
        role,
        emailAddress: email.trim().toLowerCase(),
      }),
    }
  );
}

export async function deleteDrivePermission(
  token: string,
  folderId: string,
  permissionId: string
): Promise<void> {
  const params = new URLSearchParams({
    supportsAllDrives: 'true',
  });
  await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(folderId)}/permissions/${encodeURIComponent(
      permissionId
    )}?${params.toString()}`,
    token,
    {
      method: 'DELETE',
    }
  );
}

export async function listFileRevisions(
  token: string,
  fileId: string
): Promise<DriveRevision[]> {
  const params = new URLSearchParams({
    fields:
      'revisions(id,modifiedTime,lastModifyingUser(displayName,emailAddress),size,keepForever,originalFilename,mimeType,published,exportLinks)',
    pageSize: '50',
    supportsAllDrives: 'true',
  });
  const data = await driveFetch<{ revisions?: DriveRevision[] }>(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}/revisions?${params.toString()}`,
    token
  );
  const revisions = data.revisions ?? [];
  // Return newest first
  return [...revisions].sort(
    (a, b) =>
      new Date(b.modifiedTime ?? 0).getTime() - new Date(a.modifiedTime ?? 0).getTime()
  );
}

export async function downloadDriveRevision(
  token: string,
  fileId: string,
  revisionId: string,
  downloadName: string
): Promise<void> {
  const url = `${DRIVE_API}/files/${encodeURIComponent(
    fileId
  )}/revisions/${encodeURIComponent(revisionId)}?alt=media`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new DriveAuthError();
  if (res.status === 403 || res.status === 404) {
    throw new Error('This revision cannot be downloaded with your current Drive permissions.');
  }
  if (!res.ok) {
    throw new Error(`Could not download revision (${res.status}).`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = downloadName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'xml',
  'html',
  'htm',
  'css',
  'scss',
  'js',
  'jsx',
  'mjs',
  'ts',
  'tsx',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'c',
  'cpp',
  'h',
  'sh',
  'yaml',
  'yml',
  'toml',
  'ini',
  'sql',
  'svg',
  'log',
]);

export function isRevisionTextDiffable(
  file: Pick<DriveItem, 'name' | 'mimeType'>,
  revision?: Pick<DriveRevision, 'mimeType' | 'exportLinks' | 'originalFilename'>
): boolean {
  const exportLinks = revision?.exportLinks;
  if (
    exportLinks &&
    (exportLinks['text/plain'] ||
      exportLinks['text/csv'] ||
      exportLinks['text/tab-separated-values'])
  ) {
    return true;
  }
  const mime = (revision?.mimeType || file.mimeType || '').toLowerCase();
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/x-javascript' ||
    mime === 'application/typescript' ||
    mime === 'application/x-yaml' ||
    mime === 'image/svg+xml'
  ) {
    return true;
  }
  const name = (revision?.originalFilename || file.name || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() ?? '' : '';
  return TEXT_EXTENSIONS.has(ext);
}

const MAX_DIFF_TEXT_BYTES = 350_000;

export async function fetchDriveRevisionText(
  token: string,
  file: Pick<DriveItem, 'id' | 'name' | 'mimeType'>,
  revision: DriveRevision
): Promise<{ text: string; truncated: boolean; sourceLabel: string }> {
  const exportUrl =
    revision.exportLinks?.['text/plain'] ||
    revision.exportLinks?.['text/csv'] ||
    revision.exportLinks?.['text/tab-separated-values'];

  const isExport = Boolean(exportUrl);
  const url = exportUrl
    ? exportUrl
    : `${DRIVE_API}/files/${encodeURIComponent(
        file.id
      )}/revisions/${encodeURIComponent(revision.id)}?alt=media`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new DriveAuthError();
  if (res.status === 403 || res.status === 404) {
    throw new Error(
      'Unable to read this revision’s content with your current Google Drive permissions.'
    );
  }
  if (!res.ok) {
    throw new Error(`Could not load revision text (${res.status}).`);
  }
  const raw = await res.text();
  if (raw.length > MAX_DIFF_TEXT_BYTES) {
    return {
      text: raw.slice(0, MAX_DIFF_TEXT_BYTES),
      truncated: true,
      sourceLabel: isExport ? 'Plain-text export' : 'Raw file content',
    };
  }
  return {
    text: raw,
    truncated: false,
    sourceLabel: isExport ? 'Plain-text export' : 'Raw file content',
  };
}

export function getDriveImagePreviewUrl(fileId: string): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`;
}

export type RevisionVisualKind = 'image' | 'pdf';

const IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'svg',
  'bmp',
  'avif',
  'ico',
  'tif',
  'tiff',
]);

export function getRevisionVisualKind(
  file: Pick<DriveItem, 'name' | 'mimeType'>,
  revision?: Pick<DriveRevision, 'mimeType' | 'exportLinks' | 'originalFilename'>
): RevisionVisualKind | null {
  const mime = (revision?.mimeType || file.mimeType || '').toLowerCase();
  const name = (revision?.originalFilename || file.name || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() ?? '' : '';

  if (mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    mime === GOOGLE_FILE_MIMES.doc ||
    mime === GOOGLE_FILE_MIMES.slide ||
    mime === GOOGLE_FILE_MIMES.sheet ||
    Boolean(revision?.exportLinks?.['application/pdf'])
  ) {
    return 'pdf';
  }
  return null;
}

export function isRevisionVisuallyComparable(
  file: Pick<DriveItem, 'name' | 'mimeType'>,
  revisions: Pick<DriveRevision, 'mimeType' | 'exportLinks' | 'originalFilename'>[]
): boolean {
  if (revisions.length < 2) return false;
  const kind = getRevisionVisualKind(file, revisions[0]) ?? getRevisionVisualKind(file);
  if (!kind) return false;
  const isWorkspace = file.mimeType.startsWith('application/vnd.google-apps.');
  if (!isWorkspace) return true;
  // For Google Workspace files, require at least one revision with a PDF export link
  return revisions.some((r) => Boolean(r.exportLinks?.['application/pdf']));
}

const MAX_VISUAL_REVISION_BYTES = 25 * 1024 * 1024; // 25 MB safety cap

export async function fetchDriveRevisionVisual(
  token: string,
  file: Pick<DriveItem, 'id' | 'name' | 'mimeType'>,
  revision: DriveRevision,
  signal?: AbortSignal
): Promise<{
  objectUrl: string;
  kind: RevisionVisualKind;
  sourceLabel: string;
  sizeBytes: number;
}> {
  const isWorkspace = file.mimeType.startsWith('application/vnd.google-apps.');
  const pdfExportUrl = revision.exportLinks?.['application/pdf'];

  if (isWorkspace && !pdfExportUrl) {
    throw new Error(
      'Google Drive did not provide a PDF snapshot for this revision.'
    );
  }

  const kind: RevisionVisualKind = isWorkspace
    ? 'pdf'
    : getRevisionVisualKind(file, revision) ?? 'pdf';

  const url =
    isWorkspace && pdfExportUrl
      ? pdfExportUrl
      : `${DRIVE_API}/files/${encodeURIComponent(
          file.id
        )}/revisions/${encodeURIComponent(revision.id)}?alt=media`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });

  if (res.status === 401) throw new DriveAuthError();
  if (res.status === 403 || res.status === 404) {
    throw new Error(
      'This revision cannot be previewed with your current Google Drive permissions.'
    );
  }
  if (!res.ok) {
    throw new Error(`Could not load visual revision (${res.status}).`);
  }

  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_VISUAL_REVISION_BYTES) {
      throw new Error('This revision exceeds the 25 MB inline preview limit.');
    }
  }

  const rawBlob = await res.blob();
  if (rawBlob.size > MAX_VISUAL_REVISION_BYTES) {
    throw new Error('This revision exceeds the 25 MB inline preview limit.');
  }

  const targetMime =
    kind === 'pdf'
      ? 'application/pdf'
      : rawBlob.type || revision.mimeType || file.mimeType || 'image/png';
  const typedBlob =
    rawBlob.type === targetMime ? rawBlob : new Blob([rawBlob], { type: targetMime });

  return {
    objectUrl: URL.createObjectURL(typedBlob),
    kind,
    sourceLabel: isWorkspace
      ? 'Workspace PDF snapshot'
      : kind === 'pdf'
        ? 'PDF revision'
        : 'Original image revision',
    sizeBytes: typedBlob.size,
  };
}

export function uploadDriveFileVersion(
  token: string,
  fileId: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<DriveItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(
      fileId
    )}?uploadType=media&fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`;
    xhr.open('PATCH', url);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading a new version to Google Drive.'));
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new DriveAuthError());
        return;
      }
      if (xhr.status === 403 || xhr.status === 404) {
        reject(
          new DriveAccessDeniedError(
            'You do not have permission to upload a new version of this file in Google Drive.'
          )
        );
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        let message = `Could not upload new version (${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.error?.message) message = parsed.error.message;
        } catch {
          // ignore
        }
        reject(new DriveApiError(message, xhr.status));
        return;
      }
      try {
        const raw = JSON.parse(xhr.responseText) as RawDriveFile;
        resolve(mapDriveFile(raw));
      } catch {
        reject(new Error('Received an unexpected response from Google Drive.'));
      }
    };

    xhr.send(file);
  });
}

export async function downloadDriveFile(
  token: string,
  fileId: string,
  fileName: string
): Promise<void> {
  const url = `${DRIVE_API}/files/${encodeURIComponent(
    fileId
  )}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new DriveAuthError();
  if (res.status === 403 || res.status === 404) {
    throw new Error('This file cannot be downloaded with your current Drive permissions.');
  }
  if (!res.ok) {
    throw new Error(`Could not download file (${res.status}).`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

export async function countItemsInFolders(
  token: string,
  folderIds: string[]
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  if (folderIds.length === 0) return counts;
  const uniqueIds = Array.from(new Set(folderIds.filter(Boolean)));
  for (const id of uniqueIds) counts[id] = 0;

  const CHUNK_SIZE = 20;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const parentQuery = chunk
      .map((id) => `'${escapeDriveQuery(id)}' in parents`)
      .join(' or ');
    const q = `(${parentQuery}) and trashed = false`;
    let pageToken: string | undefined;
    let guard = 0;
    do {
      const params = new URLSearchParams({
        q,
        fields: 'nextPageToken,files(id,parents)',
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const data = await driveFetch<{
        nextPageToken?: string;
        files?: Array<{ id: string; parents?: string[] }>;
      }>(`${DRIVE_API}/files?${params.toString()}`, token);
      for (const f of data.files ?? []) {
        for (const p of f.parents ?? []) {
          if (p in counts) {
            counts[p] += 1;
          }
        }
      }
      pageToken = data.nextPageToken;
      guard += 1;
    } while (pageToken && guard < 3);
  }
  return counts;
}

