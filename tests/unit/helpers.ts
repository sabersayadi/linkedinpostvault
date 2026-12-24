import { createItem, type NewItemInput } from '../../src/lib/items';
import { autoTagsForItem } from '../../src/lib/tags';
import { randomUUID } from 'node:crypto';

/** Node's crypto.randomUUID is available, but jsdom-style environments in tests may not expose it on globalThis. */
if (typeof globalThis.crypto === 'undefined' || typeof globalThis.crypto.randomUUID !== 'function') {
  Object.defineProperty(globalThis, 'crypto', {
    value: { randomUUID },
    configurable: true,
  });
}

/** A fixed "now" for deterministic tests: Wed 17 Jun 2026, 10:00 local time. */
export const NOW = new Date(2026, 5, 17, 10, 0, 0, 0).getTime();
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export function makeItem(overrides: Partial<NewItemInput> & { ocrText?: string } = {}) {
  const { ocrText, ...input } = overrides;
  const item = createItem({
    url: 'https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000001/',
    author: { name: 'Maya Chen', headline: 'Head of Product at Northstar Labs' },
    text: 'Pricing experiments taught us more about activation than any roadmap review.',
    savedAt: NOW - 2 * HOUR,
    ...input,
  });
  if (ocrText) {
    item.hasScreenshot = true;
    item.ocr = { status: 'done', text: ocrText };
    // Mirrors the background pipeline: auto tags are recomputed once OCR finishes.
    item.autoTags = autoTagsForItem(item);
  }
  return item;
}
