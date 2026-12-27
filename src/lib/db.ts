import { assignedCategories, categoryOverridesFor } from './categories';
import { effectiveTags } from './tags';
import type { SavedItem, ScreenshotInfo, ScreenshotRecord } from './types';
import { linkedInPostUrlForUrn } from './utils';

export const DB_NAME = 'postvault';
export const DB_VERSION = 1;
const ITEMS = 'items';
const SCREENSHOTS = 'screenshots';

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
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open the local database.'));
    request.onblocked = () => reject(new Error('The local database is blocked by another tab.'));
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

/** Test helper: drop the cached connection so a fresh database can be opened. */
export function resetDbCacheForTests(): void {
  dbPromise = null;
}
