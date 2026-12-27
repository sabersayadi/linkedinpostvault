import { describe, expect, it } from 'vitest';
import { RECENT_SAVES_LIMIT, displayAuthor, recentExcerpt, selectRecentItems } from '../../src/lib/recent';
import { NOW, makeItem } from './helpers';

describe('recent saves helpers', () => {
  it('returns the 10 newest items in newest-first order', () => {
    const items = Array.from({ length: 14 }, (_, index) =>
      makeItem({ savedAt: NOW + index * 1000, text: `Post number ${index}`, author: { name: `Author ${index}` } }),
    );
    // Shuffle the input so ordering does not depend on the caller.
    const shuffled = [items[5], items[0], items[13], ...items.slice(1, 5), ...items.slice(6, 13)];
    const recent = selectRecentItems(shuffled);
    expect(recent).toHaveLength(RECENT_SAVES_LIMIT);
    expect(recent.map((item) => item.author.name)).toEqual([
      'Author 13',
      'Author 12',
      'Author 11',
      'Author 10',
      'Author 9',
      'Author 8',
      'Author 7',
      'Author 6',
      'Author 5',
      'Author 4',
    ]);
  });

  it('returns every item when fewer than the limit exist and respects a custom limit', () => {
    const items = [makeItem({ savedAt: NOW - 1000 }), makeItem({ savedAt: NOW })];
    expect(selectRecentItems(items).map((item) => item.savedAt)).toEqual([NOW, NOW - 1000]);
    expect(selectRecentItems(items, 1)).toHaveLength(1);
    expect(selectRecentItems([], 5)).toEqual([]);
  });

  it('builds a compact single-line excerpt and handles empty text', () => {
    const item = makeItem({ text: '  First line\n\nsecond   line that keeps going for a while so it needs to be shortened for the side panel list.  ' });
    const excerpt = recentExcerpt(item, 40);
    expect(excerpt).not.toContain('\n');
    expect(excerpt.length).toBeLessThanOrEqual(41);
    expect(recentExcerpt(makeItem({ text: '   ' }))).toBe('No text captured.');
  });

  it('falls back when the author name is missing', () => {
    expect(displayAuthor(makeItem({ author: { name: '  Maya Chen  ' } }))).toBe('Maya Chen');
    expect(displayAuthor({ author: { name: '   ' } })).toBe('Unknown author');
    expect(displayAuthor({ author: { name: '' } }, 'Post')).toBe('Post');
  });
});
