/**
 * PostVault service worker.
 *
 * Owns the background pipeline:
 *   save -> reminder alarm -> on-device OCR (offscreen Tesseract) -> local tags
 *        -> optional AI enrichment -> broadcast UI refresh.
 *
 * Screenshots, notes and items are stored in extension IndexedDB on this device.
 */

import type { OcrResponse } from './offscreen';
import { enrichWithAi } from './lib/ai';
import {
  getAllItems,
  getAllProfileSnapshots,
  getItem,
  getProfileSnapshotPdf,
  getProfileSnapshotsByUrl,
  getScreenshot,
  mutateItem,
  saveItemWithScreenshot,
  saveProfileSnapshotWithPdf,
  updateProfileSnapshotLastChecked,
} from './lib/db';
import { attachScreenshot, createItem, findDuplicateCapture, missingPostCaptureFields, POST_CAPTURE_FIELDS } from './lib/items';
import { getSettings, isValidAiConfig } from './lib/settings';
import { autoTagsForItem } from './lib/tags';
import type { ProfileSnapshot, ProfileSnapshotSections, SavedItem, ScreenshotInfo } from './lib/types';
import { countryCodeFromLocation } from './lib/country';
import {
  applyAuthorProfileToItem,
  canonicalProfileKey,
  extractAuthorProfileFromHtml,
  isPersonProfileUrl,
  mergeAuthorProfileData,
  type AuthorProfileCacheEntry,
  type AuthorProfileData,
} from './lib/author-profile';
import { buildCombinedProfilePdfWithMeta, canonicalizeProfileUrl } from './lib/profile-pdf';
import { diffProfileSnapshots } from './lib/profile-snapshots';
import { canonicalizeLinkedInUrl, eligibleFallbackPageUrl, isLinkedInUrl, linkedInActivityUrn, linkedInPostUrlForUrn, truncate, uid } from './lib/utils';

const ALARM_PREFIX = 'postvault.reminder.';
const NOTIFICATION_PREFIX = 'postvault.reminder.';
const CONTEXT_MENU_SAVE_SELECTION_ID = 'postvault.save-selection';
const AUTHOR_PROFILE_CACHE_KEY = 'postvault.authorProfileCache';
const LEGACY_AUTHOR_COUNTRY_CACHE_KEY = 'postvault.authorCountryCache';
const AUTHOR_PROFILE_TTL_MS = 7 * 86_400_000;
const AUTHOR_LOOKUP_MIN_INTERVAL_MS = 2500;
let lastAuthorLookupAt = 0;
let authorWorkQueue: Promise<unknown> = Promise.resolve();

/** Serialize cache read-modify-write work for author profile enrichment. */
function queueAuthorWork<T>(task: () => Promise<T>): Promise<T> {
  const run = authorWorkQueue.then(task, task);
  authorWorkQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function readAuthorProfileCache(): Promise<Record<string, AuthorProfileCacheEntry>> {
  try {
    const stored = await chrome.storage.local.get(AUTHOR_PROFILE_CACHE_KEY);
    const raw = stored[AUTHOR_PROFILE_CACHE_KEY];
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, AuthorProfileCacheEntry> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const entryRaw = value as Record<string, unknown>;
      const entry: AuthorProfileCacheEntry = {
        updatedAt: typeof entryRaw.updatedAt === 'number' && Number.isFinite(entryRaw.updatedAt) ? entryRaw.updatedAt : 0,
      };
      if (typeof entryRaw.headline === 'string' && entryRaw.headline.trim()) entry.headline = entryRaw.headline.trim().slice(0, 220);
      if (typeof entryRaw.country === 'string' && entryRaw.country.trim()) entry.country = entryRaw.country.trim().slice(0, 80);
      if (
        typeof entryRaw.avatarDataUrl === 'string' &&
        /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(entryRaw.avatarDataUrl) &&
        entryRaw.avatarDataUrl.length <= 120_000
      ) {
        entry.avatarDataUrl = entryRaw.avatarDataUrl;
      }
      out[key] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

async function readLegacyAuthorCountry(key: string): Promise<string | undefined> {
  try {
    const stored = await chrome.storage.local.get(LEGACY_AUTHOR_COUNTRY_CACHE_KEY);
    const raw = stored[LEGACY_AUTHOR_COUNTRY_CACHE_KEY];
    if (!raw || typeof raw !== 'object') return undefined;
    const value = (raw as Record<string, unknown>)[key];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

/** Fetch a LinkedIn avatar image and store a tiny locally cached JPEG data URL. */
async function avatarDataUrlFromRemote(rawUrl: string | undefined): Promise<string | undefined> {
  const url = (rawUrl ?? '').trim();
  if (!/^https:\/\/[a-z0-9-]+\.licdn\.com\//i.test(url)) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch(url, { credentials: 'include', signal: controller.signal });
    if (!resp.ok) return undefined;
    const type = resp.headers.get('content-type') ?? '';
    if (type && !/^image\//i.test(type)) return undefined;
    const blob = await resp.blob();
    if (!blob.size || blob.size > 3_000_000) return undefined;
    const bitmap = await createImageBitmap(blob);
    try {
      const size = 96;
      const canvas = new OffscreenCanvas(size, size);
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;
      const side = Math.min(bitmap.width, bitmap.height);
      const sx = Math.max(0, (bitmap.width - side) / 2);
      const sy = Math.max(0, (bitmap.height - side) / 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
      const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.84 });
      if (!out.size || out.size > 48_000) return undefined;
      return `data:image/jpeg;base64,${bytesToBase64(new Uint8Array(await out.arrayBuffer()))}`;
    } finally {
      bitmap.close();
    }
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAuthorProfileHtml(profileUrl: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch(profileUrl, { credentials: 'include', signal: controller.signal });
    return resp.ok ? await resp.text() : '';
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

async function backfillAuthorProfile(key: string, data: AuthorProfileData): Promise<number> {
  if (!key) return 0;
  let updatedCount = 0;
  const items = await getAllItems();
  for (const item of items) {
    if (canonicalProfileKey(item.author.profileUrl) !== key) continue;
    if (!applyAuthorProfileToItem(item, data)) continue;
    let changed = false;
    await mutateItem(item.id, (current) => {
      const next = applyAuthorProfileToItem(current, data);
      if (!next) return current;
      changed = true;
      return next;
    });
    if (changed) {
      broadcastChange(item.id);
      updatedCount += 1;
    }
  }
  return updatedCount;
}

/** Merge author data into the local cache and backfill every post by that author. Call inside queueAuthorWork. */
async function applyAuthorProfileUpdate(
  profileUrl: string,
  incoming: AuthorProfileData,
  options: { writeCache?: boolean; forceUpdatedAt?: boolean } = {},
): Promise<{ merged: AuthorProfileData; updatedCount: number }> {
  const key = canonicalProfileKey(profileUrl);
  if (!key) return { merged: {}, updatedCount: 0 };
  const cache = await readAuthorProfileCache();
  const existing = cache[key];
  const merged = mergeAuthorProfileData(existing, incoming);
  const shouldWrite =
    options.writeCache !== false &&
    (options.forceUpdatedAt ||
      !existing ||
      existing.headline !== merged.headline ||
      existing.country !== merged.country ||
      existing.avatarDataUrl !== merged.avatarDataUrl);
  if (shouldWrite) {
    cache[key] = { ...merged, updatedAt: Date.now() };
    try {
      await chrome.storage.local.set({ [AUTHOR_PROFILE_CACHE_KEY]: cache });
    } catch {
      // Backfilling saved posts still helps even if the cache write fails.
    }
  }
  const updatedCount = await backfillAuthorProfile(key, merged);
  return { merged, updatedCount };
}

/**
 * Best-effort, throttled author profile enrichment for a newly saved post:
 * fetch the person's `/in/` profile once (with the owner's LinkedIn session),
 * parse the full headline, location/country, and photo, cache it locally, and
 * backfill every saved post by the same author. Never blocks or fails saving.
 */
async function enrichAuthorProfileForItem(
  profileUrl: string | undefined,
  seed: { headline?: string; avatarUrl?: string } = {},
): Promise<void> {
  const targetUrl = profileUrl?.trim() ?? '';
  if (!targetUrl || !isPersonProfileUrl(targetUrl)) return;
  await queueAuthorWork(async () => {
    try {
      const key = canonicalProfileKey(targetUrl);
      if (!key) return;
      const cache = await readAuthorProfileCache();
      const existing = cache[key];
      const fresh = Boolean(existing && Date.now() - existing.updatedAt < AUTHOR_PROFILE_TTL_MS);
      if (existing && fresh) {
        const legacyCountry = await readLegacyAuthorCountry(key);
        const seedAvatar = !existing.avatarDataUrl && seed.avatarUrl ? await avatarDataUrlFromRemote(seed.avatarUrl) : undefined;
        const incoming: AuthorProfileData = {
          headline: !existing.headline ? seed.headline : undefined,
          country: !existing.country && legacyCountry ? legacyCountry : undefined,
          avatarDataUrl: seedAvatar,
        };
        if (incoming.headline || incoming.country || incoming.avatarDataUrl) {
          await applyAuthorProfileUpdate(targetUrl, incoming);
        } else {
          await applyAuthorProfileUpdate(targetUrl, existing, { writeCache: false });
        }
        return;
      }

      const waitMs = Math.max(0, AUTHOR_LOOKUP_MIN_INTERVAL_MS - (Date.now() - lastAuthorLookupAt));
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      lastAuthorLookupAt = Date.now();

      const html = await fetchAuthorProfileHtml(targetUrl);
      const parsed = extractAuthorProfileFromHtml(html);
      let avatarDataUrl = parsed.avatarUrl ? await avatarDataUrlFromRemote(parsed.avatarUrl) : undefined;
      if (!avatarDataUrl && seed.avatarUrl) avatarDataUrl = await avatarDataUrlFromRemote(seed.avatarUrl);
      const legacyCountry = await readLegacyAuthorCountry(key);
      await applyAuthorProfileUpdate(
        targetUrl,
        {
          headline: parsed.headline || seed.headline,
          country: parsed.country || legacyCountry,
          avatarDataUrl,
        },
        { forceUpdatedAt: true },
      );
    } catch {
      // Enrichment is supplementary; keep the saved post as-is on any failure.
    }
  });
}

/** Cache profile-card data captured from a live `/in/` page and backfill matching posts. */
async function cacheAuthorProfileFromPage(input: {
  profileUrl: string;
  headline?: string;
  location?: string;
  country?: string;
  avatarUrl?: string;
}): Promise<{ merged: AuthorProfileData; updatedCount: number }> {
  return queueAuthorWork(async () => {
    const key = canonicalProfileKey(input.profileUrl);
    const cache = await readAuthorProfileCache();
    const existing = cache[key];
    const country =
      input.country?.trim() ||
      (input.location ? countryCodeFromLocation(input.location) : '') ||
      undefined;
    let avatarDataUrl: string | undefined;
    if (input.avatarUrl) {
      if (existing?.avatarDataUrl && Date.now() - existing.updatedAt < AUTHOR_PROFILE_TTL_MS) {
        avatarDataUrl = existing.avatarDataUrl;
      } else {
        avatarDataUrl = await avatarDataUrlFromRemote(input.avatarUrl);
      }
    }
    return applyAuthorProfileUpdate(
      input.profileUrl,
      { headline: input.headline, country, avatarDataUrl },
      { forceUpdatedAt: true },
    );
  });
}

function configureContextMenus(): void {
  try {
    chrome.contextMenus?.removeAll(() => {
      chrome.contextMenus?.create(
        {
          id: CONTEXT_MENU_SAVE_SELECTION_ID,
          title: 'Save selection to PostVault',
          contexts: ['selection'],
          documentUrlPatterns: ['https://*.linkedin.com/*'],
        },
        () => {
          void chrome.runtime.lastError;
        },
      );
    });
  } catch {
    // contextMenus API unavailable in some test environments.
  }
}

async function saveSelectionFallback(
  rawText: unknown,
  rawPageUrl: unknown,
): Promise<{ ok: boolean; id?: string; alreadySaved?: boolean; missingFields?: string[]; error?: string }> {
  const text = typeof rawText === 'string' ? rawText.trim().slice(0, 20_000) : '';
  const sourceUrl = eligibleFallbackPageUrl(typeof rawPageUrl === 'string' ? rawPageUrl : undefined);
  const postUrn = linkedInActivityUrn(sourceUrl);
  if (!text && !sourceUrl) {
    return { ok: false, error: 'No selected text or eligible post URL was available. Nothing was saved.' };
  }
  const savedItem = createItem({
    url: sourceUrl,
    postUrn,
    text,
  });
  const missingFields = missingPostCaptureFields({ text, url: sourceUrl, authorName: '', links: savedItem.links });
  const existingItems = await getAllItems();
  const duplicate = findDuplicateCapture(existingItems, {
    sourceUrl,
    postUrn,
    authorName: '',
    text: savedItem.text,
  });
  if (duplicate) return { ok: true, alreadySaved: true, id: duplicate.id, missingFields };
  await saveItemWithScreenshot(savedItem, null);
  broadcastChange(savedItem.id);
  return { ok: true, id: savedItem.id, missingFields };
}

// ---------------------------------------------------------------------------
// Service worker wiring
// ---------------------------------------------------------------------------

function configureSidePanel(): void {
  try {
    // We open the side panel ourselves from action.onClicked. Calling sidePanel.open()
    // synchronously inside that click is what keeps Chrome's activeTab grant alive;
    // letting Chrome open the panel natively (openPanelOnActionClick: true) drops the
    // grant, which makes chrome.tabs.captureVisibleTab fail with a permission error.
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
  } catch {
    // Older Chromium without the sidePanel API — action click does nothing.
  }
}

configureSidePanel();
configureContextMenus();

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_SAVE_SELECTION_ID) return;
  void saveSelectionFallback(info.selectionText ?? '', info.pageUrl ?? tab?.url).catch((error) =>
    console.error('[PostVault] selection fallback save failed', error),
  );
});

chrome.action.onClicked.addListener((tab) => {
  // Must be invoked before any await so Chrome still sees the user gesture.
  const opening = chrome.sidePanel.open({ windowId: tab.windowId });
  void opening.catch((error) => console.error('[PostVault] could not open side panel', error));
});

chrome.runtime.onInstalled.addListener((details) => {
  configureSidePanel();
  configureContextMenus();
  void rescheduleAllReminders().catch((error) => console.error('[PostVault] reschedule failed', error));
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html?welcome=1') }).catch(() => undefined);
  }
});

chrome.runtime.onStartup.addListener(() => {
  configureSidePanel();
  configureContextMenus();
  void rescheduleAllReminders().catch((error) => console.error('[PostVault] reschedule failed', error));
  void recoverPendingWork().catch((error) => console.error('[PostVault] recovery failed', error));
});

// Recover work if the service worker was killed mid-OCR or mid-AI request.
void recoverPendingWork().catch((error) => console.error('[PostVault] recovery failed', error));

// ---------------------------------------------------------------------------
// Processing queue (serialised so Tesseract only handles one image at a time)
// ---------------------------------------------------------------------------

const queue: string[] = [];
const queued = new Set<string>();
let draining = false;

function enqueueProcessing(id: string): void {
  if (!queued.has(id)) {
    queue.push(id);
    queued.add(id);
  }
  void drainQueue();
}

async function drainQueue(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (queue.length > 0) {
      const id = queue.shift() as string;
      queued.delete(id);
      try {
        await processItem(id);
      } catch (error) {
        console.error('[PostVault] processing failed for', id, error);
      }
    }
  } finally {
    draining = false;
    if (queue.length > 0) void drainQueue();
  }
}

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreenDocument(): Promise<void> {
  const url = chrome.runtime.getURL('offscreen.html');
  const existing = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [url],
  });
  if (existing.length > 0) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen
      .createDocument({
        url: 'offscreen.html',
        reasons: [chrome.offscreen.Reason.WORKERS, chrome.offscreen.Reason.BLOBS],
        justification: 'Runs on-device Tesseract OCR in a Web Worker to index saved screenshots. No data leaves the device.',
      })
      .catch((error: unknown) => {
        if (!/single offscreen|already exists|Only a single/i.test(String(error))) throw error;
      })
      .finally(() => {
        creatingOffscreen = null;
      });
  }
  await creatingOffscreen;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < buffer.length; i += chunkSize) {
    const chunk = buffer.subarray(i, Math.min(i + chunkSize, buffer.length));
    let part = '';
    for (let j = 0; j < chunk.length; j += 1) part += String.fromCharCode(chunk[j]);
    binary += part;
  }
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function runOcrForItem(item: SavedItem): Promise<void> {
  const id = item.id;
  await mutateItem(id, (current) => ({
    ...current,
    ocr: { ...current.ocr, status: 'processing', error: undefined },
  }));
  broadcastChange(id);

  let response: OcrResponse | undefined;
  try {
    await ensureOffscreenDocument();
    response = (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'OCR', id })) as OcrResponse | undefined;
  } catch (error) {
    response = { ok: false, error: errorMessage(error) };
  }

  if (response?.ok) {
    const text = response.text ?? '';
    await mutateItem(id, (current) => {
      const next: SavedItem = {
        ...current,
        ocr: {
          status: 'done',
          text,
          confidence: response?.confidence,
          processedAt: Date.now(),
          engine: response?.engine ?? 'tesseract.js (on-device)',
        },
      };
      next.autoTags = autoTagsForItem(next);
      return next;
    });
  } else {
    await mutateItem(id, (current) => ({
      ...current,
      ocr: {
        ...current.ocr,
        status: 'error',
        processedAt: Date.now(),
        error: response?.error || 'On-device OCR could not read this screenshot.',
      },
    }));
  }
  broadcastChange(id);
}

async function runAiForItem(item: SavedItem): Promise<void> {
  const id = item.id;
  const settings = await getSettings();
  if (!isValidAiConfig(settings)) {
    // If the settings were turned off while a job was queued, don't leave a spinner forever.
    await mutateItem(id, (current) =>
      current.ai.status === 'processing' ? { ...current, ai: { ...current.ai, status: 'idle', error: undefined } } : undefined,
    );
    broadcastChange(id);
    return;
  }

  await mutateItem(id, (current) => ({
    ...current,
    ai: { ...current.ai, status: 'processing', error: undefined },
  }));
  broadcastChange(id);

  try {
    let imageDataUrl: string | null = null;
    if (item.hasScreenshot && settings.aiVision) {
      const record = await getScreenshot(id);
      if (record?.blob) imageDataUrl = await blobToDataUrl(record.blob);
    }
    const enrichment = await enrichWithAi(item, settings, imageDataUrl);
    await mutateItem(id, (current) => ({
      ...current,
      aiTags: enrichment.tags,
      ai: {
        status: 'done',
        summary: enrichment.summary || undefined,
        model: enrichment.model,
        processedAt: Date.now(),
      },
    }));
  } catch (error) {
    await mutateItem(id, (current) => ({
      ...current,
      ai: { ...current.ai, status: 'error', error: errorMessage(error).slice(0, 400), processedAt: Date.now() },
    }));
  }
  broadcastChange(id);
}

async function processItem(id: string): Promise<void> {
  let item = await getItem(id);
  if (!item) return;

  // 1. OCR screenshots that haven't been successfully read yet.
  if (item.hasScreenshot && item.ocr.status !== 'done') {
    await runOcrForItem(item);
    item = await getItem(id);
    if (!item) return;
  }

  // 2. Optional AI summary + tags.
  await runAiForItem(item);
}

async function recoverPendingWork(): Promise<void> {
  const items = await getAllItems();
  const settings = await getSettings();
  for (const item of items) {
    const ocrStuck = item.hasScreenshot && (item.ocr.status === 'pending' || item.ocr.status === 'processing');
    const aiStuck = item.ai.status === 'processing';
    if (ocrStuck || (aiStuck && isValidAiConfig(settings))) enqueueProcessing(item.id);
  }
}

function broadcastChange(id: string): void {
  try {
    const maybePromise = chrome.runtime.sendMessage({ type: 'ITEM_CHANGED', id }) as unknown as Promise<unknown> | undefined;
    if (maybePromise && typeof maybePromise.catch === 'function') maybePromise.catch(() => undefined);
  } catch {
    // No UI is listening.
  }
}

// ---------------------------------------------------------------------------
// Reminders & notifications
// ---------------------------------------------------------------------------

async function syncReminder(item: SavedItem): Promise<void> {
  const alarmName = `${ALARM_PREFIX}${item.id}`;
  await chrome.alarms.clear(alarmName);
  const now = Date.now();
  if (item.reminderAt && !item.reminderNotifiedAt && item.reminderAt > now) {
    await chrome.alarms.create(alarmName, { when: item.reminderAt });
  }
}

async function rescheduleAllReminders(): Promise<void> {
  const [items, alarms] = await Promise.all([getAllItems(), chrome.alarms.getAll()]);
  await Promise.all(alarms.filter((alarm) => alarm.name.startsWith(ALARM_PREFIX)).map((alarm) => chrome.alarms.clear(alarm.name)));
  const now = Date.now();
  for (const item of items) {
    if (item.reminderAt && !item.reminderNotifiedAt && item.reminderAt > now) {
      await chrome.alarms.create(`${ALARM_PREFIX}${item.id}`, { when: item.reminderAt }).catch((error) => {
        console.error('[PostVault] could not schedule reminder', item.id, error);
      });
    }
  }
}

async function openDashboardForItem(id?: string): Promise<void> {
  const suffix = id ? `?item=${encodeURIComponent(id)}` : '';
  await chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard.html${suffix}`) });
}

function reminderNotificationId(itemId: string): string {
  return `${NOTIFICATION_PREFIX}${itemId}`;
}

async function fireReminder(id: string): Promise<void> {
  const item = await getItem(id);
  if (!item || !item.reminderAt || item.reminderNotifiedAt) return;
  if (item.reminderAt > Date.now() + 1500) {
    // The reminder was pushed back after the alarm fired; schedule the new time.
    await syncReminder(item);
    return;
  }

  await mutateItem(id, (current) => ({ ...current, reminderNotifiedAt: Date.now() }));
  broadcastChange(id);

  const taskTitle = item.task?.title?.trim();
  const title = taskTitle ? `Reminder: ${taskTitle}` : `Reminder: ${item.author.name}`;
  const bits: string[] = [];
  if (taskTitle) bits.push(`Post by ${item.author.name}`);
  if (item.note.trim()) bits.push(`“${item.note.trim()}”`);
  else if (item.comment.trim()) bits.push(`“${item.comment.trim()}”`);
  else if (item.text.trim()) bits.push(item.text.trim());
  else bits.push('A post you saved is waiting for you.');
  const buttons: chrome.notifications.NotificationButton[] = [{ title: 'Open in PostVault' }];
  if (item.task?.title && !item.task.done) buttons.push({ title: 'Mark task done' });

  try {
    await chrome.notifications.create(reminderNotificationId(id), {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: truncate(title, 80),
      message: truncate(bits.join(' — '), 200),
      contextMessage: 'PostVault · saved on this device',
      buttons,
      priority: 2,
    });
  } catch (error) {
    console.error('[PostVault] notification failed', error);
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;
  const id = alarm.name.slice(ALARM_PREFIX.length);
  void fireReminder(id).catch((error) => console.error('[PostVault] reminder failed', error));
});

chrome.notifications.onClicked.addListener((notificationId) => {
  if (!notificationId.startsWith(NOTIFICATION_PREFIX)) return;
  const id = notificationId.slice(NOTIFICATION_PREFIX.length);
  void chrome.notifications.clear(notificationId).catch(() => undefined);
  void openDashboardForItem(id).catch((error) => console.error('[PostVault] open dashboard failed', error));
});

chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  if (!notificationId.startsWith(NOTIFICATION_PREFIX)) return;
  const id = notificationId.slice(NOTIFICATION_PREFIX.length);
  void chrome.notifications.clear(notificationId).catch(() => undefined);
  if (buttonIndex === 1) {
    // "Mark task done"
    void mutateItem(id, (current) => {
      if (!current.task) return undefined;
      return {
        ...current,
        task: { ...current.task, done: true, completedAt: Date.now() },
        updatedAt: Date.now(),
      };
    })
      .then(() => broadcastChange(id))
      .catch((error) => console.error('[PostVault] mark done failed', error));
    return;
  }
  void openDashboardForItem(id).catch((error) => console.error('[PostVault] open dashboard failed', error));
});

chrome.notifications.onClosed.addListener(() => undefined);

// ---------------------------------------------------------------------------
// Runtime messages from extension pages
// ---------------------------------------------------------------------------

function respondAsync(promise: Promise<unknown>, sendResponse: (response?: unknown) => void): true {
  promise
    .then((result) => sendResponse(result ?? { ok: true }))
    .catch((error) => sendResponse({ ok: false, error: errorMessage(error) }));
  return true;
}

interface CaptureMessageRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface CaptureMessageViewport {
  width: number;
  height: number;
  dpr?: number;
}

function parseCaptureGeometry(
  value: unknown,
): { rect: CaptureMessageRect; viewport: CaptureMessageViewport } | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { rect?: Partial<CaptureMessageRect>; viewport?: Partial<CaptureMessageViewport> };
  const rect = raw.rect;
  const viewport = raw.viewport;
  if (!rect || !viewport) return null;
  const numbers = [rect.top, rect.left, rect.width, rect.height, viewport.width, viewport.height];
  if (!numbers.every((number) => typeof number === 'number' && Number.isFinite(number))) return null;
  if ((rect.width ?? 0) < 40 || (rect.height ?? 0) < 40 || (viewport.width ?? 0) < 1 || (viewport.height ?? 0) < 1) return null;
  return {
    rect: { top: rect.top as number, left: rect.left as number, width: rect.width as number, height: rect.height as number },
    viewport: {
      width: viewport.width as number,
      height: viewport.height as number,
      dpr: typeof viewport.dpr === 'number' ? viewport.dpr : undefined,
    },
  };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('The browser screenshot was empty.');
  const header = dataUrl.slice(0, comma);
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const mime = header.match(/^data:([^;,]+)/i)?.[1] || 'image/jpeg';
  return new Blob([bytes], { type: mime });
}

interface CaptureImagePayload {
  dataUrl: string;
  width: number;
  height: number;
}

function parseCaptureImage(value: unknown): CaptureImagePayload | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { dataUrl?: unknown; width?: unknown; height?: unknown };
  if (typeof raw.dataUrl !== 'string') return null;
  if (!/^data:image\/(?:jpeg|png|webp);base64,/i.test(raw.dataUrl)) return null;
  if (raw.dataUrl.length > 16_000_000) return null;
  const width = typeof raw.width === 'number' && Number.isFinite(raw.width) ? Math.round(raw.width) : 0;
  const height = typeof raw.height === 'number' && Number.isFinite(raw.height) ? Math.round(raw.height) : 0;
  if (width < 1 || height < 1 || width > 20_000 || height > 30_000) return null;
  return { dataUrl: raw.dataUrl, width, height };
}

async function captureVisibleTabWithRetry(windowId: number): Promise<string> {
  let dataUrl = '';
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 95 });
      break;
    } catch (error) {
      lastError = error;
      if (attempt === 0 && /MAX_CAPTURE|quota|exceed|rate/i.test(String(error))) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        continue;
      }
      throw error;
    }
  }
  if (!dataUrl) throw lastError ?? new Error('The browser screenshot was empty.');
  return dataUrl;
}

async function captureCroppedScreenshot(
  windowId: number,
  rect: CaptureMessageRect,
  viewport: CaptureMessageViewport,
): Promise<{ blob: Blob; width: number; height: number; mime: string; bytes: number }> {
  const dataUrl = await captureVisibleTabWithRetry(windowId);
  const captured = dataUrlToBlob(dataUrl);
  const bitmap = await createImageBitmap(captured);
  try {
    const viewWidth = viewport.width > 0 ? viewport.width : bitmap.width;
    const viewHeight = viewport.height > 0 ? viewport.height : bitmap.height;
    const scaleX = bitmap.width / viewWidth;
    const scaleY = bitmap.height / viewHeight;
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
    const sx = clamp(Math.round(rect.left * scaleX), 0, Math.max(0, bitmap.width - 1));
    const sy = clamp(Math.round(rect.top * scaleY), 0, Math.max(0, bitmap.height - 1));
    const sw = clamp(Math.round(rect.width * scaleX), 1, bitmap.width - sx);
    const sh = clamp(Math.round(rect.height * scaleY), 1, bitmap.height - sy);
    const scale = Math.min(1, 1600 / sw);
    const width = Math.max(1, Math.round(sw * scale));
    const height = Math.max(1, Math.round(sh * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable in the extension worker.');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    return { blob, width, height, mime: blob.type || 'image/jpeg', bytes: blob.size };
  } finally {
    bitmap.close();
  }
}

chrome.runtime.onMessage.addListener((
  message:
    | {
        type?: string;
        target?: string;
        id?: string;
        url?: string;
        text?: unknown;
        pageUrl?: unknown;
        profileUrl?: unknown;
        country?: unknown;
        headline?: unknown;
        location?: unknown;
        avatarUrl?: unknown;
        reprocess?: boolean;
        post?: {
          postUrn?: unknown;
          sourceUrl?: unknown;
          authorName?: unknown;
          authorHeadline?: unknown;
          authorProfileUrl?: unknown;
          authorAvatarUrl?: unknown;
          text?: unknown;
          links?: unknown;
          capture?: unknown;
          screenshot?: unknown;
        };
      }
    | undefined,
  sender,
  sendResponse,
) => {
  if (!message || typeof message.type !== 'string') return undefined;
  if (message.target === 'offscreen') return undefined;

  switch (message.type) {
    case 'CAPTURE_VISIBLE_TAB': {
      const tab = sender.tab;
      if (!tab || typeof tab.windowId !== 'number' || !isLinkedInUrl(tab.url ?? '')) {
        sendResponse({ ok: false, error: 'Screenshots are only available on a LinkedIn tab.' });
        return undefined;
      }
      return respondAsync(
        (async () => {
          try {
            const dataUrl = await captureVisibleTabWithRetry(tab.windowId);
            return { ok: true, dataUrl };
          } catch (error) {
            return { ok: false, error: errorMessage(error) };
          }
        })(),
        sendResponse,
      );
    }

    case 'SAVE_POST_FROM_PAGE': {
      const pageUrl = sender.tab?.url ?? sender.url ?? '';
      if (!isLinkedInUrl(pageUrl) || !message.post) {
        sendResponse({ ok: false, error: 'Open a LinkedIn post in the current tab before saving.' });
        return undefined;
      }
      return respondAsync(
        (async () => {
          const captured = message.post ?? {};
          const candidateUrl = typeof captured.sourceUrl === 'string' ? captured.sourceUrl.trim() : '';
          const postUrn =
            linkedInActivityUrn(typeof captured.postUrn === 'string' ? captured.postUrn : undefined) ??
            linkedInActivityUrn(candidateUrl);
          // The source URL is optional metadata for later review: if the page did
          // not expose a real permalink, keep the captured post and report the
          // missing field (REQ-07) instead of discarding the whole capture.
          const sourceUrl =
            isLinkedInUrl(candidateUrl) && /\/(feed\/update|posts)\//i.test(candidateUrl)
              ? canonicalizeLinkedInUrl(candidateUrl)
              : '';
          const authorName = typeof captured.authorName === 'string' ? captured.authorName.trim().slice(0, 120) : '';
          const authorHeadline = typeof captured.authorHeadline === 'string' ? captured.authorHeadline.trim().slice(0, 220) : '';
          const authorProfileUrl = typeof captured.authorProfileUrl === 'string' && isLinkedInUrl(captured.authorProfileUrl) ? captured.authorProfileUrl : undefined;
          const authorAvatarUrl = typeof captured.authorAvatarUrl === 'string' ? captured.authorAvatarUrl.trim().slice(0, 2000) : '';
          const text = typeof captured.text === 'string' ? captured.text.trim().slice(0, 20_000) : '';
          const links = Array.isArray(captured.links) ? captured.links.filter((link): link is string => typeof link === 'string').slice(0, 40) : [];
          let savedItem = createItem({
            url: sourceUrl,
            postUrn,
            links,
            author: { name: authorName || undefined, headline: authorHeadline || undefined, profileUrl: authorProfileUrl },
            text,
          });
          const missingFields = missingPostCaptureFields({ text, url: sourceUrl, authorName, links: savedItem.links });
          if (missingFields.length === POST_CAPTURE_FIELDS.length) {
            return { ok: false, error: 'No post text, source URL, author, or outbound link was available. Nothing was saved.', missingFields };
          }
          // Deduplicate captures of the same post: canonical source URL, activity
          // URN, or the same author + post text when a URL/URN was unavailable.
          const existingItems = await getAllItems();
          const duplicate = findDuplicateCapture(existingItems, {
            sourceUrl,
            postUrn,
            authorName,
            text: savedItem.text,
          });
          if (duplicate) return { ok: true, alreadySaved: true, id: duplicate.id, missingFields };

          // Screenshot failure degrades gracefully: the structured post record still saves.
          let screenshotError: string | undefined;
          let screenshotRecord: (ScreenshotInfo & { blob: Blob }) | null = null;
          let shot: { blob: Blob; width: number; height: number; mime: string; bytes: number } | null = null;
          const stitched = parseCaptureImage(captured.screenshot);
          if (stitched) {
            try {
              const blob = dataUrlToBlob(stitched.dataUrl);
              if (blob.size > 0) {
                const bitmap = await createImageBitmap(blob);
                const width = bitmap.width || stitched.width;
                const height = bitmap.height || stitched.height;
                bitmap.close();
                shot = { blob, width, height, mime: blob.type || 'image/jpeg', bytes: blob.size };
              }
            } catch (error) {
              console.warn('[PostVault] stitched screenshot rejected', error);
            }
          }
          const geometry = parseCaptureGeometry(captured.capture);
          const tab = sender.tab;
          if (!shot) {
            if (geometry && tab && typeof tab.windowId === 'number') {
              try {
                shot = await captureCroppedScreenshot(tab.windowId, geometry.rect, geometry.viewport);
              } catch (error) {
                screenshotError = errorMessage(error);
                console.warn('[PostVault] inline screenshot unavailable', error);
              }
            } else {
              screenshotError = 'The post’s visible bounds were unavailable.';
            }
          }
          if (shot) {
            const info: ScreenshotInfo = {
              id: savedItem.id,
              width: shot.width,
              height: shot.height,
              mime: shot.mime,
              bytes: shot.bytes,
              capturedAt: savedItem.savedAt,
            };
            savedItem = attachScreenshot(savedItem, info);
            screenshotRecord = { ...info, blob: shot.blob };
          }

          await saveItemWithScreenshot(savedItem, screenshotRecord);
          // Automatic OCR does not run on full PostVault post screenshots (only on actual image attachments).
          if (authorProfileUrl) {
            // Author enrichment is strictly fire-and-forget and runs on a later
            // macrotask so it can never delay, mutate, or fail this save response.
            const profileSeed = {
              headline: authorHeadline || undefined,
              avatarUrl: authorAvatarUrl || undefined,
            };
            setTimeout(() => {
              try {
                void enrichAuthorProfileForItem(authorProfileUrl, profileSeed).catch(() => undefined);
              } catch {
                // Enrichment is supplementary; ignore any failure.
              }
            }, 0);
          }
          broadcastChange(savedItem.id);
          return {
            ok: true,
            id: savedItem.id,
            missingFields,
            screenshotSaved: Boolean(screenshotRecord),
            screenshotError,
          };
        })(),
        sendResponse,
      );
    }

    case 'CACHE_AUTHOR_PROFILE': {
      const pageUrl = sender.tab?.url ?? '';
      const profileUrl = typeof message.profileUrl === 'string' ? message.profileUrl.trim() : '';
      if (!isLinkedInUrl(pageUrl) || !isPersonProfileUrl(profileUrl)) return undefined;
      const headline = typeof message.headline === 'string' ? message.headline.trim().slice(0, 220) : undefined;
      const location = typeof message.location === 'string' ? message.location.trim().slice(0, 160) : undefined;
      const country = typeof message.country === 'string' ? message.country.trim().toUpperCase().slice(0, 80) : undefined;
      const avatarUrl = typeof message.avatarUrl === 'string' ? message.avatarUrl.trim().slice(0, 2000) : undefined;
      return respondAsync(
        (async () => {
          const { merged, updatedCount } = await cacheAuthorProfileFromPage({
            profileUrl,
            headline: headline || undefined,
            location: location || undefined,
            country: country || undefined,
            avatarUrl: avatarUrl || undefined,
          });
          return { ok: true, country: merged.country, updatedCount };
        })(),
        sendResponse,
      );
    }

    case 'CACHE_AUTHOR_COUNTRY': {
      const pageUrl = sender.tab?.url ?? '';
      const profileUrl = typeof message.profileUrl === 'string' ? message.profileUrl.trim() : '';
      const country = typeof message.country === 'string' ? message.country.trim().toUpperCase() : '';
      if (!isLinkedInUrl(pageUrl) || !profileUrl || !country || !isLinkedInUrl(profileUrl)) return undefined;
      return respondAsync(
        (async () => {
          const { merged, updatedCount } = await cacheAuthorProfileFromPage({ profileUrl, country });
          return { ok: true, country: merged.country, updatedCount };
        })(),
        sendResponse,
      );
    }

    case 'ATTACH_POST_URL': {
      const id = message.id;
      const rawUrl = typeof message.url === 'string' ? message.url.trim() : '';
      if (!id || !rawUrl) return undefined;
      return respondAsync(
        (async () => {
          const isShortPostLink = /^https:\/\/lnkd\.in\/p\/[A-Za-z0-9_-]+\/?$/i.test(rawUrl);
          if (!isShortPostLink && (!isLinkedInUrl(rawUrl) || !/\/(feed\/update|posts)\//i.test(rawUrl))) {
            return { ok: false, error: 'Invalid LinkedIn post URL.' };
          }
          const canonical = isShortPostLink ? rawUrl.replace(/\/$/, '') : canonicalizeLinkedInUrl(rawUrl);
          const postUrn = linkedInActivityUrn(canonical);
          const updated = await mutateItem(id, (current) => ({
            ...current,
            url: canonical,
            postUrn: postUrn ?? current.postUrn,
            updatedAt: Date.now(),
          }));
          if (!updated) return { ok: false, error: 'Item not found.' };
          broadcastChange(id);
          return { ok: true, id, url: canonical };
        })(),
        sendResponse,
      );
    }

    case 'SAVE_SELECTION_FALLBACK': {
      return respondAsync(saveSelectionFallback(message.text, message.pageUrl), sendResponse);
    }

    case 'ITEM_CREATED': {
      const id = message.id;
      if (!id) return undefined;
      return respondAsync(
        (async () => {
          const item = await getItem(id);
          if (!item) return { ok: false, error: 'Item not found.' };
          await syncReminder(item);
          const settings = await getSettings();
          const needsOcr = item.hasScreenshot && item.ocr.status !== 'done';
          const needsAi = isValidAiConfig(settings);
          if (needsOcr || needsAi || message.reprocess) enqueueProcessing(id);
          return { ok: true };
        })(),
        sendResponse,
      );
    }

    case 'ITEM_UPDATED': {
      const id = message.id;
      if (!id) return undefined;
      return respondAsync(
        (async () => {
          const item = await getItem(id);
          if (item) await syncReminder(item);
          if (message.reprocess) enqueueProcessing(id);
          return { ok: true };
        })(),
        sendResponse,
      );
    }

    case 'ITEM_DELETED': {
      const id = message.id;
      if (!id) return undefined;
      return respondAsync(
        (async () => {
          await chrome.alarms.clear(`${ALARM_PREFIX}${id}`);
          await syncReminder((await getItem(id)) ?? ({ id, reminderAt: null } as unknown as SavedItem));
          return { ok: true };
        })(),
        sendResponse,
      );
    }

    case 'RESCHEDULE_REMINDERS':
      return respondAsync(
        (async () => {
          await rescheduleAllReminders();
          return { ok: true };
        })(),
        sendResponse,
      );

    case 'RETRY_PROCESSING': {
      const id = message.id;
      if (!id) return undefined;
      return respondAsync(
        (async () => {
          enqueueProcessing(id);
          return { ok: true };
        })(),
        sendResponse,
      );
    }

    case 'OPEN_DASHBOARD': {
      const url = message.url && /^dashboard\.html/.test(message.url) ? chrome.runtime.getURL(message.url) : chrome.runtime.getURL('dashboard.html');
      void chrome.tabs.create({ url }).catch((error) => console.error('[PostVault] open dashboard failed', error));
      sendResponse({ ok: true });
      return undefined;
    }

    case 'ARM_PROFILE_PDF_DOWNLOAD': {
      const tabId = sender.tab?.id;
      const tabCanonical = canonicalizeProfileUrl(sender.tab?.url);
      const rawUrl = typeof message.profileUrl === 'string' ? message.profileUrl : sender.tab?.url ?? '';
      const canonical = canonicalizeProfileUrl(rawUrl);
      if (tabId === undefined || !canonical || (tabCanonical && tabCanonical !== canonical)) {
        sendResponse({ ok: false, error: 'Open a personal LinkedIn /in/ profile before capturing.' });
        return undefined;
      }
      return respondAsync(armProfilePdfDownload(tabId, canonical), sendResponse);
    }

    case 'SAVE_PROFILE_SNAPSHOT': {
      const tab = sender.tab;
      const tabCanonical = canonicalizeProfileUrl(tab?.url);
      const rawUrl = typeof message.profileUrl === 'string' ? message.profileUrl : tab?.url ?? '';
      const canonical = canonicalizeProfileUrl(rawUrl);
      const rawPages = (message as { pageDataUrls?: unknown }).pageDataUrls;
      const pageDataUrls = Array.isArray(rawPages)
        ? rawPages.filter((u): u is string => typeof u === 'string' && /^data:image\/jpeg;base64,/i.test(u))
        : [];
      if (tab?.id === undefined || !canonical || (tabCanonical && tabCanonical !== canonical) || pageDataUrls.length === 0) {
        sendResponse({ ok: false, error: 'Open a personal LinkedIn /in/ profile before capturing.' });
        return undefined;
      }
      const msgPayload = message as {
        name?: unknown;
        headline?: unknown;
        sections?: unknown;
      };
      const name = typeof msgPayload.name === 'string' && msgPayload.name.trim() ? msgPayload.name.trim() : 'LinkedIn Profile';
      const headline = typeof msgPayload.headline === 'string' && msgPayload.headline.trim() ? msgPayload.headline.trim() : undefined;
      const sections = sanitizeProfileSections(msgPayload.sections);
      return respondAsync(
        saveProfileSnapshot({
          tabId: tab.id,
          profileUrl: canonical,
          name,
          headline,
          sections,
          pageDataUrls,
        }),
        sendResponse,
      );
    }

    case 'CANCEL_PROFILE_PDF_CAPTURE': {
      if (pendingProfilePdf && sender.tab?.id !== undefined && pendingProfilePdf.tabId === sender.tab.id) {
        cancelProfilePdfCapture('Profile capture was canceled.');
      }
      sendResponse({ ok: true });
      return undefined;
    }

    case 'GET_PROFILE_SNAPSHOTS': {
      if (!isExtensionPageSender(sender)) {
        sendResponse({ ok: false, error: 'Unauthorized sender.' });
        return undefined;
      }
      if (message.profileUrl !== undefined) {
        const canonical = typeof message.profileUrl === 'string' ? canonicalizeProfileUrl(message.profileUrl) : null;
        if (!canonical) {
          sendResponse({ ok: false, error: 'Invalid LinkedIn profile URL.' });
          return undefined;
        }
        return respondAsync(
          getProfileSnapshotsByUrl(canonical).then((snapshots) => ({ ok: true, snapshots })),
          sendResponse,
        );
      }
      return respondAsync(
        getAllProfileSnapshots().then((snapshots) => ({ ok: true, snapshots })),
        sendResponse,
      );
    }

    case 'GET_PROFILE_SNAPSHOT_PDF': {
      if (!isExtensionPageSender(sender)) {
        sendResponse({ ok: false, error: 'Unauthorized sender.' });
        return undefined;
      }
      const id = typeof message.id === 'string' ? message.id : '';
      if (!id) {
        sendResponse({ ok: false, error: 'Missing snapshot id.' });
        return undefined;
      }
      return respondAsync(
        getProfileSnapshotPdf(id).then(async (record) => {
          if (!record) return { ok: false, error: 'Snapshot PDF not found.' };
          const bytes = new Uint8Array(await record.blob.arrayBuffer());
          return { ok: true, id: record.id, bytes: record.bytes, base64: bytesToBase64(bytes) };
        }),
        sendResponse,
      );
    }

    default:
      return undefined;
  }
});

// ---------------------------------------------------------------------------
// Profile PDF Snapshot capture + atomic IndexedDB storage
// ---------------------------------------------------------------------------

interface PendingProfilePdfSession {
  tabId: number;
  profileUrl: string;
  saving: boolean;
  pdfBytesPromise: Promise<Uint8Array>;
  abort: (reason: string) => void;
  cleanup: () => void;
}

let pendingProfilePdf: PendingProfilePdfSession | null = null;

function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  const originPrefix = chrome.runtime.getURL('');
  return typeof sender.url === 'string' && sender.url.startsWith(originPrefix);
}

function optTrimmedString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const t = value.trim();
  return t || undefined;
}

function sanitizeProfileSections(raw: unknown): ProfileSnapshotSections {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const experience = Array.isArray(obj.experience)
    ? obj.experience
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          company: optTrimmedString(e.company) ?? '',
          title: optTrimmedString(e.title) ?? '',
          ...(optTrimmedString(e.dateRange) ? { dateRange: optTrimmedString(e.dateRange) } : {}),
          ...(optTrimmedString(e.location) ? { location: optTrimmedString(e.location) } : {}),
          ...(optTrimmedString(e.description) ? { description: optTrimmedString(e.description) } : {}),
        }))
        .filter((e) => e.title || e.company)
    : [];
  const education = Array.isArray(obj.education)
    ? obj.education
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          school: optTrimmedString(e.school) ?? '',
          ...(optTrimmedString(e.degree) ? { degree: optTrimmedString(e.degree) } : {}),
          ...(optTrimmedString(e.field) ? { field: optTrimmedString(e.field) } : {}),
          ...(optTrimmedString(e.dates) ? { dates: optTrimmedString(e.dates) } : {}),
        }))
        .filter((e) => e.school)
    : [];
  const certifications = Array.isArray(obj.certifications)
    ? obj.certifications
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          name: optTrimmedString(e.name) ?? '',
          ...(optTrimmedString(e.issuer) ? { issuer: optTrimmedString(e.issuer) } : {}),
          ...(optTrimmedString(e.dates) ? { dates: optTrimmedString(e.dates) } : {}),
          ...(optTrimmedString(e.credentialId) ? { credentialId: optTrimmedString(e.credentialId) } : {}),
        }))
        .filter((e) => e.name)
    : [];
  return { experience, education, certifications };
}

function isExpectedProfilePdfDownload(item: chrome.downloads.DownloadItem, url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    const looksPdf =
      item.mime === 'application/pdf' ||
      /\.pdf(?:$|[?#])/i.test(parsed.pathname) ||
      /\.pdf$/i.test(item.filename || '') ||
      /\/ambry\//i.test(parsed.pathname);
    if (!looksPdf) return false;
    if (/(^|\.)linkedin\.com$/.test(host) || /(^|\.)licdn\.com$/.test(host)) return true;
    if ((host === '127.0.0.1' || host === 'localhost') && /\.pdf$/i.test(parsed.pathname)) return true;
    return false;
  } catch {
    return false;
  }
}

function isValidPdfBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d    // -
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let part = '';
    for (let j = 0; j < chunk.length; j += 1) part += String.fromCharCode(chunk[j]);
    binary += part;
  }
  return btoa(binary);
}

function cancelProfilePdfCapture(reason = 'Profile capture was canceled.', expectedSession?: PendingProfilePdfSession): void {
  if (!pendingProfilePdf) return;
  if (expectedSession && pendingProfilePdf !== expectedSession) return;
  const session = pendingProfilePdf;
  pendingProfilePdf = null;
  session.abort(reason);
  session.cleanup();
}

async function armProfilePdfDownload(tabId: number, profileUrl: string): Promise<{ ok: boolean; error?: string }> {
  if (pendingProfilePdf) {
    return { ok: false, error: 'A profile snapshot capture is already in progress.' };
  }
  let downloadIntercepted = false;
  let promiseSettled = false;
  let resolveBytes!: (bytes: Uint8Array) => void;
  let rejectBytes!: (err: Error) => void;
  const pdfBytesPromise = new Promise<Uint8Array>((resolve, reject) => {
    resolveBytes = (bytes) => {
      if (promiseSettled) return;
      promiseSettled = true;
      resolve(bytes);
    };
    rejectBytes = (err) => {
      if (promiseSettled) return;
      promiseSettled = true;
      reject(err);
    };
  });
  pdfBytesPromise.catch(() => undefined);

  const fetchController = new AbortController();
  let session!: PendingProfilePdfSession;

  const abort = (reason: string) => {
    fetchController.abort();
    cleanup();
    rejectBytes(new Error(reason));
  };

  const onCreated = (item: chrome.downloads.DownloadItem) => {
    const url = item.finalUrl || item.url || '';
    if (!url || url.startsWith('data:') || !isExpectedProfilePdfDownload(item, url)) return;
    if (downloadIntercepted) return;
    downloadIntercepted = true;
    chrome.downloads.onCreated.removeListener(onCreated);
    // Cancel LinkedIn's raw Profile.pdf download so it never clutters Downloads.
    void chrome.downloads.cancel(item.id).catch(() => undefined);
    void chrome.downloads.erase({ id: item.id }).catch(() => undefined);
    void fetch(url, { credentials: 'include', signal: fetchController.signal })
      .then(async (resp) => {
        if (!resp.ok) throw new Error(`Could not fetch LinkedIn PDF (HTTP ${resp.status}).`);
        const bytes = new Uint8Array(await resp.arrayBuffer());
        if (!isValidPdfBytes(bytes)) {
          throw new Error('LinkedIn did not return a valid PDF document.');
        }
        return bytes;
      })
      .then((bytes) => {
        clearTimeout(downloadTimer);
        resolveBytes(bytes);
      })
      .catch((err) => {
        rejectBytes(err instanceof Error ? err : new Error(String(err)));
        cancelProfilePdfCapture('LinkedIn PDF download failed.', session);
      });
  };

  const onTabRemoved = (removedTabId: number) => {
    if (removedTabId === tabId) {
      cancelProfilePdfCapture('Profile tab was closed during capture.', session);
    }
  };

  const onTabUpdated = (updatedTabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) => {
    if (updatedTabId !== tabId) return;
    if (typeof changeInfo.url === 'string' && canonicalizeProfileUrl(changeInfo.url) !== profileUrl) {
      cancelProfilePdfCapture('Navigated away from the LinkedIn profile during capture.', session);
    }
  };

  // Download-wait timeout (cleared once LinkedIn's PDF fetch succeeds so long visual captures don't abort).
  const downloadTimer = setTimeout(() => {
    cancelProfilePdfCapture('Timed out waiting for LinkedIn "Save to PDF" download.', session);
  }, 30_000);

  // Overall session safety timeout so an abandoned capture never locks future saves indefinitely.
  const sessionTimer = setTimeout(() => {
    cancelProfilePdfCapture('Profile snapshot capture timed out.', session);
  }, 180_000);

  const cleanup = () => {
    clearTimeout(downloadTimer);
    clearTimeout(sessionTimer);
    chrome.downloads.onCreated.removeListener(onCreated);
    chrome.tabs.onRemoved.removeListener(onTabRemoved);
    chrome.tabs.onUpdated.removeListener(onTabUpdated);
  };

  chrome.downloads.onCreated.addListener(onCreated);
  chrome.tabs.onRemoved.addListener(onTabRemoved);
  chrome.tabs.onUpdated.addListener(onTabUpdated);
  session = { tabId, profileUrl, saving: false, pdfBytesPromise, abort, cleanup };
  pendingProfilePdf = session;
  return { ok: true };
}

async function saveProfileSnapshot(input: {
  tabId: number;
  profileUrl: string;
  name: string;
  headline?: string;
  sections: ProfileSnapshotSections;
  pageDataUrls: string[];
}): Promise<{ ok: boolean; unchanged?: boolean; snapshot?: ProfileSnapshot; error?: string }> {
  const session = pendingProfilePdf;
  if (!session || session.saving || session.tabId !== input.tabId || session.profileUrl !== input.profileUrl) {
    return { ok: false, error: 'No matching profile snapshot capture is in progress for this tab.' };
  }
  session.saving = true;
  try {
    const linkedInPdfBytes = await session.pdfBytesPromise;

    // Option A: If Experience, Education, and Licenses & Certifications are unchanged
    // relative to the latest saved snapshot for this profile, keep the existing PDF
    // and only update `lastCheckedAt` to avoid storing duplicate PDF blobs.
    const existing = await getProfileSnapshotsByUrl(input.profileUrl);
    const latest = existing[0];
    if (latest) {
      const candidate: ProfileSnapshot = { ...latest, sections: input.sections };
      const diff = diffProfileSnapshots(latest, candidate);
      if (!diff.hasChanges) {
        const updated = (await updateProfileSnapshotLastChecked(latest.id, Date.now())) ?? latest;
        void chrome.runtime
          .sendMessage({ type: 'PROFILE_SNAPSHOTS_UPDATED', snapshotId: updated.id, profileUrl: input.profileUrl })
          .catch(() => undefined);
        return { ok: true, unchanged: true, snapshot: updated };
      }
    }

    const pageJpegs: Uint8Array[] = [];
    for (const dataUrl of input.pageDataUrls) {
      const blob = dataUrlToBlob(dataUrl);
      pageJpegs.push(new Uint8Array(await blob.arrayBuffer()));
    }
    const { bytes: combined, pageCount } = await buildCombinedProfilePdfWithMeta(pageJpegs, linkedInPdfBytes);
    const id = uid();
    const capturedAt = Date.now();
    const pdfBlob = new Blob([combined.buffer.slice(combined.byteOffset, combined.byteOffset + combined.byteLength) as ArrayBuffer], {
      type: 'application/pdf',
    });
    const snapshot: ProfileSnapshot = {
      id,
      profileUrl: input.profileUrl,
      name: input.name,
      ...(input.headline ? { headline: input.headline } : {}),
      capturedAt,
      pageCount,
      pdfBytes: combined.byteLength,
      sections: input.sections,
    };
    await saveProfileSnapshotWithPdf(snapshot, {
      id,
      mime: 'application/pdf',
      bytes: combined.byteLength,
      blob: pdfBlob,
    });
    void chrome.runtime
      .sendMessage({ type: 'PROFILE_SNAPSHOTS_UPDATED', snapshotId: id, profileUrl: input.profileUrl })
      .catch(() => undefined);
    return { ok: true, unchanged: false, snapshot };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  } finally {
    cancelProfilePdfCapture('Profile capture finished.', session);
  }
}
