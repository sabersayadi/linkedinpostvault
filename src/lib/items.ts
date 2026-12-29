import { withCategoryAssignments } from './categories';
import { autoTagsForItem, normalizeTag } from './tags';
import type { Author, ItemKind, SavedItem, ScreenshotInfo, Task } from './types';
import { resolveLinkedInRedirectUrl, uid } from './utils';

export interface NewItemInput {
  kind?: ItemKind;
  url: string;
  postUrn?: string;
  links?: string[];
  author?: Partial<Author>;
  text?: string;
  pageTitle?: string;
  note?: string;
  comment?: string;
  manualTags?: string[];
  task?: Partial<Task> | null;
  reminderAt?: number | null;
  screenshot?: ScreenshotInfo | null;
  isDemo?: boolean;
  savedAt?: number;
}

export interface PostCaptureValues {
  text?: string;
  url?: string;
  authorName?: string;
  links?: string[];
}

export const POST_CAPTURE_FIELDS = ['post text', 'source URL', 'author', 'outbound links'] as const;

export function missingPostCaptureFields(values: PostCaptureValues): string[] {
  const missing: string[] = [];
  if (!values.text?.trim()) missing.push('post text');
  if (!values.url?.trim()) missing.push('source URL');
  if (!values.authorName?.trim()) missing.push('author');
  if (!values.links?.length) missing.push('outbound links');
  return missing;
}

export function cleanOutboundLinks(links: string[] | undefined, sourceUrl: string): string[] {
  const seen = new Set<string>();
  const source = comparableUrl(sourceUrl);
  const cleaned: string[] = [];
  for (const raw of links ?? []) {
    if (typeof raw !== 'string') continue;
    let url: URL;
    try {
      url = new URL(resolveLinkedInRedirectUrl(raw));
    } catch {
      continue;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    const href = url.href;
    const key = comparableUrl(href);
    if (!key || key === source || seen.has(href)) continue;
    seen.add(href);
    cleaned.push(href);
  }
  return cleaned;
}

function comparableUrl(raw: string): string {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    const path = url.pathname.replace(/\/+$/, '');
    const isLinkedIn = /(^|\.)linkedin\.com$/i.test(url.hostname);
    return `${url.protocol}//${url.hostname.toLowerCase()}${url.port ? `:${url.port}` : ''}${path}${isLinkedIn ? '' : url.search}`;
  } catch {
    return '';
  }
}

export function cleanManualTags(tags: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags ?? []) {
    const label = normalizeTag(raw);
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

export function normalizeTask(task: Partial<Task> | null | undefined): Task | undefined {
  const title = (task?.title ?? '').trim();
  if (!title) return undefined;
  return {
    title: title.slice(0, 280),
    dueAt: task?.dueAt ?? null,
    done: Boolean(task?.done),
    completedAt: task?.done ? task.completedAt ?? Date.now() : null,
  };
}

export function createItem(input: NewItemInput): SavedItem {
  const now = input.savedAt ?? Date.now();
  const hasScreenshot = Boolean(input.screenshot);
  const item: SavedItem = {
    id: uid(),
    kind: input.kind ?? 'post',
    source: 'linkedin',
    url: input.url,
    postUrn: input.postUrn,
    links: cleanOutboundLinks(input.links, input.url),
    author: {
      name: input.author?.name?.trim() || 'LinkedIn',
      headline: input.author?.headline?.trim() || undefined,
      profileUrl: input.author?.profileUrl || undefined,
      country: input.author?.country?.trim() || undefined,
      avatarDataUrl: input.author?.avatarDataUrl || undefined,
    },
    text: (input.text ?? '').trim(),
    pageTitle: input.pageTitle,
    savedAt: now,
    createdAt: now,
    updatedAt: now,
    note: (input.note ?? '').trim(),
    comment: (input.comment ?? '').trim(),
    manualTags: cleanManualTags(input.manualTags),
    autoTags: [],
    aiTags: [],
    dismissedTags: [],
    hasScreenshot,
    screenshot: input.screenshot ?? undefined,
    ocr: hasScreenshot ? { status: 'pending', text: '' } : { status: 'skipped', text: '' },
    ai: { status: 'idle' },
    task: normalizeTask(input.task),
    reminderAt: input.reminderAt ?? null,
    reminderNotifiedAt: null,
    isDemo: input.isDemo,
  };
  item.autoTags = autoTagsForItem(item);
  return withCategoryAssignments(item);
}

/** Apply edits, recompute local auto tags and categories, and update the timestamp. */
export function applyItemEdits(item: SavedItem, patch: Partial<SavedItem>): SavedItem {
  const next: SavedItem = { ...item, ...patch, updatedAt: Date.now() };
  if (patch.task !== undefined) next.task = normalizeTask(patch.task);
  if (patch.manualTags !== undefined) next.manualTags = cleanManualTags(patch.manualTags);
  next.autoTags = autoTagsForItem(next);
  return withCategoryAssignments(next);
}

/** Remove one visible tag. Manual tags are dropped; auto/AI tags are dismissed. */
export function removeTagFromItem(item: SavedItem, label: string): SavedItem {
  const key = label.toLowerCase();
  const isManual = item.manualTags.some((t) => t.toLowerCase() === key);
  if (isManual) {
    return applyItemEdits(item, { manualTags: item.manualTags.filter((t) => t.toLowerCase() !== key) });
  }
  const dismissed = new Set(item.dismissedTags.map((t) => t.toLowerCase()));
  dismissed.add(key);
  return { ...item, dismissedTags: [...dismissed], updatedAt: Date.now() };
}

/** Add a manual tag and un-dismiss it if it was previously hidden. */
export function addTagToItem(item: SavedItem, raw: string): SavedItem {
  const label = normalizeTag(raw);
  if (!label) return item;
  const key = label.toLowerCase();
  const exists =
    item.manualTags.some((t) => t.toLowerCase() === key) ||
    item.autoTags.some((t) => t.label.toLowerCase() === key) ||
    item.aiTags.some((t) => t.label.toLowerCase() === key);
  // If it exists as auto, keep the existing tag instead of duplicating it manually.
  if (exists) {
    return { ...item, dismissedTags: item.dismissedTags.filter((t) => t.toLowerCase() !== key), updatedAt: Date.now() };
  }
  return applyItemEdits(item, { manualTags: [...item.manualTags, label] });
}

function normalizeCaptureValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Find an existing capture of the same post. Matches on a real source URL,
 * a real activity URN, or the same author + post text. Two posts with no URL
 * and no URN are only treated as duplicates when both author and text match;
 * an empty URL is never by itself a duplicate key.
 */
export function findDuplicateCapture(
  items: SavedItem[],
  target: { sourceUrl: string; postUrn?: string; authorName: string; text: string },
): SavedItem | undefined {
  const author = normalizeCaptureValue(target.authorName);
  const text = normalizeCaptureValue(target.text);
  return items.find((item) => {
    if (target.sourceUrl && item.url === target.sourceUrl) return true;
    if (target.postUrn && item.postUrn === target.postUrn) return true;
    if (!author || !text) return false;
    return normalizeCaptureValue(item.author?.name ?? '') === author && normalizeCaptureValue(item.text ?? '') === text;
  });
}

/** Mark an item as having a freshly captured full-post screenshot (automatic OCR is skipped on full screenshots). */
export function attachScreenshot(item: SavedItem, info: ScreenshotInfo): SavedItem {
  const next: SavedItem = {
    ...item,
    hasScreenshot: true,
    screenshot: info,
    ocr: { status: 'skipped', text: '' },
  };
  next.autoTags = autoTagsForItem(next);
  return next;
}

export function isProcessing(item: SavedItem): boolean {
  if (item.hasScreenshot && ['pending', 'processing'].includes(item.ocr.status)) return true;
  if (item.ai.status === 'processing') return true;
  return false;
}

export function hasOpenTask(item: SavedItem): boolean {
  return Boolean(item.task?.title && !item.task.done);
}

/** Next upcoming reminder timestamp, or null. */
export function upcomingReminder(item: SavedItem, now = Date.now()): number | null {
  return item.reminderAt && item.reminderAt > now ? item.reminderAt : null;
}
