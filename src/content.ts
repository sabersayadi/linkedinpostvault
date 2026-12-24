/**
 * PostVault content script — runs only on linkedin.com.
 *
 * Responsibilities:
 *   - Find feed posts that are currently on screen and extract their visible details.
 *   - Add a local save action to each detected post and report its capture result.
 *   - Scroll a chosen post into view and report its viewport rectangle so the
 *     side panel can capture and crop a clean screenshot.
 *
 * It does not perform LinkedIn social actions or send post data to external services.
 */

import type { Author, CapturedPostRect, DetectedPost, ExtractedPage, ScanResult } from './lib/types';
import { canonicalizeLinkedInUrl, linkedInActivityUrn, truncate } from './lib/utils';

const GLOBAL_FLAG = '__postvaultContentLoaded__';
const SCROLL_OFFSET = 64; // Keeps the card clear of LinkedIn's sticky top navigation.

(() => {
  const w = window as unknown as Record<string, unknown>;
  if (w[GLOBAL_FLAG]) return;
  w[GLOBAL_FLAG] = true;

  const FEED_HEADER_SELECTOR = [
    '[data-sdui-anchor-id^="feed-header-urn:li:activity:"]',
    '[data-sdui-anchor-id*="urn:li:activity:"]',
    '[data-sdui-anchor-id*="urn:li:share:"]',
    '[data-sdui-anchor-id*="urn:li:ugcPost:"]',
  ].join(',');

  const POST_TEXT_SELECTOR = '[data-testid="expandable-text-box"]';

  const CALLBACK_EXCLUSION_SELECTOR =
    '.comments-comment-item, .comments-comment-box, [class*="comments-comment"], [data-postvault-ui]';

  const POST_SELECTOR = [
    FEED_HEADER_SELECTOR,
    // LinkedIn has used several attribute shapes for the activity URN, including
    // prefixed ids such as "feed-header-urn:li:activity:...". Match the URN as a
    // substring wherever it appears, then promote the hit to its post card.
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
  ].join(',');

  const NON_URN_KEYS = new WeakMap<Element, string>();
  let keyCounter = 0;

  function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function rawText(el: Element | null | undefined): string {
    if (!el) return '';
    const inner = (el as HTMLElement).innerText;
    return typeof inner === 'string' && inner.length > 0 ? inner : el.textContent ?? '';
  }

  function cleanInline(value: string): string {
    return value
      .replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  function cleanMultiline(value: string): string {
    const lines = value
      .replace(/\r\n?/g, '\n')
      .replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/\u00a0/g, ' ')
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim());
    const out: string[] = [];
    for (const line of lines) {
      if (!line) {
        if (out.length > 0 && out[out.length - 1] !== '') out.push('');
        continue;
      }
      out.push(line);
    }
    while (out.length > 0 && out[out.length - 1] === '') out.pop();
    return out.join('\n').trim();
  }

  function stripSeeMore(text: string): string {
    let out = cleanMultiline(text);
    // LinkedIn appends "…see more" / "…more" to collapsed posts; drop only the trailing control text.
    out = out.replace(/\s*(?:…|\.\.\.)?\s*(?:see more|show more|…more|\.\.\.more)\s*$/i, '').trim();
    out = out.replace(/\n+(?:…|\.\.\.)?\s*(?:see more|show more)\s*$/i, '').trim();
    out = out.replace(/\s*(?:…|\.\.\.)\s*$/u, '').trim();
    return out;
  }

  function dedupeConsecutive(lines: string[]): string[] {
    return lines.filter((line, index) => line !== lines[index - 1]);
  }

  function firstWithText(root: ParentNode, selectors: string[], minLength = 1): { el: Element; text: string } | null {
    for (const selector of selectors) {
      const nodes = root.querySelectorAll(selector);
      for (const el of Array.from(nodes)) {
        const text = cleanMultiline(rawText(el));
        if (text.length >= minLength) return { el, text };
      }
    }
    return null;
  }

  const POST_CONTAINER_SELECTOR = [
    '.feed-shared-update-v2',
    '[data-testid="main-feed-activity-card"]',
    '[data-view-name="feed-full-update"]',
    '[data-view-name="feed-update"]',
    'article[data-urn*="urn:li:"]',
    'article[data-id*="urn:li:"]',
    '[role="article"][data-urn*="urn:li:"]',
  ].join(',');

  const URN_NODE_SELECTOR = [
    '[data-urn*="urn:li:"]',
    '[data-id*="urn:li:"]',
    '[id*="urn:li:"]',
    '[data-sdui-anchor-id*="urn:li:"]',
    'a[href*="/feed/update/urn:li:"]',
  ].join(',');

  /** Collect distinct activity URNs owned by a subtree (used to avoid crossing into another post). */
  function urnsIn(root: Element): Set<string> {
    const urns = new Set<string>();
    for (const node of Array.from(root.querySelectorAll(URN_NODE_SELECTOR))) {
      const urn = urnFromAttributes(node);
      if (urn) urns.add(urn);
    }
    return urns;
  }

  /**
   * Live LinkedIn wraps each post's header in a feed-header anchor but places the
   * expandable text box several ancestors above it. Climb from the header until the
   * first ancestor that contains the text box, without crossing into another post.
   */
  function promoteFeedHeader(header: Element): Element {
    const urn = urnFromAttributes(header) ?? getUrn(header);
    let current = header;
    for (let depth = 0; depth < 14; depth += 1) {
      const parent = current.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) break;
      if (parent.matches('main, [role="main"]')) break;
      if (urn) {
        const urns = urnsIn(parent);
        if (urns.size > 1 || (urns.size === 1 && !urns.has(urn))) break;
      }
      current = parent;
      const textBox = current.querySelector(POST_TEXT_SELECTOR);
      if (textBox && !textBox.closest(CALLBACK_EXCLUSION_SELECTOR)) {
        // If the first text box belongs to a comment, keep climbing to the post's own text box.
        return current;
      }
      if (current.matches(POST_CONTAINER_SELECTOR)) return current;
    }
    return current;
  }

  /** Climb from a URN-bearing element to the card that owns that URN. */
  function promotePostRoot(el: Element): Element {
    if (el.matches(FEED_HEADER_SELECTOR)) return promoteFeedHeader(el);
    const known = el.closest(POST_CONTAINER_SELECTOR);
    if (known) return known;
    const urn = urnFromAttributes(el) ?? getUrn(el);
    if (!urn) return el;
    let current: Element = el;
    for (let depth = 0; depth < 10; depth += 1) {
      const parent = current.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) break;
      if (parent.matches('main, [role="main"]')) break;
      // Stop before climbing into a container that also owns another post.
      const otherUrns = urnsIn(parent);
      if (otherUrns.size > 1 || (otherUrns.size === 1 && !otherUrns.has(urn))) break;
      current = parent;
    }
    return current;
  }

  function findPostCandidates(): Element[] {
    return Array.from(document.querySelectorAll(POST_SELECTOR)).filter((el) => {
      // Skip elements in our own UI (defensive; there is none) and tiny hidden nodes.
      if (el.closest('[data-postvault-ui]')) return false;
      // Nested hits inside a feed header are resolved by promoting that header.
      if (!el.matches(FEED_HEADER_SELECTOR) && el.closest(FEED_HEADER_SELECTOR)) return false;
      return true;
    }).map(promotePostRoot);
  }

  function urnFromAttributes(el: Element): string | undefined {
    for (const name of ['data-urn', 'data-id', 'data-sdui-anchor-id', 'id', 'data-testid']) {
      const urn = linkedInActivityUrn(el.getAttribute(name));
      if (urn) return urn;
    }
    const href = el.getAttribute('href');
    if (href && /\/feed\/update\//i.test(href)) {
      const urn = linkedInActivityUrn(href);
      if (urn) return urn;
    }
    return undefined;
  }

  function getUrn(el: Element): string | undefined {
    let node: Element | null = el;
    for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
      const urn = urnFromAttributes(node);
      if (urn) return urn;
      if (node === document.body) break;
    }
    // Current LinkedIn feed posts expose the activity on a nested feed-header anchor.
    const header = el.matches(FEED_HEADER_SELECTOR) ? el : el.querySelector(FEED_HEADER_SELECTOR);
    if (header) {
      const urn = urnFromAttributes(header) ?? linkedInActivityUrn(rawText(header));
      if (urn) return urn;
    }
    // Some LinkedIn variants expose the activity only through a permalink anchor.
    const link = el.querySelector('a[href*="/feed/update/urn:li:"]');
    if (link) {
      const urn = linkedInActivityUrn(link.getAttribute('href'));
      if (urn) return urn;
    }
    return undefined;
  }

  function keyFor(el: Element): string {
    const urn = getUrn(el);
    if (urn) return `urn:${urn}`;
    let key = NON_URN_KEYS.get(el);
    if (!key) {
      keyCounter += 1;
      key = `pv-post-${keyCounter}`;
      NON_URN_KEYS.set(el, key);
    }
    return key;
  }

  function cleanActorName(raw: string): string {
    const lines = dedupeConsecutive(
      cleanMultiline(raw)
        .split('\n')
        .flatMap((line) => line.split(/\s*[•·]\s*/))
        .map((line) => line.trim())
        .filter(Boolean),
    );
    let name = lines[0] ?? '';
    name = name
      .replace(/\s*[•·]\s*(?:1st|2nd|3rd\+?|Following|Follow|Connection|Connections).*$/i, '')
      .replace(/\s+Follow(?:ing)?$/i, '')
      .replace(/^(?:Follow|Connect)\s+/i, '')
      .trim();
    // If the first line was a UI label, try the next distinct line.
    if (/^(follow|connect|premium|verified|linkedin member)$/i.test(name)) {
      name = lines.slice(1).find((l) => !/^(follow|connect|premium|verified)$/i.test(l)) ?? name;
    }
    return cleanInline(name).slice(0, 120);
  }

  function extractAuthor(root: Element): { author: Author; profileUrl?: string; capturedName?: string } {
    const nameSelectors = [
      '.update-components-actor__name',
      '[class*="update-components-actor__name"]',
      '.feed-shared-actor__name',
      '[class*="feed-shared-actor__name"]',
      '[data-testid="actor-name"]',
      '[class*="actor__name"]',
      '[class*="actor-name"]',
    ];
    let name = '';
    const header = root.matches(FEED_HEADER_SELECTOR) ? root : root.querySelector(FEED_HEADER_SELECTOR);
    if (header) {
      const headerText = cleanMultiline(rawText(header));
      if (headerText) name = cleanActorName(headerText);
    }
    if (!name) {
      const nameNode = firstWithText(root, nameSelectors);
      if (nameNode) name = cleanActorName(nameNode.text);
    }

    const actorArea = root.querySelector('.update-components-actor, .feed-shared-actor') ?? root;
    const profileAnchors = Array.from(actorArea.querySelectorAll('a[href]')).filter((a) => /\/(in|company|school)\//.test(a.getAttribute('href') ?? ''));
    let profileUrl: string | undefined;
    for (const anchor of profileAnchors) {
      const href = (anchor as HTMLAnchorElement).href || anchor.getAttribute('href') || '';
      if (!href || !/linkedin\.com/i.test(href)) continue;
      const canonical = canonicalizeLinkedInUrl(href);
      if (/linkedin\.com\/(in|company|school)\//i.test(canonical)) {
        profileUrl = canonical;
        break;
      }
    }

    if (!name) {
      // Fallback: actor link text usually starts with the name, then headline/time/Follow.
      const actorLink = root.querySelector('a.update-components-actor__meta, a.feed-shared-actor__meta, a[href*="/in/"], a[href*="/company/"]');
      if (actorLink) {
        const lines = cleanMultiline(rawText(actorLink)).split('\n').map(cleanInline).filter(Boolean);
        for (const line of lines) {
          if (/^(follow|connect|\+\s*follow|•\s*3rd\+?|3rd\+?)$/i.test(line)) continue;
          if (/^\d+[smhdw]y?\s*[•·]?/i.test(line)) continue;
          const candidate = cleanActorName(line);
          if (candidate && !/^\d+[smhdw]y?$/i.test(candidate)) {
            name = candidate;
            break;
          }
        }
      }
    }

    const headlineNode = firstWithText(root, [
      '.update-components-actor__description',
      '[class*="update-components-actor__description"]',
      '.feed-shared-actor__description',
      '[class*="feed-shared-actor__description"]',
      '[data-testid="actor-description"]',
    ]);
    let headline = headlineNode ? cleanInline(headlineNode.text.split('\n')[0]) : '';
    if (/^(follow|connect|\d+[smhdw]y?\s*[•·]?.*)$/i.test(headline)) headline = '';
    if (headline.length > 160) headline = truncate(headline, 160);

    return {
      author: { name: name || 'LinkedIn member', headline: headline || undefined, profileUrl },
      profileUrl,
      capturedName: name || undefined,
    };
  }

  function extractText(root: Element): string {
    const selectors = [
      POST_TEXT_SELECTOR,
      '.update-components-text',
      '[class*="update-components-text"]',
      '.feed-shared-update-v2__description',
      '[class*="feed-shared-update-v2__description"]',
      '[class*="feed-shared-inline-show-more-text"]',
      '[class*="update-components-update-v2__commentary"]',
    ];
    for (const selector of selectors) {
      const nodes = Array.from(root.querySelectorAll(selector));
      for (const node of nodes) {
        // Skip text that belongs to a comment or a nested shared post with its own actor.
        if (node.closest(CALLBACK_EXCLUSION_SELECTOR)) continue;
        const text = stripSeeMore(rawText(node));
        if (text.length >= 2) return text.slice(0, 20_000);
      }
    }
    // Fallback for LinkedIn's hashed/rewritten class names: take the largest
    // post-text paragraph or text block that is not part of a comment or control.
    const exclusions = '.comments-comment-item, .comments-comment-box, [class*="comments-comment"], [data-postvault-ui], button, [role="button"], .update-components-actor, .feed-shared-actor';
    for (const selector of ['p', '[dir="ltr"]', '[data-testid*="text"]']) {
      let best = '';
      for (const node of Array.from(root.querySelectorAll(selector))) {
        if (node.closest(exclusions)) continue;
        if (node.querySelector('a[href*="/in/"], a[href*="/company/"]') && rawText(node).length > 600) continue;
        const text = stripSeeMore(rawText(node));
        if (text.length > best.length && text.length >= 12) best = text;
      }
      if (best) return best.slice(0, 20_000);
    }
    return '';
  }

  function extractPostPermalink(root: Element, urn: string | undefined): string {
    const anchors = Array.from(root.querySelectorAll('a[href]'));
    for (const anchor of anchors) {
      const href = (anchor as HTMLAnchorElement).href || anchor.getAttribute('href') || '';
      if (!/linkedin\.com/i.test(href) || !/\/(feed\/update|posts)\//i.test(href)) continue;
      const url = canonicalizeLinkedInUrl(href);
      if (/\/feed\/update\/urn:li:|linkedin\.com\/posts\//i.test(url)) return url;
    }
    if (urn) return `https://www.linkedin.com/feed/update/${urn}/`;
    if (/\/(feed\/update|posts)\//i.test(location.pathname)) return canonicalizeLinkedInUrl(location.href);
    return '';
  }

  function extractUrl(root: Element, urn: string | undefined): string {
    return extractPostPermalink(root, urn) || canonicalizeLinkedInUrl(location.href);
  }

  function extractOutboundLinks(root: Element, sourceUrl: string): string[] {
    const source = comparableHref(sourceUrl);
    const seen = new Set<string>();
    const links: string[] = [];
    for (const anchor of Array.from(root.querySelectorAll('a[href]'))) {
      if (anchor.closest('.update-components-actor, .feed-shared-actor, .comments-comment-item, .comments-comment-box, [class*="comments-comment"], [data-postvault-ui], button, [role="button"]')) continue;
      const raw = (anchor as HTMLAnchorElement).href || anchor.getAttribute('href') || '';
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        continue;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      const href = url.href;
      const key = comparableHref(href);
      if (!key || key === source || seen.has(href)) continue;
      seen.add(href);
      links.push(href);
      if (links.length >= 40) break;
    }
    return links;
  }

  function comparableHref(raw: string): string {
    if (!raw) return '';
    try {
      const url = new URL(raw);
      return `${url.protocol}//${url.hostname.toLowerCase()}${url.port ? `:${url.port}` : ''}${url.pathname.replace(/\/+$/, '')}`;
    } catch {
      return '';
    }
  }

  function detectMediaKind(root: Element): DetectedPost['mediaKind'] {
    if (root.querySelector('.update-components-poll, .feed-shared-poll, [class*="update-components-poll"]')) return 'poll';
    if (root.querySelector('.update-components-document, .feed-shared-document, [class*="update-components-document"]')) return 'document';
    if (root.querySelector('video, .update-components-video, .feed-shared-linkedin-video, [class*="update-components-video"]')) return 'video';
    if (root.querySelector('.update-components-image, .feed-shared-image, img.feed-shared-image__image, [class*="update-components-image"]')) return 'image';
    return 'none';
  }

  function extractMetrics(root: Element): DetectedPost['metrics'] | undefined {
    const read = (selectors: string[]): string | undefined => {
      for (const selector of selectors) {
        const el = root.querySelector(selector);
        const text = el ? cleanInline(rawText(el)) : '';
        if (text) return text.replace(/\s*(?:comments?|reposts?|reactions?)$/i, '').trim();
      }
      return undefined;
    };
    const reactions = read(['.social-details-social-counts__reactions-count', '[class*="social-details-social-counts__reactions-count"]']);
    const comments = read(['.social-details-social-counts__comments', '[class*="social-details-social-counts__comments"]']);
    const reposts = read(['.social-details-social-counts__reposts', '[class*="social-details-social-counts__reposts"]']);
    if (!reactions && !comments && !reposts) return undefined;
    return { reactions, comments, reposts };
  }

  function viewportRect(el: Element): DetectedPost['rect'] {
    const r = el.getBoundingClientRect();
    return { top: r.top, left: r.left, width: r.width, height: r.height };
  }

  function isVisible(el: Element): boolean {
    if (!el.isConnected) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 240 || r.height < 70) return false;
    return r.bottom > 8 && r.top < innerHeight - 8 && r.right > 8 && r.left < innerWidth - 8;
  }

  function extractPost(el: Element, options: { requireVisible?: boolean } = {}): DetectedPost | null {
    const rect = viewportRect(el);
    const visible = isVisible(el);
    if (options.requireVisible && !visible) return null;

    const urn = getUrn(el);
    const { author } = extractAuthor(el);
    const text = extractText(el);
    const authorIsFallback = author.name === 'LinkedIn member';
    // Ignore navigation/dropdown wrappers that happen to carry a URN attribute.
    if (authorIsFallback && text.length < 12) return null;

    const url = extractUrl(el, urn);
    const snippet = truncate(text || (detectMediaKind(el) !== 'none' ? 'Visual post — screenshot captures the content.' : 'No text captured.'), 150);

    return {
      key: urn ? `urn:${urn}` : keyFor(el),
      urn,
      url,
      author,
      text,
      snippet,
      pageTitle: document.title,
      isVisible: visible,
      metrics: extractMetrics(el),
      mediaKind: detectMediaKind(el),
      rect,
      viewport: { width: innerWidth, height: innerHeight, dpr: window.devicePixelRatio || 1 },
    };
  }

  /**
   * Resolve nested candidates (an activity URN wrapper, a `.feed-shared-update-v2`
   * child, etc.) into one root per post, preferring the outermost valid element.
   */
  function collectPostRoots(): Element[] {
    const candidates = findPostCandidates();
    // Sort by DOM depth (outermost first) so wrappers win over nested duplicates.
    const depth = (el: Element) => {
      let d = 0;
      let n: Element | null = el;
      while (n) {
        d += 1;
        n = n.parentElement;
      }
      return d;
    };
    candidates.sort((a, b) => depth(a) - depth(b));

    const selected: Element[] = [];
    for (const el of candidates) {
      if (selected.some((root) => root === el || root.contains(el))) continue;
      const urn = getUrn(el);
      // Same URN already selected in another wrapper? Keep the first (outermost).
      if (urn && selected.some((root) => getUrn(root) === urn)) continue;
      // Validate before accepting so a content-less wrapper doesn't hide a real post.
      const extracted = extractPost(el);
      if (!extracted) continue;
      selected.push(el);
    }
    return selected;
  }

  function scanPosts(): ScanResult {
    const pageUrl = location.href;
    const pageTitle = document.title;
    const pageType: ScanResult['pageType'] = /\/(feed\/update|posts)\//i.test(location.pathname) ? 'post' : /\/feed\/?/i.test(location.pathname) ? 'feed' : 'other';
    const roots = collectPostRoots();
    const posts: DetectedPost[] = [];
    const seenUrns = new Set<string>();
    for (const root of roots) {
      const post = extractPost(root, { requireVisible: true });
      if (!post) continue;
      // A page-level post detail page may contain the same post in the main column and in a right rail; keep the largest.
      if (post.urn && seenUrns.has(post.urn)) continue;
      if (post.urn) seenUrns.add(post.urn);
      posts.push(post);
      if (posts.length >= 8) break;
    }
    // Deduplicate identical URLs without URNs.
    const unique: DetectedPost[] = [];
    const seenUrls = new Set<string>();
    for (const post of posts) {
      if (!post.urn && seenUrls.has(post.url)) continue;
      seenUrls.add(post.url);
      unique.push(post);
    }
    unique.sort((a, b) => (a.rect?.top ?? 0) - (b.rect?.top ?? 0));
    return { supported: true, pageType, pageTitle, pageUrl, posts: unique };
  }

  function findRootByKey(key: string): Element | null {
    const roots = collectPostRoots();
    for (const root of roots) {
      if (keyFor(root) === key) return root;
    }
    return null;
  }

  interface InlineSaveAction {
    host: HTMLDivElement;
    button: HTMLButtonElement;
    status: HTMLDivElement;
    postKey: string;
  }

  const inlineActions = new WeakMap<Element, InlineSaveAction>();

  function createInlineSaveAction(root: Element): InlineSaveAction {
    const host = document.createElement('div');
    host.dataset.postvaultUi = 'true';
    host.style.cssText = 'display:block;position:relative;z-index:1;margin:4px 8px;';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host { font: 500 12px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #17212b; }
      .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      button { appearance: none; border: 1px solid #0a66c2; border-radius: 999px; background: #fff; color: #0a66c2; cursor: pointer; font: inherit; font-weight: 650; padding: 6px 12px; }
      button:hover:not(:disabled) { background: #edf6ff; }
      button:focus-visible { outline: 2px solid #0a66c2; outline-offset: 2px; }
      button:disabled { cursor: default; opacity: .7; }
      .status { color: #394b59; }
      .status:empty { display: none; }
    `;
    const row = document.createElement('div');
    row.className = 'row';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Save to PostVault';
    button.setAttribute('aria-label', 'Save this LinkedIn post to PostVault');
    const status = document.createElement('div');
    status.className = 'status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    row.append(button, status);
    shadow.append(style, row);
    const action: InlineSaveAction = { host, button, status, postKey: keyFor(root) };
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (button.disabled) return;
      const { author, capturedName } = extractAuthor(root);
      const urn = getUrn(root);
      const sourceUrl = extractPostPermalink(root, urn);
      const post = {
        postUrn: urn,
        sourceUrl,
        authorName: capturedName,
        authorHeadline: author.headline,
        authorProfileUrl: author.profileUrl,
        text: extractText(root),
        links: extractOutboundLinks(root, sourceUrl),
      };
      button.disabled = true;
      button.textContent = 'Saving…';
      status.textContent = '';
      try {
        chrome.runtime.sendMessage({ type: 'SAVE_POST_FROM_PAGE', post }, (response: { ok?: boolean; error?: string; missingFields?: string[]; alreadySaved?: boolean } | undefined) => {
          const runtimeError = chrome.runtime.lastError;
          if (runtimeError || !response) {
            button.disabled = false;
            button.textContent = 'Save to PostVault';
            status.textContent = 'Could not save this post. Check the extension and try again.';
            return;
          }
          if (!response.ok) {
            button.disabled = false;
            button.textContent = 'Save to PostVault';
            status.textContent = response.error || 'Nothing was saved.';
            return;
          }
          button.textContent = response.alreadySaved ? 'Already saved' : 'Saved';
          const missing = response.missingFields ?? [];
          status.textContent = missing.length
            ? `${response.alreadySaved ? 'Already saved' : 'Saved'}; missing: ${missing.join(', ')}.`
            : response.alreadySaved
              ? 'Already saved to your local library.'
              : 'Saved to your local library.';
        });
      } catch {
        button.disabled = false;
        button.textContent = 'Save to PostVault';
        status.textContent = 'Could not save this post. Check the extension and try again.';
      }
    });
    root.prepend(host);
    inlineActions.set(root, action);
    return action;
  }

  function syncInlineSaveActions(): void {
    const candidates = findPostCandidates();
    const depth = (el: Element) => {
      let value = 0;
      for (let node: Element | null = el; node; node = node.parentElement) value += 1;
      return value;
    };
    candidates.sort((a, b) => depth(a) - depth(b));
    const roots = collectPostRoots();
    for (const candidate of candidates) {
      if (roots.some((root) => root === candidate || root.contains(candidate) || candidate.contains(root))) continue;
      const ownUrn = urnFromAttributes(candidate);
      const postCard = candidate.matches('.feed-shared-update-v2, [data-testid="main-feed-activity-card"]');
      if (ownUrn || postCard) roots.push(candidate);
    }
    for (const root of roots) {
      const key = keyFor(root);
      let action = inlineActions.get(root);
      if (!action || !action.host.isConnected) action = createInlineSaveAction(root);
      else if (action.postKey !== key) {
        action.postKey = key;
        action.button.disabled = false;
        action.button.textContent = 'Save to PostVault';
        action.status.textContent = '';
      }
      action.postKey = key;
    }
  }

  async function waitForImages(root: Element): Promise<void> {
    const images = Array.from(root.querySelectorAll('img')).slice(0, 8) as HTMLImageElement[];
    await Promise.all(
      images.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) {
              resolve();
              return;
            }
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              resolve();
            };
            img.addEventListener('load', finish, { once: true });
            img.addEventListener('error', finish, { once: true });
            setTimeout(finish, 700);
          }),
      ),
    );
  }

  async function preparePost(key: string): Promise<CapturedPostRect> {
    let root = findRootByKey(key);
    if (!root) {
      // A post might have been recycled by React; scan once more after a tick.
      await wait(80);
      root = findRootByKey(key);
    }
    if (!root) return { ok: false, key, reason: 'That post is no longer on screen. Scroll back to it and refresh.' };

    root.scrollIntoView({ behavior: 'auto', block: 'start' });
    const firstRect = root.getBoundingClientRect();
    // scrollIntoView aligns to y=0; nudge so the sticky nav doesn't cover the author strip.
    const desiredTop = Math.min(SCROLL_OFFSET, Math.max(8, innerHeight * 0.06));
    const delta = firstRect.top - desiredTop;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, left: 0, behavior: 'auto' });

    await wait(280);
    await waitForImages(root);
    await wait(120);

    const r = root.getBoundingClientRect();
    const left = Math.max(0, Math.ceil(r.left));
    const top = Math.max(0, Math.ceil(r.top));
    const right = Math.min(innerWidth, Math.floor(r.right));
    const bottom = Math.min(innerHeight, Math.floor(r.bottom));
    const width = right - left;
    const height = bottom - top;
    if (width < 180 || height < 48) {
      return { ok: false, key, reason: 'Most of this post is off screen. Scroll it into view and try again.' };
    }
    return {
      ok: true,
      key,
      rect: { top, left, width, height },
      viewport: { width: innerWidth, height: innerHeight, dpr: window.devicePixelRatio || 1 },
    };
  }

  function extractPage(): ExtractedPage {
    const meta = (selector: string): string => {
      const el = document.querySelector(selector) as HTMLMetaElement | null;
      return el?.content ? cleanInline(el.content) : '';
    };
    const canonical = (document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null)?.href;
    const h1 = document.querySelector('h1');
    const title = meta('meta[property="og:title"]') || (h1 ? cleanInline(rawText(h1)) : '') || document.title || 'LinkedIn page';
    return {
      title: title.replace(/\s*\|\s*LinkedIn\s*$/i, '').slice(0, 180),
      url: canonicalizeLinkedInUrl(canonical || location.href),
      description: meta('meta[property="og:description"]') || meta('meta[name="description"]') || '',
      siteName: meta('meta[property="og:site_name"]') || 'LinkedIn',
      author: meta('meta[name="author"]') || undefined,
    };
  }

  // Tell an open side panel when scrolling reveals a different set of posts.
  let lastSignature = '';
  let scrollTimer: ReturnType<typeof setTimeout> | undefined;
  function announceVisiblePosts(): void {
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      let signature = '';
      try {
        const result = scanPosts();
        signature = result.posts.map((p) => p.key).join('|');
      } catch {
        return;
      }
      if (signature === lastSignature) return;
      lastSignature = signature;
      try {
        chrome.runtime.sendMessage({ type: 'PV_POSTS_CHANGED' }, () => void chrome.runtime.lastError);
      } catch {
        // Extension was reloaded; ignore.
      }
    }, 320);
  }

  window.addEventListener('scroll', announceVisiblePosts, { passive: true });
  window.addEventListener('resize', announceVisiblePosts, { passive: true });

  let actionSyncTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleInlineActionSync = () => {
    if (actionSyncTimer) clearTimeout(actionSyncTimer);
    actionSyncTimer = setTimeout(syncInlineSaveActions, 120);
  };
  syncInlineSaveActions();
  const feedObserver = new MutationObserver(scheduleInlineActionSync);
  if (document.documentElement) {
    feedObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'data-urn', 'data-id', 'data-sdui-anchor-id', 'id', 'href'],
    });
  }

  chrome.runtime.onMessage.addListener((message: { type?: string; key?: string }, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return undefined;
    switch (message.type) {
      case 'PV_PING':
        sendResponse({ ok: true, supported: true });
        return undefined;
      case 'PV_SCAN':
        try {
          sendResponse(scanPosts());
        } catch (error) {
          sendResponse({ supported: false, pageType: 'other', pageTitle: document.title, pageUrl: location.href, posts: [], error: String(error) });
        }
        return undefined;
      case 'PV_PREPARE':
        preparePost(message.key ?? '')
          .then(sendResponse)
          .catch((error) => sendResponse({ ok: false, key: message.key ?? '', reason: String(error) }));
        return true;
      case 'PV_EXTRACT_PAGE':
        sendResponse(extractPage());
        return undefined;
      default:
        return undefined;
    }
  });
})();
