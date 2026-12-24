/** Side-effectful item helpers used by the dashboard. */

import { analyzeImageBlob } from '../lib/capture';
import { putItem, putScreenshot } from '../lib/db';
import { applyItemEdits, attachScreenshot, normalizeTask } from '../lib/items';
import { sendMessage } from '../lib/messages';
import type { SavedItem, ScreenshotRecord } from '../lib/types';

/** Persist an edited item and tell the service worker (reminders / optional reprocessing). */
export async function persistItem(item: SavedItem, options: { reprocess?: boolean } = {}): Promise<SavedItem> {
  const next = { ...item, updatedAt: Date.now() };
  await putItem(next);
  void sendMessage({ type: 'ITEM_UPDATED', id: next.id, reprocess: options.reprocess ?? false });
  return next;
}

export function setTaskDone(item: SavedItem, done: boolean): SavedItem {
  if (!item.task) return item;
  return applyItemEdits(item, {
    task: { ...item.task, done, completedAt: done ? Date.now() : null },
  });
}

/** Set or clear a reminder. Clearing a delivered reminder resets its notified flag too. */
export function setReminder(item: SavedItem, reminderAt: number | null): SavedItem {
  const changed = (item.reminderAt ?? null) !== reminderAt;
  return applyItemEdits(item, {
    reminderAt,
    reminderNotifiedAt: changed || !reminderAt ? null : item.reminderNotifiedAt,
  });
}

export function snoozeReminder(item: SavedItem, until: number): SavedItem {
  return applyItemEdits(item, { reminderAt: until, reminderNotifiedAt: null });
}

/** Attach a user-picked image from disk as the item's screenshot and queue it for OCR. */
export async function attachUploadedScreenshot(item: SavedItem, blob: Blob): Promise<SavedItem> {
  const captured = await analyzeImageBlob(blob);
  const info = {
    id: item.id,
    width: captured.width,
    height: captured.height,
    mime: captured.mime,
    bytes: captured.bytes,
    brightness: captured.brightness,
    palette: captured.palette,
    capturedAt: Date.now(),
  };
  const record: ScreenshotRecord = { ...info, blob: captured.blob };
  const next = attachScreenshot(item, info);
  await putScreenshot(record);
  return persistItem(next, { reprocess: true });
}

export { normalizeTask };
