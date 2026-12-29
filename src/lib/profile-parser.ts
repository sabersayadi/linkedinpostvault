/**
 * Pure DOM parsers for LinkedIn personal profile pages (`/in/<slug>/`).
 *
 * Extracts profile identity (`name`, `headline`) and structured entries from
 * Experience (including nested company roles), Education, and Licenses &
 * Certifications sections. Missing sections return empty arrays cleanly.
 */

import type {
  ProfileCertificationEntry,
  ProfileEducationEntry,
  ProfileExperienceEntry,
  ProfileSnapshotSections,
} from './types';

/**
 * Normalize any LinkedIn personal profile URL (`/in/<slug>/...`) to its
 * canonical form `https://www.linkedin.com/in/<lowercased-slug>/`.
 * Returns `null` for non-`/in/` URLs (such as `/company/` or `/feed/`).
 */
export function canonicalizeProfileUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return null;
  const match = url.pathname.match(/^\/in\/([^/?#]+)/i);
  if (!match) return null;
  let slug = match[1];
  try {
    slug = decodeURIComponent(slug);
  } catch {
    // Keep raw slug if percent-encoding is malformed.
  }
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;
  return `https://www.linkedin.com/in/${encodeURIComponent(normalized)}/`;
}

function cleanText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * LinkedIn often duplicates visible text inside an `<span aria-hidden="true">`
 * and a `<span class="visually-hidden">` sibling. Prefer `aria-hidden="true"`
 * spans when present, otherwise fall back to direct textContent.
 */
function visibleLines(el: Element): string[] {
  // 2026 LinkedIn SDUI renders each field line inside its own `<p>` element.
  // Check `<p>` before `span[aria-hidden="true"]` so a single decorative icon/separator
  // span inside an SDUI card never drops the card's `<p>` fields.
  const paragraphs = Array.from(el.querySelectorAll('p')).filter((p) => !p.parentElement?.closest('p'));
  if (paragraphs.length > 0) {
    const out: string[] = [];
    for (const p of paragraphs) {
      const clone = p.cloneNode(true) as Element;
      clone.querySelectorAll('.visually-hidden, [class*="visually-hidden"], button').forEach((n) => n.remove());
      const text = cleanText(clone.textContent).replace(/(?:…|\.\.\.)\s*more$/i, '').trim();
      if (text && out[out.length - 1] !== text) out.push(text);
    }
    if (out.length > 0) return out;
  }

  const ariaSpans = Array.from(el.querySelectorAll<HTMLElement>('span[aria-hidden="true"]'));
  if (ariaSpans.length > 0) {
    const out: string[] = [];
    for (const span of ariaSpans) {
      // Skip nested aria-hidden spans whose ancestor is already aria-hidden.
      if (span.parentElement?.closest('span[aria-hidden="true"]')) continue;
      const text = cleanText(span.textContent);
      if (text && out[out.length - 1] !== text) out.push(text);
    }
    if (out.length > 0) return out;
  }

  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('.visually-hidden, [class*="visually-hidden"], script, style, button').forEach((n) => n.remove());
  const raw = (clone.textContent ?? '')
    .split(/\n+/)
    .map((line) => cleanText(line))
    .filter(Boolean);
  const deduped: string[] = [];
  for (const line of raw) {
    if (deduped[deduped.length - 1] !== line) deduped.push(line);
  }
  return deduped;
}

const DATE_RANGE_RE =
  /(?:\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\b\.?\s+\d{4}|\b(?:19|20)\d{2}\b).*(?:present|\b(?:19|20)\d{2}\b|\b\d+\s*(?:yr|yrs|mo|mos)\b)/i;

const YEAR_OR_ISSUED_RE = /^(?:issued\s+|expires\s+|expired\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\b\.?\s+)?(?:19|20)\d{2}\b/i;

function isDateLine(line: string): boolean {
  return DATE_RANGE_RE.test(line) || YEAR_OR_ISSUED_RE.test(line);
}

function isCredentialIdLine(line: string): boolean {
  return /^credential\s+id\b/i.test(line);
}

function extractCredentialId(line: string): string {
  return cleanText(line.replace(/^credential\s+id\s*:?\s*/i, ''));
}

function isLocationLine(line: string): boolean {
  if (isDateLine(line) || line.length > 90) return false;
  return /,\s*[A-Za-z]|\b(?:remote|hybrid|on-site|area|metropolitan)\b/i.test(line);
}

/** Extract profile display name and headline from the main profile header. */
export function extractProfileIdentity(doc: Document): { name: string; headline?: string } {
  const main = doc.querySelector('main, [role="main"]') ?? doc.body;
  const topSection =
    main?.querySelector('a[href*="contact-info"]')?.closest('section') ??
    main?.querySelector('section') ??
    main;
  const headingEl =
    main?.querySelector('h1') ??
    topSection?.querySelector('h2') ??
    null;

  let name = cleanText(headingEl?.textContent);
  if (!name) {
    const title = cleanText(doc.title).replace(/\s*\|\s*LinkedIn\s*$/i, '');
    name = cleanText(title.replace(/^\(\d+\)\s*/, ''));
  }

  let headline = '';
  const headlineEl =
    main?.querySelector('[data-testid="profile-headline"], .text-body-medium.break-words, .pv-text-details__left-panel .text-body-medium') ??
    null;
  if (headlineEl) {
    headline = cleanText(headlineEl.textContent);
  } else if (headingEl) {
    const card = headingEl.closest('section') ?? headingEl.parentElement?.parentElement;
    if (card) {
      const candidates = Array.from(card.querySelectorAll('div, p, span'))
        .filter((el) => !el.contains(headingEl) && el.children.length === 0)
        .map((el) => cleanText(el.textContent))
        .filter((t) => t.length >= 6 && t.length <= 220 && t !== name && !/^(contact info|connections|followers|message|connect|more|resources)$/i.test(t));
      if (candidates.length > 0) headline = candidates[0];
    }
  }

  return {
    name: name || 'LinkedIn Profile',
    ...(headline ? { headline } : {}),
  };
}

/** Locate a profile `<section>` by heading text or anchor id. */
function findProfileSection(doc: Document, anchorId: string, headingRe: RegExp): Element | null {
  const main = doc.querySelector('main, [role="main"]') ?? doc.body;
  if (!main) return null;

  const anchor = main.querySelector(`#${anchorId}`);
  if (anchor) {
    const sec = anchor.closest('section');
    if (sec) return sec;
  }

  for (const section of Array.from(main.querySelectorAll('section'))) {
    const heading = section.querySelector('h2, h3, [role="heading"]');
    if (!heading) continue;
    const lines = visibleLines(heading);
    const text = lines[0] ?? cleanText(heading.textContent);
    if (headingRe.test(text)) return section;
  }
  return null;
}

/** Get top-level entry items inside a profile section (supports both legacy `<ul>/<li>` and 2026 LinkedIn SDUI). */
function topLevelItems(section: Element): Element[] {
  // 1. 2026 LinkedIn SDUI entity-collection items (e.g. Experience).
  const sduiItems = Array.from(section.querySelectorAll('[componentkey^="entity-collection-item"]')).filter(
    (el) => !el.parentElement?.closest('[componentkey^="entity-collection-item"]'),
  );
  if (sduiItems.length > 0) return sduiItems;

  // 2. Legacy LinkedIn list markup (`<ul>` / `<ol>`), skipping any empty leading list.
  const lists = Array.from(section.querySelectorAll('ul, ol'));
  for (const list of lists) {
    if (list.parentElement?.closest('ul, ol')) continue;
    const lis = Array.from(list.children).filter((child) => child.tagName.toLowerCase() === 'li');
    if (lis.length > 0) return lis;
  }

  // 3. 2026 LinkedIn SDUI card items with UUID componentkeys and `<p>` lines (e.g. Education / Certifications).
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const keyed = Array.from(section.querySelectorAll('[componentkey]')).filter((el) => {
    const key = el.getAttribute('componentkey') ?? '';
    if (!uuidRe.test(key)) return false;
    if (el.querySelector('h2, h3')) return false;
    return el.querySelectorAll('p').length > 0;
  });
  // Keep innermost UUID cards (skip outer wrapper UUID containers that wrap multiple entries).
  const leafKeyed = keyed.filter((el) => !keyed.some((other) => other !== el && el.contains(other)));
  return leafKeyed;
}

function parseExperienceSection(section: Element | null): ProfileExperienceEntry[] {
  if (!section) return [];
  const entries: ProfileExperienceEntry[] = [];

  for (const item of topLevelItems(section)) {
    const nestedList = item.querySelector('ul, ol');
    const nestedItems = nestedList
      ? Array.from(nestedList.children).filter((c) => c.tagName.toLowerCase() === 'li')
      : [];
    const isNestedRoles =
      nestedItems.length > 0 && nestedItems.some((li) => visibleLines(li).some((line) => isDateLine(line)));

    if (isNestedRoles) {
      // Nested company roles: company header lives outside the nested list.
      const clone = item.cloneNode(true) as Element;
      clone.querySelectorAll('ul, ol').forEach((n) => n.remove());
      const headerLines = visibleLines(clone);
      const company = headerLines[0] ?? '';
      const companyLocation = headerLines.find((l, i) => i > 0 && isLocationLine(l));

      for (const roleEl of nestedItems) {
        const lines = visibleLines(roleEl);
        if (lines.length === 0) continue;
        const title = lines[0];
        let dateRange: string | undefined;
        let location: string | undefined = companyLocation;
        const descParts: string[] = [];

        for (let i = 1; i < lines.length; i += 1) {
          const line = lines[i];
          if (!dateRange && isDateLine(line)) {
            dateRange = line;
          } else if (isLocationLine(line) && !descParts.length) {
            location = line;
          } else {
            descParts.push(line);
          }
        }

        if (title) {
          entries.push({
            company,
            title,
            ...(dateRange ? { dateRange } : {}),
            ...(location ? { location } : {}),
            ...(descParts.length > 0 ? { description: descParts.join(' ') } : {}),
          });
        }
      }
      continue;
    }

    // Single role entry.
    const lines = visibleLines(item);
    if (lines.length === 0) continue;
    const title = lines[0];
    let company = '';
    let dateRange: string | undefined;
    let location: string | undefined;
    const descParts: string[] = [];

    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (dateRange && /^present$/i.test(line)) continue;
      if (!company && !isDateLine(line)) {
        company = line.split('·')[0].trim();
      } else if (!dateRange && isDateLine(line)) {
        dateRange = line;
      } else if (!location && isLocationLine(line) && descParts.length === 0) {
        location = line;
      } else {
        descParts.push(line);
      }
    }

    entries.push({
      company,
      title,
      ...(dateRange ? { dateRange } : {}),
      ...(location ? { location } : {}),
      ...(descParts.length > 0 ? { description: descParts.join(' ') } : {}),
    });
  }

  return entries;
}

function parseEducationSection(section: Element | null): ProfileEducationEntry[] {
  if (!section) return [];
  const entries: ProfileEducationEntry[] = [];

  for (const item of topLevelItems(section)) {
    const lines = visibleLines(item);
    if (lines.length === 0) continue;
    const school = lines[0];
    let degree: string | undefined;
    let field: string | undefined;
    let dates: string | undefined;

    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (!dates && isDateLine(line)) {
        dates = line;
      } else if (!degree) {
        const commaIdx = line.indexOf(',');
        if (commaIdx > 0) {
          degree = cleanText(line.slice(0, commaIdx));
          field = cleanText(line.slice(commaIdx + 1)) || undefined;
        } else {
          degree = line;
        }
      }
    }

    entries.push({
      school,
      ...(degree ? { degree } : {}),
      ...(field ? { field } : {}),
      ...(dates ? { dates } : {}),
    });
  }

  return entries;
}

function parseCertificationsSection(section: Element | null): ProfileCertificationEntry[] {
  if (!section) return [];
  const entries: ProfileCertificationEntry[] = [];

  for (const item of topLevelItems(section)) {
    const lines = visibleLines(item);
    if (lines.length === 0) continue;
    const name = lines[0];
    let issuer: string | undefined;
    let dates: string | undefined;
    let credentialId: string | undefined;

    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^show credential$/i.test(line)) continue;
      if (!credentialId && isCredentialIdLine(line)) {
        credentialId = extractCredentialId(line) || undefined;
      } else if (!dates && isDateLine(line)) {
        dates = line;
      } else if (!issuer) {
        issuer = line;
      }
    }

    entries.push({
      name,
      ...(issuer ? { issuer } : {}),
      ...(dates ? { dates } : {}),
      ...(credentialId ? { credentialId } : {}),
    });
  }

  return entries;
}

/** Parse Experience, Education, and Licenses & Certifications from a LinkedIn profile document. */
export function parseProfileSections(doc: Document): ProfileSnapshotSections {
  const expSection = findProfileSection(doc, 'experience', /^experience$/i);
  const eduSection = findProfileSection(doc, 'education', /^education$/i);
  const certSection = findProfileSection(doc, 'licenses_and_certifications', /^licenses\s*&\s*certifications$/i);

  return {
    experience: parseExperienceSection(expSection),
    education: parseEducationSection(eduSection),
    certifications: parseCertificationsSection(certSection),
  };
}
