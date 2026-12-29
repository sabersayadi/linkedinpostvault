/**
 * Pure helpers for author profile enrichment: canonical keys, local cache
 * entries, and parsing a LinkedIn `/in/` profile HTML response for the full
 * headline, top-card location/country, and profile photo URL.
 *
 * No network calls and no DOM dependencies; used by the background worker and
 * unit tests.
 */

import { countryCodeFromLocation, extractCountryFromProfileHtml } from './country';
import type { Author } from './types';

export interface AuthorProfileData {
  headline?: string;
  country?: string;
  avatarDataUrl?: string;
}

export interface AuthorProfileCacheEntry extends AuthorProfileData {
  updatedAt: number;
}

export interface ParsedAuthorProfileHtml extends AuthorProfileData {
  name?: string;
  location?: string;
  avatarUrl?: string;
}

export function canonicalProfileKey(profileUrl: string | undefined): string {
  const raw = (profileUrl ?? '').trim();
  if (!raw) return '';
  return raw.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
}

/** True only for personal LinkedIn profile URLs (`/in/<slug>`). */
export function isPersonProfileUrl(profileUrl: string | undefined): boolean {
  const key = canonicalProfileKey(profileUrl);
  return /^https?:\/\/(?:[a-z0-9-]+\.)*linkedin\.com\/in\/[^/]+$/i.test(key);
}

export function hasCompleteAuthorProfile(data: AuthorProfileData | undefined): boolean {
  return Boolean(data?.headline?.trim() && data?.country?.trim() && data?.avatarDataUrl);
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function htmlToText(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

const DEGREE_OR_CHROME = /^(?:[·•]\s*(?:\d+(?:st|nd|rd|th)?\+?|3rd\+?)|3rd\+?|1st|2nd|follow|\+?\s*follow|connect|message|more|contact info)$/i;

/**
 * Extract the visible top-card name, headline, location/country, and profile
 * photo URL from a server-rendered LinkedIn profile HTML response.
 */
export function extractAuthorProfileFromHtml(html: string | undefined): ParsedAuthorProfileHtml {
  const out: ParsedAuthorProfileHtml = {};
  if (!html) return out;

  const contactIdx = html.search(/overlay\/contact-info/i);
  const fragment = contactIdx >= 0 ? html.slice(Math.max(0, contactIdx - 12_000), contactIdx + 400) : '';

  if (fragment) {
    const tokenRe = /<(h2|p)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    const h2s: string[] = [];
    const paragraphs: Array<{ text: string; raw: string }> = [];
    let match: RegExpExecArray | null;
    while ((match = tokenRe.exec(fragment))) {
      const tag = match[1].toLowerCase();
      const text = htmlToText(match[2]);
      if (!text) continue;
      if (tag === 'h2') h2s.push(text);
      else paragraphs.push({ text, raw: match[2] });
    }

    const name = h2s.length > 0 ? h2s[h2s.length - 1] : '';
    if (name) out.name = name.slice(0, 120);

    const contactP = paragraphs.findIndex((p) => /^contact info$/i.test(p.text) || /overlay\/contact-info/i.test(p.raw));
    const beforeContact = (contactP >= 0 ? paragraphs.slice(0, contactP) : paragraphs).map((p) => p.text);

    const cleaned: string[] = [];
    for (const text of beforeContact) {
      if (!text || text === '·' || text === '•') continue;
      if (DEGREE_OR_CHROME.test(text)) continue;
      if (out.name && text === out.name) continue;
      if (text.length > 260) continue;
      cleaned.push(text);
    }

    let locationIdx = -1;
    for (let i = cleaned.length - 1; i >= Math.max(0, cleaned.length - 4); i -= 1) {
      if (countryCodeFromLocation(cleaned[i])) {
        locationIdx = i;
        break;
      }
    }
    if (locationIdx >= 0) {
      out.location = cleaned[locationIdx];
      out.country = countryCodeFromLocation(cleaned[locationIdx]) || undefined;
    }

    const headlineCandidate = cleaned.find((_text, index) => index !== locationIdx);
    if (headlineCandidate) out.headline = headlineCandidate.slice(0, 220);

    const imgRe = /<img\b[^>]*>/gi;
    let imgMatch: RegExpExecArray | null;
    while ((imgMatch = imgRe.exec(fragment))) {
      const tag = imgMatch[0];
      const src = tag.match(/\bsrc="([^"]+)"/i)?.[1];
      if (src && /profile-displayphoto/i.test(src)) {
        const decoded = decodeHtmlEntities(src).trim();
        if (/^https:\/\/[^"'\s]+$/i.test(decoded)) out.avatarUrl = decoded;
        break;
      }
    }
  }

  if (!out.country) {
    const fallbackCountry = extractCountryFromProfileHtml(html);
    if (fallbackCountry) out.country = fallbackCountry;
  }
  return out;
}

/** Merge newly observed data over existing data without erasing known values. */
export function mergeAuthorProfileData(
  existing: AuthorProfileData | undefined,
  incoming: AuthorProfileData | undefined,
): AuthorProfileData {
  const headline = incoming?.headline?.trim() || existing?.headline?.trim() || undefined;
  const country = incoming?.country?.trim() || existing?.country?.trim() || undefined;
  const avatarDataUrl = incoming?.avatarDataUrl || existing?.avatarDataUrl || undefined;
  return { headline, country, avatarDataUrl };
}

/**
 * Apply enriched author fields to a saved item without erasing existing data.
 * Returns null when nothing changed so callers can skip unnecessary writes.
 */
export function applyAuthorProfileToItem<T extends { author: Author }>(item: T, data: AuthorProfileData): T | null {
  const current = item.author;
  const headline = data.headline?.trim() || current.headline;
  const country = data.country?.trim() || current.country;
  const avatarDataUrl = data.avatarDataUrl || current.avatarDataUrl;
  if (headline === current.headline && country === current.country && avatarDataUrl === current.avatarDataUrl) {
    return null;
  }
  return {
    ...item,
    author: {
      ...current,
      ...(headline ? { headline } : {}),
      ...(country ? { country } : {}),
      ...(avatarDataUrl ? { avatarDataUrl } : {}),
    },
  };
}
