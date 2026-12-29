import { SAVED_CATEGORIES } from './categories';
import { getAllItems, getAllScreenshots, putItem, putScreenshot } from './db';
import type { SavedCategory, SavedItem, ScreenshotRecord } from './types';
import { readFileAsDataUrl, dataUrlToBlob, uid } from './utils';

export const BACKUP_APP = 'postvault';
export const BACKUP_VERSION = 1;

export interface BackupScreenshot {
  info: Omit<ScreenshotRecord, 'blob'>;
  dataUrl: string;
}

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  items: SavedItem[];
  screenshots: Record<string, BackupScreenshot>;
}

/** Bundle every saved item and screenshot into a single portable JSON document. */
export async function buildBackup(): Promise<BackupFile> {
  const [items, screenshots] = await Promise.all([getAllItems(), getAllScreenshots()]);
  const out: Record<string, BackupScreenshot> = {};
  for (const record of screenshots) {
    const { blob, ...info } = record;
    let dataUrl = '';
    try {
      dataUrl = await readFileAsDataUrl(blob);
    } catch {
      // Skip unreadable screenshots rather than failing the whole export.
      continue;
    }
    out[record.id] = { info, dataUrl };
  }
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    items: items.map((item) => out[item.id] ? item : { ...item, hasScreenshot: false, screenshot: undefined }),
    screenshots: out,
  };
}

export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `postvault-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Coerce an imported object into a complete SavedItem, filling in defaults for older/partial backups. */
export function sanitizeImportedItem(raw: unknown): SavedItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const url = asString(source.url).trim();
  if (!url) return null;
  const now = Date.now();
  const authorRaw = (source.author && typeof source.author === 'object' ? source.author : {}) as Record<string, unknown>;
  const kind = source.kind === 'article' || source.kind === 'page' || source.kind === 'post' ? source.kind : 'post';
  const savedAt = asNumber(source.savedAt, now);
  const ocrRaw = (source.ocr && typeof source.ocr === 'object' ? source.ocr : {}) as Record<string, unknown>;
  const aiRaw = (source.ai && typeof source.ai === 'object' ? source.ai : {}) as Record<string, unknown>;
  const taskRaw = source.task && typeof source.task === 'object' ? (source.task as Record<string, unknown>) : null;
  const manualTags = Array.isArray(source.manualTags) ? source.manualTags.filter((t): t is string => typeof t === 'string') : [];
  const autoTags = Array.isArray(source.autoTags) ? (source.autoTags as SavedItem['autoTags']) : [];
  const aiTags = Array.isArray(source.aiTags) ? (source.aiTags as SavedItem['aiTags']) : [];
  const dismissedTags = Array.isArray(source.dismissedTags) ? source.dismissedTags.filter((t): t is string => typeof t === 'string') : [];
  const links = Array.isArray(source.links) ? source.links.filter((link): link is string => typeof link === 'string') : [];
  const categoryOverridesRaw = source.categoryOverrides && typeof source.categoryOverrides === 'object'
    ? (source.categoryOverrides as Record<string, unknown>)
    : {};
  const validCategories = (value: unknown): SavedCategory[] =>
    Array.isArray(value) ? SAVED_CATEGORIES.filter((category) => value.includes(category)) : [];

  const item: SavedItem = {
    id: asString(source.id) || uid(),
    kind,
    source: 'linkedin',
    url,
    postUrn: typeof source.postUrn === 'string' ? source.postUrn : undefined,
    links,
    author: {
      name: asString(authorRaw.name) || 'LinkedIn',
      headline: typeof authorRaw.headline === 'string' ? authorRaw.headline : undefined,
      profileUrl: typeof authorRaw.profileUrl === 'string' ? authorRaw.profileUrl : undefined,
      country: typeof authorRaw.country === 'string' ? authorRaw.country.slice(0, 80) : undefined,
      avatarDataUrl:
        typeof authorRaw.avatarDataUrl === 'string' &&
        /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(authorRaw.avatarDataUrl) &&
        authorRaw.avatarDataUrl.length <= 120_000
          ? authorRaw.avatarDataUrl
          : undefined,
    },
    text: asString(source.text),
    pageTitle: typeof source.pageTitle === 'string' ? source.pageTitle : undefined,
    savedAt,
    createdAt: asNumber(source.createdAt, savedAt),
    updatedAt: asNumber(source.updatedAt, savedAt),
    note: asString(source.note),
    comment: asString(source.comment),
    manualTags,
    categories: validCategories(source.categories),
    categoryOverrides: {
      include: validCategories(categoryOverridesRaw.include),
      exclude: validCategories(categoryOverridesRaw.exclude),
    },
    autoTags,
    aiTags,
    dismissedTags,
    hasScreenshot: Boolean(source.hasScreenshot),
    screenshot: source.screenshot && typeof source.screenshot === 'object' ? (source.screenshot as SavedItem['screenshot']) : undefined,
    ocr: {
      status: ocrRaw.status === 'pending' || ocrRaw.status === 'processing' || ocrRaw.status === 'done' || ocrRaw.status === 'error' || ocrRaw.status === 'skipped' ? (ocrRaw.status as SavedItem['ocr']['status']) : 'skipped',
      text: asString(ocrRaw.text),
      confidence: typeof ocrRaw.confidence === 'number' ? ocrRaw.confidence : undefined,
      processedAt: typeof ocrRaw.processedAt === 'number' ? ocrRaw.processedAt : undefined,
      error: typeof ocrRaw.error === 'string' ? ocrRaw.error : undefined,
      engine: typeof ocrRaw.engine === 'string' ? ocrRaw.engine : undefined,
    },
    ai: {
      status: aiRaw.status === 'processing' || aiRaw.status === 'done' || aiRaw.status === 'error' || aiRaw.status === 'disabled' || aiRaw.status === 'idle' ? (aiRaw.status as SavedItem['ai']['status']) : 'idle',
      summary: typeof aiRaw.summary === 'string' ? aiRaw.summary : undefined,
      model: typeof aiRaw.model === 'string' ? aiRaw.model : undefined,
      error: typeof aiRaw.error === 'string' ? aiRaw.error : undefined,
      processedAt: typeof aiRaw.processedAt === 'number' ? aiRaw.processedAt : undefined,
    },
    task: taskRaw && typeof taskRaw.title === 'string' && taskRaw.title.trim()
      ? {
          title: taskRaw.title.trim(),
          dueAt: typeof taskRaw.dueAt === 'number' ? taskRaw.dueAt : null,
          done: Boolean(taskRaw.done),
          completedAt: typeof taskRaw.completedAt === 'number' ? taskRaw.completedAt : null,
        }
      : undefined,
    reminderAt: typeof source.reminderAt === 'number' ? source.reminderAt : null,
    reminderNotifiedAt: typeof source.reminderNotifiedAt === 'number' ? source.reminderNotifiedAt : null,
    isDemo: source.isDemo === true ? true : undefined,
  };
  return item;
}

export interface ImportResult {
  items: number;
  screenshots: number;
}

/** Import a backup produced by buildBackup(). Existing items with the same id are replaced. */
export async function importBackupText(text: string): Promise<ImportResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('That file isn’t a PostVault backup.');
  const doc = parsed as Record<string, unknown>;
  if (doc.app !== BACKUP_APP || !Array.isArray(doc.items)) {
    throw new Error('That file isn’t a PostVault backup.');
  }

  const shotsRaw = (doc.screenshots && typeof doc.screenshots === 'object' ? doc.screenshots : {}) as Record<string, unknown>;
  const parsedShots = new Map<string, ScreenshotRecord>();
  for (const [id, value] of Object.entries(shotsRaw)) {
    if (!value || typeof value !== 'object') continue;
    const entry = value as Record<string, unknown>;
    const dataUrl = typeof entry.dataUrl === 'string' ? entry.dataUrl : '';
    const info = (entry.info && typeof entry.info === 'object' ? entry.info : {}) as Record<string, unknown>;
    if (!dataUrl.startsWith('data:image/')) continue;
    try {
      const blob = dataUrlToBlob(dataUrl);
      parsedShots.set(id, {
        id,
        width: asNumber(info.width, 0),
        height: asNumber(info.height, 0),
        mime: typeof info.mime === 'string' ? info.mime : blob.type || 'image/jpeg',
        bytes: asNumber(info.bytes, blob.size),
        brightness: typeof info.brightness === 'number' ? info.brightness : undefined,
        palette: Array.isArray(info.palette) ? info.palette.filter((c): c is string => typeof c === 'string') : undefined,
        capturedAt: asNumber(info.capturedAt, Date.now()),
        blob,
      });
    } catch {
      // Ignore malformed screenshots; the item is still imported.
    }
  }

  let items = 0;
  let screenshots = 0;
  for (const raw of doc.items as unknown[]) {
    const item = sanitizeImportedItem(raw);
    if (!item) continue;
    const shot = parsedShots.get(item.id);
    if (shot) {
      await putScreenshot(shot);
      screenshots += 1;
      if (!item.screenshot) {
        const { blob: _blob, ...info } = shot;
        item.screenshot = info;
      }
    }
    await putItem(item);
    items += 1;
  }
  return { items, screenshots };
}
