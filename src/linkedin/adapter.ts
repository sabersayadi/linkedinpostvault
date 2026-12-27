/**
 * LinkedIn DOM adapter (`postvault-fix-v2` Step 3).
 *
 * All LinkedIn selectors and page-reading helpers live in this module so the
 * save path (`src/linkedin/save.ts` and `src/background.ts`) never imports
 * LinkedIn selectors directly.
 */

import { canonicalizeLinkedInUrl } from '../lib/utils';

export const POST_MENU_SELECTOR = 'button[aria-label^="Open control menu for post"]';
export const COPY_LINK_MENU_LABEL = 'Copy link to post';

export const FEED_HEADER_SELECTOR = [
  '[data-sdui-anchor-id^="feed-header-urn:li:activity:"]',
  '[data-sdui-anchor-id*="urn:li:activity:"]',
  '[data-sdui-anchor-id*="urn:li:share:"]',
  '[data-sdui-anchor-id*="urn:li:ugcPost:"]',
].join(',');

export const POST_TEXT_SELECTOR = '[data-testid="expandable-text-box"]';

// Skip comments, our own UI, and nested interactive controls when reading a post.
// Do not exclude [data-component-type="LazyColumn"]: LinkedIn uses it for the
// main feed column itself, so doing so hides every post.
export const COMMENT_EXCLUSION_SELECTOR = [
  '.comments-comment-item',
  '.comments-comment-box',
  '[class*="comments-comment"]',
  '[id^="replaceableComment_"]',
  '[id*="urn:li:comment:"]',
  '[data-postvault-ui]',
].join(',');

export const POST_SELECTOR = [
  FEED_HEADER_SELECTOR,
  '[data-urn*="urn:li:activity:"]',
  '[data-id*="urn:li:activity:"]',
  '[id*="urn:li:activity:"]',
  '[data-urn*="urn:li:share:"]',
  '[data-id*="urn:li:share:"]',
  '[id*="urn:li:share:"]',
  '[data-urn*="urn:li:ugcPost:"]',
  '[data-id*="urn:li:ugcPost:"]',
  '[id*="urn:li:ugcPost:"]',
  'a[href*="/feed/update/urn:li:"]',
  '.feed-shared-update-v2',
  '[data-testid="main-feed-activity-card"]',
  '[data-view-name="feed-full-update"]',
  '[data-view-name="feed-update"]',
  '[data-view-name*="feed-full-update"]',
  '[data-testid="mainFeed"] [role="listitem"]',
  '[role="feed"] > [role="listitem"]',
  '[role="listitem"]',
].join(',');

export const PERMALINK_PATTERN =
  /\/feed\/update\/urn:li:(activity|share|ugcPost):\d+|\/posts\/[^/?]+[-_](activity|share|ugcPost)-\d+/;

/**
 * Log the name of a failing capture or URL-lookup step without ever logging
 * post text or private content.
 */
export function logCaptureStepFailure(stepName: string, reason?: string): void {
  const safeReason = reason ? ` (${reason.slice(0, 120)})` : '';
  console.warn(`[PostVault] capture step failed: ${stepName}${safeReason}`);
}

/** Find all post control-menu buttons outside comments and PostVault's own UI. */
export function findPostMenuButtons(root: ParentNode = document): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll(POST_MENU_SELECTOR)).filter(
    (el): el is HTMLButtonElement =>
      el instanceof HTMLButtonElement &&
      !el.closest('[data-postvault-ui]') &&
      !el.closest(COMMENT_EXCLUSION_SELECTOR),
  );
}

/**
 * Climb from a post's control menu button to the post card container below
 * <main> that contains exactly one such menu button, stopping at a semantic
 * `[role="listitem"]` card and never climbing onto a `display: contents` /
 * zero-size wrapper whose `getBoundingClientRect()` is 0x0.
 */
export function findPostCardForMenuButton(menuButton: HTMLButtonElement): Element {
  const main = menuButton.closest('main, [role="main"]');
  const listItem = menuButton.closest('[role="listitem"]');
  if (
    listItem &&
    (!main || main.contains(listItem)) &&
    listItem.querySelectorAll(POST_MENU_SELECTOR).length === 1
  ) {
    const r = listItem.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return listItem;
  }
  let best: Element = menuButton.parentElement ?? menuButton;
  let current: Element | null = menuButton.parentElement;
  while (current && current !== document.body && current !== document.documentElement) {
    if (main && (current === main || !main.contains(current))) break;
    const count = current.querySelectorAll(POST_MENU_SELECTOR).length;
    if (count !== 1) break;
    const r = current.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) best = current;
    current = current.parentElement;
  }
  return best;
}

/** Validate a candidate LinkedIn post permalink (decoding path, rejecting /company/.../posts/, accepting lnkd.in/p/...). */
export function matchLinkedInPermalink(raw: string, origin = 'https://www.linkedin.com'): string {
  if (!raw) return '';
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:') return '';
  if (/^lnkd\.in$/i.test(url.hostname) && /^\/p\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  }
  if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return '';
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    decodedPath = url.pathname;
  }
  if (/^\/company\/[^/]+\/posts\b/i.test(decodedPath)) return '';
  if (!PERMALINK_PATTERN.test(decodedPath)) return '';
  return canonicalizeLinkedInUrl(`${url.origin}${url.pathname}`);
}
