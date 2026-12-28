/**
 * Google Drive sync for PostVault (`PostVault/` + `PostVault/Screenshots/`).
 *
 * Uses `chrome.identity.launchWebAuthFlow` with `prompt=select_account` so the
 * owner can choose which Google Drive account to back up to or restore from.
 * Local IndexedDB always remains the fast offline cache.
 */

import { getAllItems, getAllScreenshots, putItem, putScreenshot } from './db';
import type { SavedItem, ScreenshotRecord } from './types';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_ROOT_FOLDER = 'PostVault';
export const DRIVE_SCREENSHOTS_FOLDER = 'Screenshots';
export const DRIVE_DB_FILENAME = 'postvault-db.json';

/**
 * Build a Google OAuth 2.0 implicit auth URL with `prompt=select_account`
 * so the owner can choose between their Google accounts on every sync/restore.
 */
export function buildGoogleDriveAuthUrl(clientId: string, redirectUri: string): string {
  const params = new URLSearchParams({
    client_id: clientId.trim(),
    redirect_uri: redirectUri,
    response_type: 'token',
    scope: DRIVE_SCOPE,
    prompt: 'select_account',
    include_granted_scopes: 'true',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

/** Extract the OAuth access_token from the launchWebAuthFlow redirect URL hash. */
export function extractAccessTokenFromRedirect(redirectUrl: string | undefined): string {
  if (!redirectUrl) return '';
  const hashIndex = redirectUrl.indexOf('#');
  if (hashIndex < 0) return '';
  const params = new URLSearchParams(redirectUrl.slice(hashIndex + 1));
  return (params.get('access_token') ?? '').trim();
}

/** Return the Chrome extension OAuth redirect URI for Google Cloud Console setup. */
export function getDriveRedirectUri(): string {
  try {
    return chrome.identity?.getRedirectURL?.() ?? '';
  } catch {
    return '';
  }
}

/** Launch Google's account chooser and return an OAuth access token. */
export async function authenticateGoogleDrive(clientId: string): Promise<string> {
  const cleanId = clientId.trim();
  if (!cleanId) throw new Error('Enter your Google OAuth Client ID first.');
  if (!chrome.identity?.launchWebAuthFlow) {
    throw new Error('Chrome identity API is unavailable. Reload the extension.');
  }
  const redirectUri = getDriveRedirectUri();
  const authUrl = buildGoogleDriveAuthUrl(cleanId, redirectUri);
  const responseUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl,
    interactive: true,
  });
  const token = extractAccessTokenFromRedirect(responseUrl);
  if (!token) throw new Error('Google sign-in did not return an access token.');
  return token;
}

async function driveJson<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Google Drive API error (${resp.status}): ${body.slice(0, 160)}`);
  }
  return (await resp.json()) as T;
}

async function findOrCreateFolder(token: string, name: string, parentId?: string): Promise<string> {
  const escaped = name.replace(/'/g, "\\'");
  const parentClause = parentId ? ` and '${parentId}' in parents` : ` and 'root' in parents`;
  const q = `mimeType='application/vnd.google-apps.folder' and name='${escaped}' and trashed=false${parentClause}`;
  const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`;
  const existing = await driveJson<{ files?: Array<{ id: string }> }>(token, listUrl);
  if (existing.files?.[0]?.id) return existing.files[0].id;

  const created = await driveJson<{ id: string }>(token, 'https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  return created.id;
}

/** Ensure `PostVault/` and `PostVault/Screenshots/` exist in Google Drive. */
export async function ensureDriveFolders(token: string): Promise<{ rootId: string; screenshotsId: string }> {
  const rootId = await findOrCreateFolder(token, DRIVE_ROOT_FOLDER);
  const screenshotsId = await findOrCreateFolder(token, DRIVE_SCREENSHOTS_FOLDER, rootId);
  return { rootId, screenshotsId };
}

async function listFilesInFolder(token: string, folderId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let pageToken = '';
  do {
    const q = `'${folderId}' in parents and trashed=false`;
    const url =
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=nextPageToken,files(id,name)&pageSize=100` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const page = await driveJson<{ files?: Array<{ id: string; name: string }>; nextPageToken?: string }>(token, url);
    for (const file of page.files ?? []) {
      if (file.name && file.id) map.set(file.name, file.id);
    }
    pageToken = page.nextPageToken ?? '';
  } while (pageToken);
  return map;
}

async function uploadFileMultipart(
  token: string,
  options: { name: string; parentId: string; mimeType: string; blob: Blob; existingFileId?: string },
): Promise<string> {
  const metadata = options.existingFileId
    ? { name: options.name, mimeType: options.mimeType }
    : { name: options.name, mimeType: options.mimeType, parents: [options.parentId] };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', options.blob);

  const url = options.existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(options.existingFileId)}?uploadType=multipart&fields=id`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
  const method = options.existingFileId ? 'PATCH' : 'POST';
  const result = await driveJson<{ id: string }>(token, url, { method, body: form });
  return result.id;
}

export function screenshotFileName(id: string, mime: string): string {
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  return `${id}.${ext}`;
}

export interface DriveSyncResult {
  itemsSynced: number;
  screenshotsUploaded: number;
  screenshotsSkipped: number;
}

/**
 * Sync the entire local IndexedDB library to Google Drive:
 * - `PostVault/postvault-db.json` (all saved items & metadata)
 * - `PostVault/Screenshots/<id>.jpg` (individual screenshot files, skipping already-uploaded)
 */
export async function syncLibraryToGoogleDrive(token: string): Promise<DriveSyncResult> {
  const { rootId, screenshotsId } = await ensureDriveFolders(token);
  const [items, screenshots, rootFiles, existingShots] = await Promise.all([
    getAllItems(),
    getAllScreenshots(),
    listFilesInFolder(token, rootId),
    listFilesInFolder(token, screenshotsId),
  ]);

  const dbPayload = JSON.stringify({ version: 1, exportedAt: Date.now(), items }, null, 2);
  await uploadFileMultipart(token, {
    name: DRIVE_DB_FILENAME,
    parentId: rootId,
    mimeType: 'application/json',
    blob: new Blob([dbPayload], { type: 'application/json' }),
    existingFileId: rootFiles.get(DRIVE_DB_FILENAME),
  });

  let screenshotsUploaded = 0;
  let screenshotsSkipped = 0;
  for (const shot of screenshots) {
    const fileName = screenshotFileName(shot.id, shot.mime);
    if (existingShots.has(fileName)) {
      screenshotsSkipped += 1;
      continue;
    }
    await uploadFileMultipart(token, {
      name: fileName,
      parentId: screenshotsId,
      mimeType: shot.mime || 'image/jpeg',
      blob: shot.blob,
    });
    screenshotsUploaded += 1;
  }

  return { itemsSynced: items.length, screenshotsUploaded, screenshotsSkipped };
}

export interface DriveRestoreResult {
  itemsRestored: number;
  screenshotsRestored: number;
}

/**
 * Restore `PostVault/postvault-db.json` and individual screenshots from
 * `PostVault/Screenshots/` into local IndexedDB.
 */
export async function restoreLibraryFromGoogleDrive(token: string): Promise<DriveRestoreResult> {
  const { rootId, screenshotsId } = await ensureDriveFolders(token);
  const [rootFiles, shotFiles] = await Promise.all([
    listFilesInFolder(token, rootId),
    listFilesInFolder(token, screenshotsId),
  ]);
  const dbFileId = rootFiles.get(DRIVE_DB_FILENAME);
  if (!dbFileId) throw new Error(`No ${DRIVE_DB_FILENAME} found in Google Drive PostVault/ folder.`);

  const dbResp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(dbFileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!dbResp.ok) throw new Error(`Could not download ${DRIVE_DB_FILENAME} (${dbResp.status}).`);
  const parsed = (await dbResp.json()) as { items?: SavedItem[] };
  const items = Array.isArray(parsed.items) ? parsed.items : [];

  let itemsRestored = 0;
  let screenshotsRestored = 0;
  for (const item of items) {
    if (!item?.id) continue;
    await putItem(item);
    itemsRestored += 1;
    if (item.hasScreenshot && item.screenshot) {
      const fileName = screenshotFileName(item.id, item.screenshot.mime || 'image/jpeg');
      const fileId = shotFiles.get(fileName);
      if (fileId) {
        const imgResp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (imgResp.ok) {
          const blob = await imgResp.blob();
          const record: ScreenshotRecord = {
            ...item.screenshot,
            id: item.id,
            blob,
            bytes: blob.size,
            mime: blob.type || item.screenshot.mime || 'image/jpeg',
          };
          await putScreenshot(record);
          screenshotsRestored += 1;
        }
      }
    }
  }

  return { itemsRestored, screenshotsRestored };
}
