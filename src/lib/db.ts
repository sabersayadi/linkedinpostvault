import { assignedCategories, categoryOverridesFor } from './categories';
import { effectiveTags } from './tags';
import type {
  ProfileSnapshot,
  ProfileSnapshotPdfRecord,
  SavedItem,
  ScreenshotInfo,
  ScreenshotRecord,
} from './types';
import { linkedInPostUrlForUrn } from './utils';

export const DB_NAME = 'postvault';
export const DB_VERSION = 2;
const ITEMS = 'items';
const SCREENSHOTS = 'screenshots';
const PROFILE_SNAPSHOTS = 'profileSnapshots';
const PROFILE_SNAPSHOT_PDFS = 'profileSnapshotPdfs';

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ITEMS)) {
        const store = db.createObjectStore(ITEMS, { keyPath: 'id' });
        store.createIndex('savedAt', 'savedAt');
        store.createIndex('url', 'url');
        store.createIndex('postUrn', 'postUrn');
        store.createIndex('hasScreenshot', 'hasScreenshot');
        store.createIndex('reminderAt', 'reminderAt');
        store.createIndex('tagLabels', 'tagLabels', { multiEntry: true });
      }
      if (!db.objectStoreNames.contains(SCREENSHOTS)) {
        db.createObjectStore(SCREENSHOTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PROFILE_SNAPSHOTS)) {
        const snapStore = db.createObjectStore(PROFILE_SNAPSHOTS, { keyPath: 'id' });
        snapStore.createIndex('profileUrl', 'profileUrl');
        snapStore.createIndex('capturedAt', 'capturedAt');
      }
      if (!db.objectStoreNames.contains(PROFILE_SNAPSHOT_PDFS)) {
        db.createObjectStore(PROFILE_SNAPSHOT_PDFS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Could not open the local database.'));
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('The local database is blocked by another tab.'));
    };
  });
  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction was aborted.'));
  });
}

function withTagLabels(item: SavedItem): SavedItem & { tagLabels: string[] } {
  return {
    ...item,
    categories: assignedCategories(item),
    categoryOverrides: categoryOverridesFor(item),
    tagLabels: effectiveTags(item),
  };
}

export async function putItem(item: SavedItem): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(ITEMS, 'readwrite');
  tx.objectStore(ITEMS).put(withTagLabels(item));
  await transactionDone(tx);
}

/** Save a new item and its screenshot atomically. */
export async function saveItemWithScreenshot(item: SavedItem, screenshot?: ScreenshotRecord | null): Promise<void> {
  const db = await openDb();
  const stores = screenshot ? [ITEMS, SCREENSHOTS] : [ITEMS];
  const tx = db.transaction(stores, 'readwrite');
  tx.objectStore(ITEMS).put(withTagLabels(item));
  if (screenshot) tx.objectStore(SCREENSHOTS).put(screenshot);
  await transactionDone(tx);
}

export async function getItem(id: string): Promise<SavedItem | undefined> {
  const db = await openDb();
  const tx = db.transaction(ITEMS, 'readonly');
  const result = await requestToPromise(tx.objectStore(ITEMS).get(id) as IDBRequest<SavedItem | undefined>);
  return result;
}

export async function getAllItems(): Promise<SavedItem[]> {
  const db = await openDb();
  const tx = db.transaction(ITEMS, 'readonly');
  const result = await requestToPromise(tx.objectStore(ITEMS).getAll() as IDBRequest<SavedItem[]>);
  const normalized = result.map((item) => {
    const next = withTagLabels(item);
    // Backfill the source URL for older entries that only stored the activity URN.
    if (!(next.url ?? '').trim()) {
      const derived = linkedInPostUrlForUrn(next.postUrn);
      if (derived) return { ...next, url: derived };
    }
    return next;
  });
  const legacy = normalized.filter((item, index) => {
    const original = result[index];
    return (
      !original.categories ||
      !original.categoryOverrides ||
      JSON.stringify(original.categories) !== JSON.stringify(item.categories) ||
      JSON.stringify(original.categoryOverrides) !== JSON.stringify(item.categoryOverrides) ||
      original.url !== item.url
    );
  });
  if (legacy.length > 0) {
    const write = db.transaction(ITEMS, 'readwrite');
    for (const item of legacy) write.objectStore(ITEMS).put(item);
    await transactionDone(write);
  }
  return normalized.sort((a, b) => b.savedAt - a.savedAt);
}

export async function getItemsByUrls(urls: string[]): Promise<Record<string, string>> {
  const wanted = new Set(urls);
  const items = await getAllItems();
  const out: Record<string, string> = {};
  for (const item of items) {
    if (wanted.has(item.url)) out[item.url] = item.id;
  }
  return out;
}

/**
 * Read-modify-write an item inside a single transaction so that concurrent
 * OCR/AI workers can't silently clobber each other's changes.
 */
export async function mutateItem(id: string, mutate: (item: SavedItem) => SavedItem | void): Promise<SavedItem | undefined> {
  const db = await openDb();
  const tx = db.transaction(ITEMS, 'readwrite');
  const store = tx.objectStore(ITEMS);
  let result: SavedItem | undefined;
  const request = store.get(id);
  request.onsuccess = () => {
    const current = request.result as SavedItem | undefined;
    if (!current) return;
    const next = mutate(current) ?? current;
    result = next;
    store.put(withTagLabels(next));
  };
  await transactionDone(tx);
  return result;
}

export async function updateItem(id: string, patch: Partial<SavedItem>): Promise<SavedItem | undefined> {
  return mutateItem(id, (item) => ({ ...item, ...patch, updatedAt: Date.now() }));
}

export async function deleteItem(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([ITEMS, SCREENSHOTS], 'readwrite');
  tx.objectStore(ITEMS).delete(id);
  tx.objectStore(SCREENSHOTS).delete(id);
  await transactionDone(tx);
}

export async function clearAllData(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([ITEMS, SCREENSHOTS], 'readwrite');
  tx.objectStore(ITEMS).clear();
  tx.objectStore(SCREENSHOTS).clear();
  await transactionDone(tx);
}

export async function putScreenshot(record: ScreenshotRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SCREENSHOTS, 'readwrite');
  tx.objectStore(SCREENSHOTS).put(record);
  await transactionDone(tx);
}

export async function getScreenshot(id: string): Promise<ScreenshotRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(SCREENSHOTS, 'readonly');
  return requestToPromise(tx.objectStore(SCREENSHOTS).get(id) as IDBRequest<ScreenshotRecord | undefined>);
}

export async function deleteScreenshot(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SCREENSHOTS, 'readwrite');
  tx.objectStore(SCREENSHOTS).delete(id);
  await transactionDone(tx);
}

export async function getAllScreenshots(): Promise<ScreenshotRecord[]> {
  const db = await openDb();
  const tx = db.transaction(SCREENSHOTS, 'readonly');
  return requestToPromise(tx.objectStore(SCREENSHOTS).getAll() as IDBRequest<ScreenshotRecord[]>);
}

export function toScreenshotInfo(record: ScreenshotRecord): ScreenshotInfo {
  const { blob: _blob, ...info } = record;
  return info;
}

/** Save a profile snapshot metadata record and its PDF blob atomically in one transaction. */
export async function saveProfileSnapshotWithPdf(
  snapshot: ProfileSnapshot,
  pdf: ProfileSnapshotPdfRecord,
): Promise<void> {
  if (!snapshot.id || snapshot.id !== pdf.id) {
    throw new Error('Profile snapshot metadata and PDF record must share a non-empty id.');
  }
  const db = await openDb();
  const tx = db.transaction([PROFILE_SNAPSHOTS, PROFILE_SNAPSHOT_PDFS], 'readwrite');
  tx.objectStore(PROFILE_SNAPSHOTS).put(snapshot);
  tx.objectStore(PROFILE_SNAPSHOT_PDFS).put(pdf);
  await transactionDone(tx);
}

export async function getProfileSnapshot(id: string): Promise<ProfileSnapshot | undefined> {
  const db = await openDb();
  const tx = db.transaction(PROFILE_SNAPSHOTS, 'readonly');
  return requestToPromise(tx.objectStore(PROFILE_SNAPSHOTS).get(id) as IDBRequest<ProfileSnapshot | undefined>);
}

export async function getAllProfileSnapshots(): Promise<ProfileSnapshot[]> {
  const db = await openDb();
  const tx = db.transaction(PROFILE_SNAPSHOTS, 'readonly');
  const rows = await requestToPromise(tx.objectStore(PROFILE_SNAPSHOTS).getAll() as IDBRequest<ProfileSnapshot[]>);
  return rows.sort((a, b) => b.capturedAt - a.capturedAt);
}

export async function getProfileSnapshotsByUrl(profileUrl: string): Promise<ProfileSnapshot[]> {
  const db = await openDb();
  const tx = db.transaction(PROFILE_SNAPSHOTS, 'readonly');
  const index = tx.objectStore(PROFILE_SNAPSHOTS).index('profileUrl');
  const rows = await requestToPromise(index.getAll(profileUrl) as IDBRequest<ProfileSnapshot[]>);
  return rows.sort((a, b) => b.capturedAt - a.capturedAt);
}

export async function getProfileSnapshotPdf(id: string): Promise<ProfileSnapshotPdfRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(PROFILE_SNAPSHOT_PDFS, 'readonly');
  return requestToPromise(tx.objectStore(PROFILE_SNAPSHOT_PDFS).get(id) as IDBRequest<ProfileSnapshotPdfRecord | undefined>);
}

export async function deleteProfileSnapshot(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([PROFILE_SNAPSHOTS, PROFILE_SNAPSHOT_PDFS], 'readwrite');
  tx.objectStore(PROFILE_SNAPSHOTS).delete(id);
  tx.objectStore(PROFILE_SNAPSHOT_PDFS).delete(id);
  await transactionDone(tx);
}

/** Update `lastCheckedAt` on an existing snapshot without touching its stored PDF blob. */
export async function updateProfileSnapshotLastChecked(
  id: string,
  lastCheckedAt: number,
): Promise<ProfileSnapshot | undefined> {
  const db = await openDb();
  const tx = db.transaction(PROFILE_SNAPSHOTS, 'readwrite');
  const store = tx.objectStore(PROFILE_SNAPSHOTS);
  let updated: ProfileSnapshot | undefined;
  const req = store.get(id);
  req.onsuccess = () => {
    const current = req.result as ProfileSnapshot | undefined;
    if (!current) return;
    updated = { ...current, lastCheckedAt };
    store.put(updated);
  };
  await transactionDone(tx);
  return updated;
}

/** Test helper: drop the cached connection so a fresh database can be opened. */
export function resetDbCacheForTests(): void {
  dbPromise = null;
}
