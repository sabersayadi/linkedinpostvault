/**
 * Passive LinkedIn profile location reader (`https://www.linkedin.com/in/*`).
 *
 * When the owner visits an author's LinkedIn profile page, reads the rendered
 * top-card location text beside "Contact info" (e.g. "Los Angeles Metropolitan Area"),
 * maps it locally to an ISO-2 country code, and caches `authorProfileUrl → country`
 * in the background worker. Does not touch the LinkedIn post save path.
 */

import { countryCodeFromLocation } from './lib/country';

const FLAG = '__postvaultProfileLocationLoaded__';

(() => {
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return;
  w[FLAG] = true;

  let lastReportedKey = '';

  function readLocationText(): string {
    const main = document.querySelector('main, [role="main"]') ?? document.body;
    if (!main) return '';
    const contactLink = main.querySelector('a[href*="contact-info"]');
    const container = contactLink?.parentElement?.parentElement ?? contactLink?.parentElement;
    if (!container) return '';
    for (const node of Array.from(container.querySelectorAll('p, span'))) {
      if (node.closest('a')) continue;
      if (node.children.length > 0) continue;
      const text = (node.textContent ?? '').trim();
      if (!text || text === '·' || /^contact info$/i.test(text)) continue;
      if (text.length <= 80) return text;
    }
    return '';
  }

  function tryReport(): void {
    if (!/^\/in\/[^/]+/i.test(location.pathname)) return;
    const profileUrl = `${location.origin}${location.pathname.replace(/\/$/, '')}`;
    if (profileUrl === lastReportedKey) return;
    const locationText = readLocationText();
    if (!locationText) return;
    const country = countryCodeFromLocation(locationText);
    if (!country) return;
    lastReportedKey = profileUrl;
    try {
      chrome.runtime.sendMessage({ type: 'CACHE_AUTHOR_COUNTRY', profileUrl, country }, () => {
        void chrome.runtime.lastError;
      });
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
