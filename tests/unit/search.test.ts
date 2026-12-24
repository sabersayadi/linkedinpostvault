import { describe, expect, it } from 'vitest';
import {
  collectTagStats,
  highlightTerms,
  parseQuery,
  searchItems,
  splitHighlight,
  type LibrarySort,
} from '../../src/lib/search';
import { DAY, HOUR, NOW, makeItem } from './helpers';

const maya = makeItem({
  text: 'Pricing experiments taught us more about activation than any roadmap review. #Pricing',
  note: 'Try the three-tier packaging test with the onboarding squad.',
  comment: 'The value metric insight is sharp.',
  manualTags: ['Experimentation'],
  task: { title: 'Draft pricing follow-up' },
  savedAt: NOW - 1 * HOUR,
});

const daniel = makeItem({
  author: { name: 'Daniel Okafor', headline: 'Engineering lead, platform teams' },
  url: 'https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000002/',
  text: 'We cut p95 latency by 40% by moving image resizing to an edge worker. #PlatformEngineering',
  note: 'Worth benchmarking our thumbnail pipeline.',
  task: { title: 'Benchmark edge image resizing', dueAt: NOW + DAY, done: true, completedAt: NOW - HOUR },
  reminderAt: NOW + 2 * DAY,
  savedAt: NOW - 3 * HOUR,
  ocrText: 'p95 latency: 412ms -> 247ms\nEdge hit ratio 93%\nCold start budget 50ms',
});

const priya = makeItem({
  author: { name: 'Priya Nair', headline: 'Recruiter & career coach' },
  url: 'https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000003/',
  text: 'A short note on hiring: write the scorecard before the first interview.',
  reminderAt: NOW + HOUR,
  savedAt: NOW - 5 * DAY,
});

const article = makeItem({
  kind: 'article',
  url: 'https://www.linkedin.com/pulse/pricing-saas-2026/',
  author: { name: 'Maya Chen', headline: 'Head of Product at Northstar Labs' },
  pageTitle: 'The Pricing Playbook for AI-Era SaaS',
  text: 'A field guide to packaging, value metrics and expansion revenue.',
  manualTags: ['Pricing'],
  savedAt: NOW - 9 * DAY,
});

const all = [maya, daniel, priya, article];

describe('parseQuery', () => {
  it('parses prefixes, phrases, exclusions and plain terms', () => {
    const parsed = parseQuery('tag:pricing "cold email" is:task -job from:Maya #B2B hello');
    expect(parsed.tags).toEqual(['pricing', 'b2b']);
    expect(parsed.phrases).toEqual(['cold email']);
    expect(parsed.terms).toEqual(['hello']);
    expect(parsed.excluded).toEqual(['job']);
    expect(parsed.authors).toEqual(['maya']);
    expect(parsed.flags).toEqual({ task: true });
  });

  it('understands quoted prefix values', () => {
    const parsed = parseQuery('tag:"product strategy" has:screenshot');
    expect(parsed.tags).toEqual(['product strategy']);
    expect(parsed.flags.screenshot).toBe(true);
  });

  it('maps is:todo to an open-task filter', () => {
    const parsed = parseQuery('is:todo');
    expect(parsed.flags.open).toBe(true);
    expect(parsed.flags.task).toBeUndefined();
  });

  it('treats unknown prefixes as plain text so searches never silently fail', () => {
    const parsed = parseQuery('foo:bar');
    expect(parsed.terms).toEqual(['foo:bar']);
  });
});

describe('searchItems', () => {
  it('requires every plain term across any searchable field (AND semantics)', () => {
    expect(searchItems(all, 'pricing onboarding', { now: NOW }).map((h) => h.item.id)).toEqual([maya.id]);
    expect(searchItems(all, 'pricing kubernetes', { now: NOW })).toHaveLength(0);
  });

  it('searches post text, notes, comments, tasks, authors and screenshot OCR', () => {
    expect(searchItems(all, 'roadmap', { now: NOW })[0].item.id).toBe(maya.id);
    expect(searchItems(all, 'squad', { now: NOW })[0].item.id).toBe(maya.id);
    expect(searchItems(all, 'value metric', { now: NOW })[0].item.id).toBe(maya.id);
    expect(searchItems(all, 'benchmarking', { now: NOW })[0].item.id).toBe(daniel.id);
    expect(searchItems(all, 'okafor', { now: NOW })[0].item.id).toBe(daniel.id);
    // Only present in OCR text.
    const ocrHit = searchItems(all, 'hit ratio', { now: NOW });
    expect(ocrHit.map((h) => h.item.id)).toEqual([daniel.id]);
    expect(ocrHit[0].matchedFields).toContain('screenshot text');
  });

  it('finds posts by tag, auto tag and manual tag', () => {
    expect(searchItems(all, 'tag:experimentation', { now: NOW }).map((h) => h.item.id)).toEqual([maya.id]);
    expect(searchItems(all, 'tag:"platform engineering"', { now: NOW }).map((h) => h.item.id)).toEqual([daniel.id]);
    expect(searchItems(all, 'tag:platform', { now: NOW }).map((h) => h.item.id)).toEqual([daniel.id]);
    expect(searchItems(all, '#pricing', { now: NOW }).map((h) => h.item.id).sort()).toEqual([maya.id, article.id].sort());
  });

  it('supports quoted phrases', () => {
    expect(searchItems(all, '"three-tier packaging"', { now: NOW })).toHaveLength(1);
    expect(searchItems(all, '"packaging three-tier"', { now: NOW })).toHaveLength(0);
  });

  it('supports exclusions', () => {
    const hits = searchItems(all, 'pricing -tier', { now: NOW }).map((h) => h.item.id);
    expect(hits).toEqual([article.id]);
  });

  it('filters by structured flags', () => {
    expect(searchItems(all, 'is:task', { now: NOW }).map((h) => h.item.id).sort()).toEqual([maya.id, daniel.id].sort());
    expect(searchItems(all, 'is:open', { now: NOW }).map((h) => h.item.id)).toEqual([maya.id]);
    expect(searchItems(all, 'is:done', { now: NOW }).map((h) => h.item.id)).toEqual([daniel.id]);
    expect(searchItems(all, 'is:reminder', { now: NOW }).map((h) => h.item.id).sort()).toEqual([daniel.id, priya.id].sort());
    expect(searchItems(all, 'has:screenshot', { now: NOW }).map((h) => h.item.id)).toEqual([daniel.id]);
    expect(searchItems(all, 'from:priya', { now: NOW }).map((h) => h.item.id)).toEqual([priya.id]);
    expect(searchItems(all, 'is:note', { now: NOW }).map((h) => h.item.id).sort()).toEqual([maya.id, daniel.id].sort());
  });

  it('filters by library chips and active tag', () => {
    expect(searchItems(all, '', { filter: 'task', now: NOW })).toHaveLength(2);
    expect(searchItems(all, '', { filter: 'reminder', now: NOW })).toHaveLength(2);
    expect(searchItems(all, '', { filter: 'screenshot', now: NOW }).map((h) => h.item.id)).toEqual([daniel.id]);
    expect(searchItems(all, '', { tag: 'Pricing', now: NOW }).map((h) => h.item.id).sort()).toEqual([maya.id, article.id].sort());
  });

  it('supports withinDays', () => {
    expect(searchItems(all, '', { withinDays: 2, now: NOW }).map((h) => h.item.id).sort()).toEqual([maya.id, daniel.id].sort());
  });

  it('sorts newest, oldest and by reminder time', () => {
    const ids = (sort: LibrarySort) => searchItems(all, '', { sort, now: NOW }).map((h) => h.item.id);
    expect(ids('newest')).toEqual([maya.id, daniel.id, priya.id, article.id]);
    expect(ids('oldest')).toEqual([article.id, priya.id, daniel.id, maya.id]);
    expect(ids('reminder')).toEqual([priya.id, daniel.id, maya.id, article.id]);
  });

  it('ranks tag/author hits above body-only hits when sorting by relevance', () => {
    const hits = searchItems(all, 'pricing', { sort: 'relevance', now: NOW });
    expect(hits[0].item.id).toBe(maya.id);
    expect(hits.map((h) => h.item.id)).toContain(article.id);
  });

  it('returns an empty list for a query nothing matches', () => {
    expect(searchItems(all, 'quantum basket weaving', { now: NOW })).toEqual([]);
  });

  it('returns everything for an empty query', () => {
    expect(searchItems(all, '   ', { now: NOW })).toHaveLength(4);
  });
});

describe('highlighting helpers', () => {
  it('extracts highlight terms without single-character noise', () => {
    expect(highlightTerms(parseQuery('a pricing "value metric" is:task'))).toEqual(['value metric', 'pricing']);
  });

  it('splits text into matched and unmatched parts, case-insensitively', () => {
    const parts = splitHighlight('Pricing experiments and PRICING pages', ['pricing']);
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['Pricing', 'PRICING']);
    expect(parts.map((p) => p.text).join('')).toBe('Pricing experiments and PRICING pages');
  });

  it('handles regex metacharacters in terms safely', () => {
    const parts = splitHighlight('Use C++ (really) today', ['c++', '(really)']);
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['C++', '(really)']);
  });

  it('returns the whole text when there are no usable terms', () => {
    expect(splitHighlight('hello', [])).toEqual([{ text: 'hello', match: false }]);
  });
});

describe('collectTagStats', () => {
  it('aggregates counts with manual precedence and sorts by frequency', () => {
    const stats = collectTagStats(all);
    const pricing = stats.find((s) => s.label.toLowerCase() === 'pricing');
    // Maya's #Pricing hashtag (auto) + the article's manual Pricing tag.
    expect(pricing).toMatchObject({ count: 2, manualCount: 1, autoCount: 1 });
    const experimentation = stats.find((s) => s.label === 'Experimentation');
    expect(experimentation).toMatchObject({ count: 1, manualCount: 1, autoCount: 0 });
    for (let i = 1; i < stats.length; i += 1) {
      expect(stats[i - 1].count).toBeGreaterThanOrEqual(stats[i].count);
    }
  });

  it('uses manual casing when a tag is both manual and auto elsewhere', () => {
    const stats = collectTagStats([mayanManual(), danielAuto()]);
    expect(stats.find((s) => s.label.toLowerCase() === 'pricing')).toMatchObject({ label: 'Pricing', count: 2, manualCount: 1, autoCount: 1 });
  });
});

function mayanManual() {
  return makeItem({ text: 'No tags generated here.', manualTags: ['Pricing'] });
}

function danielAuto() {
  return makeItem({ text: 'A #Pricing note to self.' });
}
