import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllData,
  DB_NAME,
  deleteProfileSnapshot,
  getAllItems,
  getAllProfileSnapshots,
  getProfileSnapshot,
  getProfileSnapshotPdf,
  getProfileSnapshotsByUrl,
  getScreenshot,
  openDb,
  resetDbCacheForTests,
  saveProfileSnapshotWithPdf,
  updateProfileSnapshotLastChecked,
} from '../../src/lib/db';
import { importBackupText, BACKUP_APP, BACKUP_VERSION } from '../../src/lib/backup';
import type { ProfileSnapshot, ProfileSnapshotPdfRecord } from '../../src/lib/types';

async function deleteDb(): Promise<void> {
  resetDbCacheForTests();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

function makeSnapshot(id: string, overrides: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  return {
    id,
    profileUrl: 'https://www.linkedin.com/in/sabers/',
    name: 'Sami Sayadi',
    headline: 'Staff Engineer',
    capturedAt: 1735300000000,
    pageCount: 7,
    pdfBytes: 12,
    sections: {
      experience: [{ company: 'Acme', title: 'Engineer', dateRange: '2022 - Present' }],
      education: [{ school: 'Sorbonne', degree: 'MSc', field: 'CS', dates: '2014 - 2016' }],
      certifications: [],
    },
    ...overrides,
  };
}

function makePdf(id: string, content = '%PDF-1.7\n'): ProfileSnapshotPdfRecord {
  const bytes = new TextEncoder().encode(content);
  return {
    id,
    mime: 'application/pdf',
    bytes: bytes.byteLength,
    blob: new Blob([bytes], { type: 'application/pdf' }),
  };
}

describe('profile snapshot local storage', () => {
  beforeEach(async () => {
    await deleteDb();
  });

  it('stores multiple snapshots for the same profile without overwriting earlier ones (REQ-03)', async () => {
    const s1 = makeSnapshot('snap-1', { capturedAt: 1000, headline: 'Senior Engineer' });
    const s2 = makeSnapshot('snap-2', { capturedAt: 2000, headline: 'Staff Engineer' });

    await saveProfileSnapshotWithPdf(s1, makePdf('snap-1', '%PDF-1.7 first'));
    await saveProfileSnapshotWithPdf(s2, makePdf('snap-2', '%PDF-1.7 second'));

    const list = await getProfileSnapshotsByUrl('https://www.linkedin.com/in/sabers/');
    expect(list.map((s) => s.id)).toEqual(['snap-2', 'snap-1']);
    expect(list[1].headline).toBe('Senior Engineer');
    expect(list[0].headline).toBe('Staff Engineer');

    const pdf1 = await getProfileSnapshotPdf('snap-1');
    const pdf2 = await getProfileSnapshotPdf('snap-2');
    expect(await pdf1?.blob.text()).toBe('%PDF-1.7 first');
    expect(await pdf2?.blob.text()).toBe('%PDF-1.7 second');
  });

  it('keeps metadata and PDF intact after closing and reopening the database (REQ-18)', async () => {
    const snap = makeSnapshot('snap-reload');
    await saveProfileSnapshotWithPdf(snap, makePdf('snap-reload', '%PDF-1.7 reload-ok'));

    const db = await openDb();
    db.close();
    resetDbCacheForTests();

    const loaded = await getProfileSnapshot('snap-reload');
    const loadedPdf = await getProfileSnapshotPdf('snap-reload');
    expect(loaded).toEqual(snap);
    expect(await loadedPdf?.blob.text()).toBe('%PDF-1.7 reload-ok');
  });

  it('rolls back atomically on transaction failure so no orphaned metadata or blob remains (REQ-09)', async () => {
    const snap = makeSnapshot('snap-fail');
    // Force an invalid keyPath (missing id on pdf record) inside the second put of the same tx.
    const brokenPdf = { ...makePdf('snap-fail'), id: '' } as ProfileSnapshotPdfRecord;
    await expect(saveProfileSnapshotWithPdf(snap, brokenPdf)).rejects.toThrow();

    // Also test a real IndexedDB transaction abort during the second store write.
    const db = await openDb();
    const origTx = db.transaction.bind(db);
    db.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
      const tx = origTx(storeNames, mode);
      const origStore = tx.objectStore.bind(tx);
      tx.objectStore = ((name: string) => {
        const store = origStore(name);
        if (name === 'profileSnapshotPdfs') {
          const origPut = store.put.bind(store);
          store.put = (() => {
            tx.abort();
            return origPut(makePdf('snap-abort'));
          }) as typeof store.put;
        }
        return store;
      }) as typeof tx.objectStore;
      return tx;
    }) as typeof db.transaction;

    await expect(
      saveProfileSnapshotWithPdf(makeSnapshot('snap-abort'), makePdf('snap-abort')),
    ).rejects.toThrow();

    // Restore original transaction method and verify zero orphaned records.
    db.transaction = origTx;
    expect(await getAllProfileSnapshots()).toEqual([]);
    expect(await getProfileSnapshotPdf('snap-abort')).toBeUndefined();
  });

  it('preserves profile snapshots across post clearAllData and post JSON backup restore (INV-03)', async () => {
    const snap = makeSnapshot('snap-keep');
    await saveProfileSnapshotWithPdf(snap, makePdf('snap-keep', '%PDF-1.7 keep'));

    await clearAllData();
    await importBackupText(
      JSON.stringify({
        app: BACKUP_APP,
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        items: [],
        screenshots: {},
      }),
    );

    const loaded = await getProfileSnapshot('snap-keep');
    const loadedPdf = await getProfileSnapshotPdf('snap-keep');
    expect(loaded?.id).toBe('snap-keep');
    expect(await loadedPdf?.blob.text()).toBe('%PDF-1.7 keep');
  });

  it('rejects empty-string ids on both snapshot and pdf records', async () => {
    await expect(saveProfileSnapshotWithPdf(makeSnapshot(''), makePdf(''))).rejects.toThrow(/non-empty id/i);
    expect(await getAllProfileSnapshots()).toEqual([]);
  });

  it('deletes snapshot metadata and PDF blob atomically via deleteProfileSnapshot', async () => {
    const snap = makeSnapshot('snap-del');
    await saveProfileSnapshotWithPdf(snap, makePdf('snap-del', '%PDF-1.7 del'));
    expect(await getProfileSnapshot('snap-del')).toBeDefined();
    expect(await getProfileSnapshotPdf('snap-del')).toBeDefined();

    await deleteProfileSnapshot('snap-del');
    expect(await getProfileSnapshot('snap-del')).toBeUndefined();
    expect(await getProfileSnapshotPdf('snap-del')).toBeUndefined();
  });

  it('updates lastCheckedAt on an unchanged snapshot without touching its stored PDF blob (Option A)', async () => {
    const snap = makeSnapshot('snap-check', { capturedAt: 1000 });
    await saveProfileSnapshotWithPdf(snap, makePdf('snap-check', '%PDF-1.7 keep-me'));

    const updated = await updateProfileSnapshotLastChecked('snap-check', 5000);
    expect(updated?.lastCheckedAt).toBe(5000);
    expect(updated?.capturedAt).toBe(1000);
    const loadedPdf = await getProfileSnapshotPdf('snap-check');
    expect(await loadedPdf?.blob.text()).toBe('%PDF-1.7 keep-me');
  });

  it('upgrades an existing v1 database to v2 without losing posts or screenshots', async () => {
    // Seed a real v1 database with items and screenshots stores.
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('items', { keyPath: 'id' });
        db.createObjectStore('screenshots', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['items', 'screenshots'], 'readwrite');
        tx.objectStore('items').put({
          id: 'post-v1',
          kind: 'post',
          source: 'linkedin',
          url: 'https://www.linkedin.com/posts/test-1',
          author: { name: 'Maya Chen' },
          text: 'Existing v1 post',
          savedAt: 1000,
          createdAt: 1000,
          updatedAt: 1000,
          note: '',
          comment: '',
          manualTags: [],
          autoTags: [],
          aiTags: [],
          dismissedTags: [],
          hasScreenshot: true,
          ocr: { status: 'skipped', text: '' },
          ai: { status: 'disabled' },
        });
        tx.objectStore('screenshots').put({
          id: 'post-v1',
          width: 100,
          height: 100,
          mime: 'image/jpeg',
          bytes: 4,
          capturedAt: 1000,
          blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' }),
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });

    resetDbCacheForTests();
    await saveProfileSnapshotWithPdf(makeSnapshot('snap-v2'), makePdf('snap-v2', '%PDF-1.7 v2'));

    const items = await getAllItems();
    const shot = await getScreenshot('post-v1');
    const snap = await getProfileSnapshot('snap-v2');
    expect(items.map((i) => i.id)).toEqual(['post-v1']);
    expect(shot?.id).toBe('post-v1');
    expect(snap?.id).toBe('snap-v2');
  });
});
