/**
 * Passive LinkedIn profile reader (`https://www.linkedin.com/in/*`).
 *
 * When the owner visits an author's LinkedIn profile page, reads the rendered
 * top-card name, headline, location (mapped locally to an ISO-2 country code),
 * and profile photo URL, then asks the background worker to cache them and
 * backfill saved posts by that author. Does not touch the LinkedIn post save
 * path and performs no network requests itself.
 */

import { countryCodeFromLocation } from './lib/country';

const FLAG = '__postvaultProfileReaderLoaded__';

(() => {
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return;
  w[FLAG] = true;

  let lastReportedSignature = '';

  function cleanText(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/g, ' ').trim();
  }

  function mainRoot(): Element {
    return document.querySelector('main, [role="main"]') ?? document.body;
  }

  function contactAnchor(): HTMLElement | null {
    const main = mainRoot();
    return main.querySelector('a[href*="contact-info"]') as HTMLElement | null;
  }

  function readName(main: Element): string {
    for (const h2 of Array.from(main.querySelectorAll('h2'))) {
      if (h2.closest('[data-postvault-ui]')) continue;
      const text = cleanText(h2.textContent);
      if (text && text.length <= 120 && !/^\d+\s+notifications?$/i.test(text)) return text;
    }
    return '';
  }

  /** Climb from the Contact info link to the rendered top card. */
  function topCardFromContact(contact: HTMLElement): HTMLElement | null {
    let node: HTMLElement | null = contact;
    for (let i = 0; i < 6 && node?.parentElement; i += 1) node = node.parentElement;
    return node;
  }

  /** Candidate leaf texts from the rendered top card, in DOM order. */
  function topCardTexts(contact: HTMLElement): string[] {
    const card = topCardFromContact(contact) ?? mainRoot();
    const seen = new Set<string>();
    const out: string[] = [];
    for (const node of Array.from(card.querySelectorAll('p, span'))) {
      if (node.closest('a[href*="contact-info"]')) continue;
      if (node.children.length > 0) continue;
      const text = cleanText(node.textContent);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      out.push(text);
    }
    return out;
  }

  function readLocation(texts: string[]): string {
    for (const text of texts) {
      if (text.length < 2 || text.length > 80) continue;
      if (/^contact info$/i.test(text)) continue;
      if (/^[·•]\s*(?:\d|follow|connect)/i.test(text)) continue;
      if (countryCodeFromLocation(text)) return text;
    }
    return '';
  }

  function readHeadline(texts: string[], name: string, location: string): string {
    for (const text of texts) {
      if (!text || text === '·' || text === '•') continue;
      if (/^[·•]\s*(?:\d+(?:st|nd|rd|th)?\+?|3rd\+?)/i.test(text)) continue;
      if (/^(?:follow|\+?\s*follow|connect|message|more|contact info)$/i.test(text)) continue;
      if (name && text === name) continue;
      if (location && text === location) continue;
      if (/^\d[\d,]*\+?\s*(?:followers|connections)$/i.test(text)) continue;
      if (/^[·•]?\s*(?:1st|2nd|3rd\+?)$/i.test(text)) continue;
      if (text.length < 2 || text.length > 220) continue;
      return text;
    }
    return '';
  }

  function readAvatarUrl(main: Element): string {
    for (const img of Array.from(main.querySelectorAll('img[src]'))) {
      const src = img.getAttribute('src') ?? '';
      if (!/^https:\/\/[a-z0-9-]+\.licdn\.com\//i.test(src)) continue;
      if (!/profile-displayphoto/i.test(src)) continue;
      return src;
    }
    return '';
  }

  function tryReport(): void {
    if (!/^\/in\/[^/]+/i.test(location.pathname)) return;
    const contact = contactAnchor();
    if (!contact) return;
    const main = mainRoot();
    const profileUrl = `${location.origin}${location.pathname.replace(/\/+$/, '')}`;
    const name = readName(main);
    const texts = topCardTexts(contact);
    const locationText = readLocation(texts);
    const country = countryCodeFromLocation(locationText);
    const headline = readHeadline(texts, name, locationText);
    const avatarUrl = readAvatarUrl(main);
    if (!headline && !avatarUrl && !country) return;
    const signature = [profileUrl, name, headline, locationText, country, avatarUrl].join('\n');
    if (signature === lastReportedSignature) return;
    lastReportedSignature = signature;
    try {
      chrome.runtime.sendMessage(
        {
          type: 'CACHE_AUTHOR_PROFILE',
          profileUrl,
          name: name || undefined,
          headline: headline || undefined,
          location: locationText || undefined,
          country: country || undefined,
          avatarUrl: avatarUrl || undefined,
        },
        () => {
          void chrome.runtime.lastError;
        },
      );
    } catch {
      // Ignore messaging failures.
    }
  }

  tryReport();
  const observer = new MutationObserver(() => tryReport());
  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
