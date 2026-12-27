import { truncate } from './utils';
import type { SavedItem } from './types';

export const RECENT_SAVES_LIMIT = 10;
export const RECENT_EXCERPT_MAX = 96;

/** Pick the newest saved items for the compact side-panel list. */
export function selectRecentItems(items: readonly SavedItem[], limit = RECENT_SAVES_LIMIT): SavedItem[] {
  return [...items].sort((a, b) => b.savedAt - a.savedAt).slice(0, Math.max(0, limit));
}

/** Short single-line excerpt for a recent-save row. */
export function recentExcerpt(item: SavedItem, max = RECENT_EXCERPT_MAX): string {
  const text = item.text.replace(/\s+/g, ' ').trim();
  return text ? truncate(text, max) : 'No text captured.';
}

/** Author label for a recent-save row or capture notice. */
export function displayAuthor(item: Pick<SavedItem, 'author'>, fallback = 'Unknown author'): string {
  return item.author?.name?.trim() || fallback;
}
