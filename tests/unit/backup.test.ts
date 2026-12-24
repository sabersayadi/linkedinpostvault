import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { readFileAsDataUrlMock } = vi.hoisted(() => ({ readFileAsDataUrlMock: vi.fn() }));
vi.mock('../../src/lib/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/lib/utils')>();
  return { ...actual, readFileAsDataUrl: readFileAsDataUrlMock };
});
import { backupFileName, buildBackup, importBackupText, sanitizeImportedItem } from '../../src/lib/backup';
import {
  clearAllData,
  deleteItem,
  getAllItems,
  getAllScreenshots,
  getScreenshot,
  mutateItem,
  putItem,
  putScreenshot,
  resetDbCacheForTests,
  saveItemWithScreenshot,
} from '../../src/lib/db';
import { setCategoryAssignment } from '../../src/lib/categories';
import { attachScreenshot } from '../../src/lib/items';
import type { SavedItem, ScreenshotRecord } from '../../src/lib/types';
import { dataUrlToBlob } from '../../src/lib/utils';
import { makeItem } from './helpers';

const DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function shotRecord(item: SavedItem): ScreenshotRecord {
  const blob = dataUrlToBlob(DATA_URL);
  return {
    id: item.id,
    width: 1,
    height: 1,
    mime: 'image/png',
    bytes: blob.size,
    capturedAt: item.savedAt,
    blob,
  };
}

beforeEach(async () => {
  readFileAsDataUrlMock.mockReset().mockResolvedValue(DATA_URL);
  resetDbCacheForTests();
  await clearAllData();
});

describe('db', () => {
  it('saves, reads, updates and deletes items with their screenshots', async () => {
    const item = makeItem({ text: 'Stored in IndexedDB' });
    expect(await getAllItems()).toEqual([]);

    const withShot = attachScreenshot(item, { id: item.id, width: 1, height: 1, mime: 'image/png', bytes: 70, capturedAt: item.savedAt });
    const record = shotRecord(item);
    await saveItemWithScreenshot(withShot, record);

    const all = await getAllItems();
    expect(all).toHaveLength(1);
    expect(all[0].text).toBe('Stored in IndexedDB');
    // Internal multi-entry index field is persisted alongside the item.
    expect((all[0] as SavedItem & { tagLabels?: string[] }).tagLabels).toEqual(expect.any(Array));
    const shot = await getScreenshot(item.id);
    expect(shot?.blob.size).toBeGreaterThan(0);
    expect(shot?.width).toBe(1);

    const updated = await mutateItem(item.id, (current) => ({ ...current, note: 'Edited in a transaction' }));
    expect(updated?.note).toBe('Edited in a transaction');
    expect((await getAllItems())[0].note).toBe('Edited in a transaction');
    // mutateItem for an unknown id is a quiet no-op.
    expect(await mutateItem('missing', (current) => current)).toBeUndefined();

    await deleteItem(item.id);
    expect(await getAllItems()).toEqual([]);
    expect(await getScreenshot(item.id)).toBeUndefined();
    expect(await getAllScreenshots()).toEqual([]);
  });

  it('persists automatic and owner category assignments across a fresh database read', async () => {
    const item = makeItem({ text: 'A guide with next steps for the team.' });
    const edited = setCategoryAssignment(item, 'Job Opportunity', true);
    await putItem(edited);
    resetDbCacheForTests();

    const stored = (await getAllItems())[0];
    expect(stored.categories).toEqual(['Learning', 'Action/Task', 'Job Opportunity']);
    expect(stored.categoryOverrides).toEqual({ include: ['Job Opportunity'], exclude: [] });
  });

  it('updates the tag index when an item is re-saved', async () => {
    const item = makeItem({ manualTags: ['First'] });
    await putItem(item);
    await putItem({ ...item, manualTags: ['Second'] });
    expect((await getAllItems())[0].manualTags).toEqual(['Second']);
  });

  it('clears all data', async () => {
    const item = makeItem();
    await saveItemWithScreenshot(attachScreenshot(item, { id: item.id, width: 1, height: 1, mime: 'image/png', bytes: 70, capturedAt: item.savedAt }), shotRecord(item));
    await clearAllData();
    expect(await getAllItems()).toEqual([]);
    expect(await getAllScreenshots()).toEqual([]);
  });
});

describe('backup export / import', () => {
  it('round-trips items and screenshots through JSON', async () => {
    const item = makeItem({ text: 'Round trip me', note: 'Keep this note', manualTags: ['Backup'], task: { title: 'Restore me' } });
    const withShot = attachScreenshot(item, { id: item.id, width: 1, height: 1, mime: 'image/png', bytes: 70, capturedAt: item.savedAt });
    withShot.ocr = { status: 'done', text: 'detected words', confidence: 91 };
    await saveItemWithScreenshot(withShot, shotRecord(item));
    const second = makeItem({ text: 'No screenshot link', kind: 'article', pageTitle: 'An article' });
    await putItem(second);

    const backup = await buildBackup();
    expect(backup.app).toBe('postvault');
    expect(backup.version).toBe(1);
    expect(backup.items).toHaveLength(2);
    expect(Object.keys(backup.screenshots)).toEqual([item.id]);
    expect(backup.screenshots[item.id].dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect('blob' in backup.screenshots[item.id].info).toBe(false);
    const text = JSON.stringify(backup);

    // Wipe and re-import.
    await clearAllData();
    resetDbCacheForTests();
    const result = await importBackupText(text);
    expect(result).toEqual({ items: 2, screenshots: 1 });

    const restored = await getAllItems();
    expect(restored).toHaveLength(2);
    const restoredItem = restored.find((entry) => entry.id === item.id)!;
    expect(restoredItem.note).toBe('Keep this note');
    expect(restoredItem.manualTags).toEqual(['Backup']);
    expect(restoredItem.task?.title).toBe('Restore me');
    expect(restoredItem.ocr).toMatchObject({ status: 'done', text: 'detected words', confidence: 91 });
    expect(restoredItem.hasScreenshot).toBe(true);
    expect(restoredItem.screenshot?.width).toBe(1);
    const restoredShot = await getScreenshot(item.id);
    expect(restoredShot?.blob.size).toBeGreaterThan(0);
    expect(restoredShot?.mime).toBe('image/png');
  });

  it('clears screenshot metadata when screenshot bytes cannot be exported', async () => {
    const item = makeItem({ text: 'Keep my categories and notes', note: 'Still available after import', manualTags: ['backup'] });
    const withShot = attachScreenshot(item, { id: item.id, width: 1, height: 1, mime: 'image/png', bytes: 70, capturedAt: item.savedAt });
    await saveItemWithScreenshot(withShot, shotRecord(item));
    readFileAsDataUrlMock.mockRejectedValueOnce(new Error('Unreadable screenshot'));

    const backup = await buildBackup();
    const exportedItem = backup.items.find((entry) => entry.id === item.id)!;
    expect(backup.screenshots).toEqual({});
    expect(exportedItem.hasScreenshot).toBe(false);
    expect(exportedItem.screenshot).toBeUndefined();
    expect(exportedItem.categories).toEqual(item.categories);
    expect(exportedItem.categoryOverrides).toEqual(item.categoryOverrides);
    expect(exportedItem.note).toBe(item.note);
    expect(exportedItem.manualTags).toEqual(item.manualTags);

    await clearAllData();
    resetDbCacheForTests();
    await importBackupText(JSON.stringify(backup));
    const restoredItem = (await getAllItems()).find((entry) => entry.id === item.id)!;
    expect(restoredItem.hasScreenshot).toBe(false);
    expect(restoredItem.screenshot).toBeUndefined();
    expect(restoredItem.categories).toEqual(item.categories);
    expect(restoredItem.categoryOverrides).toEqual(item.categoryOverrides);
    expect(restoredItem.note).toBe(item.note);
    expect(restoredItem.manualTags).toEqual(item.manualTags);
    expect(await getScreenshot(item.id)).toBeUndefined();
  });

  it('merges by id on a second import rather than duplicating', async () => {
    const item = makeItem({ text: 'Original' });
    await putItem(item);
    const backup = await buildBackup();
    const edited = { ...backup, items: backup.items.map((entry) => ({ ...entry, note: 'Edited in backup' })) };
    const result = await importBackupText(JSON.stringify(edited));
    expect(result.items).toBe(1);
    const all = await getAllItems();
    expect(all).toHaveLength(1);
    expect(all[0].note).toBe('Edited in backup');
  });

  it('rejects files that are not PostVault backups', async () => {
    await expect(importBackupText('not json')).rejects.toThrow('valid JSON');
    await expect(importBackupText('{"app":"other","items":[]}')).rejects.toThrow('isn’t a PostVault backup');
    await expect(importBackupText('{"app":"postvault"}')).rejects.toThrow('isn’t a PostVault backup');
    await expect(importBackupText('null')).rejects.toThrow('isn’t a PostVault backup');
  });

  it('skips invalid items and malformed screenshots but imports the rest', async () => {
    const good = makeItem({ text: 'Good item' });
    const backup = {
      app: 'postvault',
      version: 1,
      exportedAt: new Date().toISOString(),
      items: [good, { note: 'no url' }, 'garbage', null, { url: 'https://www.linkedin.com/feed/', text: 'Minimal item' }],
      screenshots: {
        [good.id]: { info: { width: 1 }, dataUrl: 'not-a-data-url' },
        bogus: { info: {}, dataUrl: DATA_URL },
      },
    };
    const result = await importBackupText(JSON.stringify(backup));
    expect(result.items).toBe(2);
    // The malformed screenshot is skipped; the orphan 'bogus' screenshot belongs to no item and is not restored.
    expect(result.screenshots).toBe(0);
    expect(await getScreenshot(good.id)).toBeUndefined();
    expect(await getScreenshot('bogus')).toBeUndefined();
    const all = await getAllItems();
    expect(all.map((entry) => entry.text).sort()).toEqual(['Good item', 'Minimal item']);
  });

  it('builds dated backup file names', () => {
    expect(backupFileName(new Date(2026, 0, 5))).toBe('postvault-backup-2026-01-05.json');
  });
});

describe('sanitizeImportedItem', () => {
  it('fills in defaults for partial/legacy items', () => {
    const item = sanitizeImportedItem({ url: ' https://www.linkedin.com/feed/ ', kind: 'weird', ocr: 'nope' });
    expect(item).not.toBeNull();
    expect(item!.id).toBeTruthy();
    expect(item!.kind).toBe('post');
    expect(item!.source).toBe('linkedin');
    expect(item!.author.name).toBe('LinkedIn');
    expect(item!.note).toBe('');
    expect(item!.comment).toBe('');
    expect(item!.manualTags).toEqual([]);
    expect(item!.autoTags).toEqual([]);
    expect(item!.hasScreenshot).toBe(false);
    expect(item!.ocr).toMatchObject({ status: 'skipped', text: '' });
    expect(item!.ai).toEqual({ status: 'idle', summary: undefined, model: undefined, error: undefined, processedAt: undefined });
    expect(item!.task).toBeUndefined();
    expect(item!.reminderAt).toBeNull();
    expect(item!.reminderNotifiedAt).toBeNull();
  });

  it('drops items without a usable url', () => {
    expect(sanitizeImportedItem(null)).toBeNull();
    expect(sanitizeImportedItem('string')).toBeNull();
    expect(sanitizeImportedItem({ text: 'no url' })).toBeNull();
    expect(sanitizeImportedItem({ url: '   ' })).toBeNull();
  });

  it('keeps valid nested structures and coerces bad statuses', () => {
    const item = sanitizeImportedItem({
      id: 'keep-me',
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:9/',
      kind: 'article',
      author: { name: 'Maya', headline: 'Coach' },
      ocr: { status: 'nonsense', text: 'abc', confidence: 'high' },
      ai: { status: 'done', summary: 'Short', model: 'm', processedAt: 123 },
      task: { title: '  Do the thing  ', dueAt: 555, done: true },
      reminderAt: 'tomorrow',
      isDemo: 'yes',
      manualTags: ['ok', 5, null],
      dismissedTags: ['hidden', 7],
    })!;
    expect(item.id).toBe('keep-me');
    expect(item.kind).toBe('article');
    expect(item.ocr).toMatchObject({ status: 'skipped', text: 'abc', confidence: undefined });
    expect(item.ai).toMatchObject({ status: 'done', summary: 'Short', model: 'm', processedAt: 123 });
    expect(item.task).toEqual({ title: 'Do the thing', dueAt: 555, done: true, completedAt: null });
    expect(item.reminderAt).toBeNull();
    expect(item.isDemo).toBeUndefined();
    expect(item.manualTags).toEqual(['ok']);
    expect(item.dismissedTags).toEqual(['hidden']);
  });
});
