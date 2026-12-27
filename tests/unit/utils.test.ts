import { describe, expect, it } from 'vitest';
import { originPatternForUrl, isValidAiConfig } from '../../src/lib/settings';
import { DEFAULT_SETTINGS } from '../../src/lib/types';
import {
  canonicalizeLinkedInUrl,
  dataUrlToBlob,
  eligibleFallbackPageUrl,
  formatDateTime,
  formatDueDate,
  formatRelativeTime,
  fromDateInput,
  fromDatetimeLocal,
  initials,
  isLinkedInUrl,
  linkedInActivityUrn,
  linkedInPostUrlForUrn,
  nextMondayMorning,
  normalizeManualSourceUrl,
  resolveLinkedInRedirectUrl,
  sourceUrlForItem,
  toDateInput,
  toDatetimeLocal,
  tomorrowMorning,
  truncate,
} from '../../src/lib/utils';
import { NOW } from './helpers';

describe('linkedin url helpers', () => {
  it('canonicalises feed update URLs', () => {
    expect(canonicalizeLinkedInUrl('https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678?foo=bar')).toBe(
      'https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/',
    );
    expect(canonicalizeLinkedInUrl('https://www.linkedin.com/posts/maya-chen_pricing-activity-7123-abc')).toBe(
      'https://www.linkedin.com/posts/maya-chen_pricing-activity-7123-abc/',
    );
    expect(canonicalizeLinkedInUrl('https://example.com/x')).toBe('https://example.com/x');
  });

  it('unwraps LinkedIn safety redirects to the final destination', () => {
    const wrapped =
      'https://www.linkedin.com/safety/go/?url=https%3A%2F%2Fguides.example.org%2Fpricing%3Fref%3Dli&urlhash=abc123';
    expect(resolveLinkedInRedirectUrl(wrapped)).toBe('https://guides.example.org/pricing?ref=li');
    expect(canonicalizeLinkedInUrl(wrapped)).toBe('https://guides.example.org/pricing?ref=li');
    expect(resolveLinkedInRedirectUrl('https://www.linkedin.com/safety/go/?urlhash=missing')).toBe('');
    expect(resolveLinkedInRedirectUrl('https://docs.example.com/guide')).toBe('https://docs.example.com/guide');
  });

  it('detects linkedin domains', () => {
    expect(isLinkedInUrl('https://www.linkedin.com/feed/')).toBe(true);
    expect(isLinkedInUrl('https://linkedin.com/')).toBe(true);
    expect(isLinkedInUrl('https://notlinkedin.com/')).toBe(false);
    expect(isLinkedInUrl('chrome://extensions')).toBe(false);
    expect(isLinkedInUrl(undefined)).toBe(false);
  });

  it('extracts activity urns', () => {
    expect(linkedInActivityUrn('urn:li:activity:7123456789012345678')).toBe('urn:li:activity:7123456789012345678');
    expect(linkedInActivityUrn('urn:li:share:7123')).toBe('urn:li:share:7123');
    expect(linkedInActivityUrn('urn:li:fsd_profile:123')).toBeUndefined();
    expect(linkedInActivityUrn(null)).toBeUndefined();
  });

  it('derives activity urns from live /posts/ permalinks and URL-encoded URNs', () => {
    expect(
      linkedInActivityUrn('https://www.linkedin.com/posts/maya-chen_pricing-lessons-activity-7123456789012345678-AbCd/?utm_source=share'),
    ).toBe('urn:li:activity:7123456789012345678');
    expect(
      linkedInActivityUrn('https://www.linkedin.com/posts/dimeet_the-british-business-bank-has-made-its-share-7541485172614062081-BjiY/?utm_source=social_share_send'),
    ).toBe('urn:li:share:7541485172614062081');
    expect(
      linkedInActivityUrn('https://www.linkedin.com/posts/maya-chen_slug-ugcPost-7123456789012345679-xyz'),
    ).toBe('urn:li:ugcPost:7123456789012345679');
    expect(linkedInActivityUrn('https://www.linkedin.com/feed/update/urn%3Ali%3Aactivity%3A7541485172614062082/')).toBe(
      'urn:li:activity:7541485172614062082',
    );
    expect(linkedInActivityUrn('https://www.linkedin.com/posts/maya-chen_short-activity-7123-abc')).toBeUndefined();
    expect(linkedInActivityUrn('https://example.com/activity-7123456789012345678')).toBeUndefined();
  });

  it('builds a canonical post URL and backfills empty item URLs from the URN', () => {
    expect(linkedInPostUrlForUrn('urn:li:activity:7123456789012345678')).toBe(
      'https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/',
    );
    expect(linkedInPostUrlForUrn('not-a-urn')).toBe('');
    expect(sourceUrlForItem({ url: 'https://www.linkedin.com/posts/x_activity-7123456789012345678/', postUrn: 'urn:li:activity:1' })).toBe(
      'https://www.linkedin.com/posts/x_activity-7123456789012345678/',
    );
    expect(sourceUrlForItem({ url: '', postUrn: 'urn:li:activity:7123456789012345678' })).toBe(
      'https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/',
    );
    expect(sourceUrlForItem({ url: '', postUrn: undefined })).toBe('');
  });
});

describe('formatting helpers', () => {
  it('truncates on word boundaries', () => {
    expect(truncate('short text', 40)).toBe('short text');
    // Prefers cutting at the last word boundary instead of splitting "fox".
    expect(truncate('The quick brown fox jumps over the lazy dog', 20)).toBe('The quick brown…');
    expect(truncate('supercalifragilisticexpialidocious', 10)).toBe('supercali…');
  });

  it('computes initials', () => {
    expect(initials('Maya Chen')).toBe('MC');
    expect(initials('Daniel Okafor Smith')).toBe('DS');
    expect(initials('Priya')).toBe('PR');
    expect(initials('   ')).toBe('in');
  });

  it('formats relative times', () => {
    expect(formatRelativeTime(NOW - 10_000, NOW)).toBe('Just now');
    expect(formatRelativeTime(NOW - 5 * 60_000, NOW)).toBe('5m ago');
    expect(formatRelativeTime(NOW - 3 * 3_600_000, NOW)).toBe('3h ago');
    expect(formatRelativeTime(NOW - 26 * 3_600_000, NOW)).toBe('Yesterday');
    expect(formatRelativeTime(NOW - 3 * 86_400_000, NOW)).toBe('3d ago');
  });

  it('formats due dates and datetimes relative to today', () => {
    expect(formatDueDate(NOW - 2 * 86_400_000, NOW)).toMatch(/^Overdue ·/);
    expect(formatDueDate(NOW, NOW)).toBe('Due today');
    expect(formatDueDate(NOW + 86_400_000, NOW)).toBe('Due tomorrow');
    expect(formatDueDate(NOW + 5 * 86_400_000, NOW)).toMatch(/^Due [A-Z][a-z]{2},/);
    expect(formatDateTime(NOW, NOW)).toMatch(/^Today, /);
    expect(formatDateTime(NOW + 86_400_000, NOW)).toMatch(/^Tomorrow, /);
    expect(formatDateTime(NOW - 86_400_000, NOW)).toMatch(/^Yesterday, /);
  });
});

describe('date input helpers', () => {
  it('round-trips datetime-local values', () => {
    const ts = new Date(2026, 5, 18, 9, 30, 0, 0).getTime();
    const value = toDatetimeLocal(ts);
    expect(value).toBe('2026-06-18T09:30');
    expect(fromDatetimeLocal(value)).toBe(ts);
    expect(fromDatetimeLocal('')).toBeNull();
    expect(fromDatetimeLocal('garbage')).toBeNull();
    expect(toDatetimeLocal(null)).toBe('');
  });

  it('stores date-only values at 5pm local time and round-trips them', () => {
    const ts = fromDateInput('2026-06-20')!;
    expect(new Date(ts).getHours()).toBe(17);
    expect(toDateInput(ts)).toBe('2026-06-20');
    expect(fromDateInput('')).toBeNull();
    expect(toDateInput(undefined)).toBe('');
  });

  it('computes quick reminder presets', () => {
    const tomorrow = new Date(tomorrowMorning(NOW));
    expect(tomorrow.getDate()).toBe(new Date(NOW).getDate() + 1);
    expect(tomorrow.getHours()).toBe(9);
    expect(tomorrow.getMinutes()).toBe(0);
    const monday = new Date(nextMondayMorning(NOW));
    expect(monday.getDay()).toBe(1);
    expect(monday.getHours()).toBe(9);
    expect(monday.getTime()).toBeGreaterThan(NOW);
    // From a Monday, "next Monday" means the following week.
    const onMonday = new Date(2026, 5, 15, 12, 0, 0).getTime();
    expect(new Date(nextMondayMorning(onMonday)).getDate()).toBe(22);
  });
});

describe('ai settings helpers', () => {
  it('derives origin match patterns from base urls', () => {
    expect(originPatternForUrl('https://api.openai.com/v1')).toBe('https://api.openai.com/*');
    expect(originPatternForUrl('http://localhost:11434/v1/')).toBe('http://localhost:11434/*');
    expect(originPatternForUrl('not a url')).toBeNull();
    expect(originPatternForUrl('ftp://example.com')).toBeNull();
  });

  it('validates AI config', () => {
    const base = { ...DEFAULT_SETTINGS, aiEnabled: true, aiApiKey: 'sk-x', aiModel: 'm', aiBaseUrl: 'https://api.example.com/v1' };
    expect(isValidAiConfig(base)).toBe(true);
    expect(isValidAiConfig({ ...base, aiEnabled: false })).toBe(false);
    expect(isValidAiConfig({ ...base, aiApiKey: '  ' })).toBe(false);
    expect(isValidAiConfig({ ...base, aiModel: '' })).toBe(false);
    expect(isValidAiConfig({ ...base, aiBaseUrl: 'nonsense' })).toBe(false);
  });
});

describe('normalizeManualSourceUrl', () => {
  it('accepts and canonicalizes http(s) URLs', () => {
    expect(normalizeManualSourceUrl('https://www.linkedin.com/posts/author_slug-activity-7410000000000000001-XyZ')).toBe(
      'https://www.linkedin.com/posts/author_slug-activity-7410000000000000001-XyZ/',
    );
    expect(normalizeManualSourceUrl('https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000002/?utm_source=share')).toBe(
      'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000002/',
    );
    expect(normalizeManualSourceUrl('  https://example.org/article  ')).toBe('https://example.org/article');
  });

  it('rejects empty, invalid and non-http(s) values', () => {
    expect(normalizeManualSourceUrl('')).toBe('');
    expect(normalizeManualSourceUrl('   ')).toBe('');
    expect(normalizeManualSourceUrl('not a url')).toBe('');
    expect(normalizeManualSourceUrl('javascript:alert(1)')).toBe('');
    expect(normalizeManualSourceUrl('ftp://example.org/file')).toBe('');
  });
});

describe('eligibleFallbackPageUrl', () => {
  it('records page address only on LinkedIn /posts/ or /feed/update/ pages', () => {
    expect(eligibleFallbackPageUrl('https://www.linkedin.com/posts/maya_local-first-activity-7410000000000000001-AbCd?utm_source=share')).toBe(
      'https://www.linkedin.com/posts/maya_local-first-activity-7410000000000000001-AbCd/',
    );
    expect(eligibleFallbackPageUrl('https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000002/?rcm=foo')).toBe(
      'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000002/',
    );
  });

  it('returns empty string for feed, profile, non-LinkedIn or invalid URLs', () => {
    expect(eligibleFallbackPageUrl('https://www.linkedin.com/feed/')).toBe('');
    expect(eligibleFallbackPageUrl('https://www.linkedin.com/in/maya-chen/')).toBe('');
    expect(eligibleFallbackPageUrl('https://example.com/posts/123')).toBe('');
    expect(eligibleFallbackPageUrl('')).toBe('');
    expect(eligibleFallbackPageUrl(undefined)).toBe('');
  });
});

describe('data urls', () => {
  it('decodes a data url to a typed blob', async () => {
    const blob = dataUrlToBlob('data:text/plain;base64,aGVsbG8=');
    expect(blob.type).toBe('text/plain');
    expect(await blob.text()).toBe('hello');
  });
});
