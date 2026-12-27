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

import type { Author, DetectedPost } from './lib/types';
import {
  canonicalizeLinkedInUrl,
  linkedInActivityUrn,
  linkedInPostUrlForUrn,
  resolveLinkedInRedirectUrl,
  truncate,
} from './lib/utils';
import {
  SCREENSHOT_JPEG_QUALITY,
  STITCH_OVERLAP,
  STITCH_TOP_GAP,
  fitStitchDimensions,
  stitchHeightCap,
} from './lib/screenshot';

const GLOBAL_FLAG = '__postvaultContentLoaded__';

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

  // Skip comments, our own UI, and nested interactive controls when reading a post.
  // Do not exclude [data-component-type="LazyColumn"]: LinkedIn uses it for the
  // main feed column itself, so doing so hides every post.
  const COMMENT_EXCLUSION_SELECTOR = [
    '.comments-comment-item',
    '.comments-comment-box',
    '[class*="comments-comment"]',
    '[id^="replaceableComment_"]',
    '[id*="urn:li:comment:"]',
    '[data-testid*="commentList"]',
    '[data-testid*="comment-list"]',
    '[data-postvault-ui]',
  ].join(',');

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
    // Current LinkedIn feed cards are semantic list items inside the main feed.
    '[data-testid="mainFeed"] [role="listitem"]',
    '[role="feed"] > [role="listitem"]',
    '[role="listitem"]',
  ].join(',');

  const NON_URN_KEYS = new WeakMap<Element, string>();
  let keyCounter = 0;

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
    '[data-testid="mainFeed"] [role="listitem"]',
    '[role="feed"] > [role="listitem"]',
    '[role="listitem"]',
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
    'a[href*="-activity-"]',
    'a[href*="/posts/"]',
    '[data-clipboard-text*="-activity-"]',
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
    const semantic = header.closest(POST_CONTAINER_SELECTOR);
    if (semantic && !semantic.closest(COMMENT_EXCLUSION_SELECTOR)) return semantic;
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
      if (textBox && !textBox.closest(COMMENT_EXCLUSION_SELECTOR)) {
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

  const POST_MENU_LABEL_SELECTOR = [
    '[aria-label^="Open control menu for post by "]',
    '[aria-label^="Hide post by "]',
    '[aria-label^="Save post by "]',
    '[aria-label^="Unsave post by "]',
    '[aria-label^="Stop seeing post by "]',
    '[aria-label^="Report post by "]',
  ].join(',');

  function looksLikePostCandidate(el: Element): boolean {
    if (el.closest(COMMENT_EXCLUSION_SELECTOR)) return false;
    if (el.matches(FEED_HEADER_SELECTOR)) return true;
    if (!el.matches('[role="listitem"]')) return true;
    // Generic list items are only feed posts when they carry a post signal.
    if (el.querySelector(POST_MENU_LABEL_SELECTOR)) return true;
    const headings = Array.from(el.querySelectorAll('h1, h2, h3'));
    if (headings.some((heading) => /^Feed post$/i.test(cleanInline(rawText(heading))))) return true;
    const textBox = el.querySelector(POST_TEXT_SELECTOR);
    if (textBox && !textBox.closest(COMMENT_EXCLUSION_SELECTOR)) return true;
    if (urnsIn(el).size > 0) return true;
    return false;
  }

  function findPostCandidates(): Element[] {
    return Array.from(document.querySelectorAll(POST_SELECTOR)).filter((el) => {
      // Skip elements in our own UI (defensive; there is none) and tiny hidden nodes.
      if (el.closest('[data-postvault-ui]')) return false;
      // Nested hits inside a feed header are resolved by promoting that header.
      if (!el.matches(FEED_HEADER_SELECTOR) && el.closest(FEED_HEADER_SELECTOR)) return false;
      if (!looksLikePostCandidate(el)) return false;
      return true;
    }).map(promotePostRoot);
  }

  function urnFromAttributes(el: Element): string | undefined {
    for (const name of ['data-urn', 'data-id', 'data-sdui-anchor-id', 'id', 'data-testid', 'data-clipboard-text', 'href']) {
      const urn = linkedInActivityUrn(el.getAttribute(name));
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
    // A list-item card may own the URN on a descendant other than the header anchor.
    for (const node of Array.from(el.querySelectorAll('[data-urn], [data-id], [id], [data-sdui-anchor-id]'))) {
      if (node.closest(COMMENT_EXCLUSION_SELECTOR)) continue;
      const urn = urnFromAttributes(node);
      if (urn) return urn;
    }
    // Live LinkedIn exposes the activity through /posts/<slug>-activity-<digits>
    // permalinks, post-action links, data attributes, or clipboard payloads anywhere
    // in the card — not only on the feed header.
    for (const node of Array.from(el.querySelectorAll('a[href], [data-urn], [data-id], [id], [data-testid], [data-clipboard-text]'))) {
      if (node.closest(COMMENT_EXCLUSION_SELECTOR)) continue;
      const urn = urnFromAttributes(node);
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

  const AUTHOR_ARIA_PATTERNS = [
    /^Open control menu for post by\s+(.+)$/i,
    /^Hide post by\s+(.+)$/i,
    /^(?:Save|Unsave) post by\s+(.+)$/i,
    /^Stop seeing post by\s+(.+)$/i,
    /^Report post by\s+(.+)$/i,
  ];

  function authorNameFromAriaLabels(root: Element): string {
    for (const node of Array.from(root.querySelectorAll('[aria-label]'))) {
      if (node.closest(COMMENT_EXCLUSION_SELECTOR)) continue;
      const label = cleanInline(node.getAttribute('aria-label') ?? '');
      if (!label) continue;
      for (const pattern of AUTHOR_ARIA_PATTERNS) {
        const match = label.match(pattern);
        if (!match) continue;
        const name = cleanActorName(match[1]);
        if (name && !/^(?:linkedin|linkedin member)$/i.test(name)) return name;
      }
    }
    return '';
  }

  function findProfileUrl(root: Element, name: string): string | undefined {
    const anchors = Array.from(root.querySelectorAll('a[href]')).filter((anchor) => {
      if (anchor.closest(COMMENT_EXCLUSION_SELECTOR)) return false;
      if (anchor.closest('button, [role="button"]')) return false;
      const href = anchor.getAttribute('href') ?? '';
      return /(^|\/\/)(www\.)?linkedin\.com\/(in|company|school)\//i.test(href) || /^\/(in|company|school)\//i.test(href);
    });
    const named = name
      ? anchors.find((anchor) => {
          const text = cleanInline(rawText(anchor));
          const aria = cleanInline(anchor.getAttribute('aria-label') ?? '');
          const lower = name.toLowerCase();
          return text.toLowerCase().includes(lower) || aria.toLowerCase().includes(lower);
        })
      : undefined;
    const ordered = named ? [named, ...anchors.filter((anchor) => anchor !== named)] : anchors;
    for (const anchor of ordered) {
      const href = (anchor as HTMLAnchorElement).href || anchor.getAttribute('href') || '';
      if (!href || !/linkedin\.com/i.test(href)) continue;
      const canonical = canonicalizeLinkedInUrl(href);
      if (/linkedin\.com\/(in|company|school)\//i.test(canonical)) return canonical;
    }
    return undefined;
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
    let name = authorNameFromAriaLabels(root);
    const header = root.matches(FEED_HEADER_SELECTOR) ? root : root.querySelector(FEED_HEADER_SELECTOR);
    if (!name && header && !header.closest(COMMENT_EXCLUSION_SELECTOR)) {
      const headerText = cleanMultiline(rawText(header));
      if (headerText) name = cleanActorName(headerText);
    }
    if (!name) {
      const nameNode = firstWithText(root, nameSelectors);
      if (nameNode && !nameNode.el.closest(COMMENT_EXCLUSION_SELECTOR)) name = cleanActorName(nameNode.text);
    }

    let profileUrl = findProfileUrl(root, name);

    if (!name) {
      // Fallback: actor link text usually starts with the name, then headline/time/Follow.
      const actorLink = root.querySelector('a.update-components-actor__meta, a.feed-shared-actor__meta, a[href*="/in/"], a[href*="/company/"]');
      if (actorLink && !actorLink.closest(COMMENT_EXCLUSION_SELECTOR)) {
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
      if (!profileUrl) profileUrl = findProfileUrl(root, name);
    }

    const headlineNode = firstWithText(root, [
      '.update-components-actor__description',
      '[class*="update-components-actor__description"]',
      '.feed-shared-actor__description',
      '[class*="feed-shared-actor__description"]',
      '[data-testid="actor-description"]',
    ]);
    let headline = headlineNode && !headlineNode.el.closest(COMMENT_EXCLUSION_SELECTOR) ? cleanInline(headlineNode.text.split('\n')[0]) : '';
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
      let best = '';
      for (const node of nodes) {
        // Skip text that belongs to a comment or another post inside the card.
        if (node.closest(COMMENT_EXCLUSION_SELECTOR)) continue;
        const text = stripSeeMore(rawText(node));
        if (text.length > best.length) best = text;
      }
      if (best.length >= 2) return best.slice(0, 20_000);
    }
    // Fallback for LinkedIn's hashed/rewritten class names: take the largest
    // post-text paragraph or text block that is not part of a comment or control.
    const exclusions = `${COMMENT_EXCLUSION_SELECTOR}, button, [role="button"], .update-components-actor, .feed-shared-actor`;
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
      if (anchor.closest(COMMENT_EXCLUSION_SELECTOR)) continue;
      const rawHref = anchor.getAttribute('href') || '';
      const href = (anchor as HTMLAnchorElement).href || rawHref;
      if (!/linkedin\.com/i.test(href) && !/^\/(?:feed\/update|posts)\//i.test(rawHref)) continue;
      if (!/\/(feed\/update|posts)\//i.test(href)) continue;
      // Accept canonical post permalinks: /feed/update/urn:li:... or
      // /posts/<slug>-activity-<digits>... (query parameters are dropped).
      if (!/\/feed\/update\/urn:li:/i.test(href) && !/\/posts\/[^/?#]*-activity-\d{6,}/i.test(href)) continue;
      const url = canonicalizeLinkedInUrl(href);
      if (/\/feed\/update\/urn:li:|linkedin\.com\/posts\//i.test(url)) return url;
    }
    const cardUrn = urn ?? getUrn(root);
    if (cardUrn) return linkedInPostUrlForUrn(cardUrn);
    if (/\/(feed\/update|posts)\//i.test(location.pathname)) return canonicalizeLinkedInUrl(location.href);
    return '';
  }

  function extractUrl(root: Element, urn: string | undefined): string {
    return extractPostPermalink(root, urn);
  }

  function extractOutboundLinks(root: Element, sourceUrl: string): string[] {
    const source = comparableHref(sourceUrl);
    const seen = new Set<string>();
    const links: string[] = [];
    const linkExclusions = `${COMMENT_EXCLUSION_SELECTOR}, .update-components-actor, .feed-shared-actor, button, [role="button"]`;
    for (const anchor of Array.from(root.querySelectorAll('a[href]'))) {
      if (anchor.closest(linkExclusions)) continue;
      const raw = (anchor as HTMLAnchorElement).href || anchor.getAttribute('href') || '';
      const resolved = resolveLinkedInRedirectUrl(raw);
      if (!resolved) continue;
      let url: URL;
      try {
        url = new URL(resolved);
      } catch {
        continue;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      // Mentions, hashtags and profile links stay on LinkedIn; only keep
      // destinations that leave LinkedIn.
      if (/(^|\.)linkedin\.com$/i.test(url.hostname)) continue;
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

    let urn = getUrn(el);
    const { author } = extractAuthor(el);
    const text = extractText(el);
    const authorIsFallback = author.name === 'LinkedIn member';
    // Ignore navigation/dropdown wrappers that happen to carry a URN attribute.
    if (authorIsFallback && text.length < 12) return null;

    const url = extractUrl(el, urn);
    if (!urn) urn = linkedInActivityUrn(url);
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

  interface InlineSaveAction {
    host: HTMLDivElement;
    button: HTMLButtonElement;
    status: HTMLDivElement;
    postKey: string;
  }

  const inlineActions = new WeakMap<Element, InlineSaveAction>();

  function captureGeometryFor(root: Element): { rect: { top: number; left: number; width: number; height: number }; viewport: { width: number; height: number; dpr: number } } | null {
    const r = root.getBoundingClientRect();
    const left = Math.max(0, Math.ceil(r.left));
    const top = Math.max(0, Math.ceil(r.top));
    const right = Math.min(innerWidth, Math.floor(r.right));
    const bottom = Math.min(innerHeight, Math.floor(r.bottom));
    const width = right - left;
    const height = bottom - top;
    if (width < 40 || height < 40) return null;
    return {
      rect: { top, left, width, height },
      viewport: { width: innerWidth, height: innerHeight, dpr: window.devicePixelRatio || 1 },
    };
  }

  let noticeHost: HTMLDivElement | null = null;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let noticeClearTimer: ReturnType<typeof setTimeout> | undefined;

  const NOTICE_VISIBLE_MS = 2000;
  const NOTICE_FADE_MS = 250;
  const STITCH_BOTTOM_GAP = 8;
  const STITCH_PAINT_MS = 90;
  const VISIBLE_CAPTURE_SPACING_MS = 560;
  let lastVisibleCaptureAt = 0;

  function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function nextPaint(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }

  async function requestVisibleTabCapture(): Promise<string> {
    const sinceLast = Date.now() - lastVisibleCaptureAt;
    if (lastVisibleCaptureAt > 0 && sinceLast < VISIBLE_CAPTURE_SPACING_MS) {
      await wait(VISIBLE_CAPTURE_SPACING_MS - sinceLast);
    }
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(
          { type: 'CAPTURE_VISIBLE_TAB' },
          (response?: { ok?: boolean; dataUrl?: string; error?: string }) => {
            const runtimeError = chrome.runtime.lastError;
            lastVisibleCaptureAt = Date.now();
            if (runtimeError || !response) {
              reject(new Error(runtimeError?.message || response?.error || 'Screenshot capture failed.'));
              return;
            }
            if (!response.ok || typeof response.dataUrl !== 'string' || !/^data:image\//i.test(response.dataUrl)) {
              reject(new Error(response.error || 'Screenshot capture failed.'));
              return;
            }
            resolve(response.dataUrl);
          },
        );
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Screenshot capture failed.'));
      }
    });
  }

  function loadCaptureImage(dataUrl: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('The screenshot image could not be decoded.'));
      image.src = dataUrl;
    });
  }

  function findScrollContainer(root: Element): HTMLElement | null {
    let node = root.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      const style = getComputedStyle(node);
      const overflowY = style.overflowY;
      if ((overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') && node.scrollHeight > node.clientHeight + 4) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function scrollCaptureBy(delta: number, container: HTMLElement | null): void {
    if (!delta) return;
    if (container) container.scrollTop += delta;
    else window.scrollTo(window.scrollX, window.scrollY + delta);
  }

  /** Fixed/sticky horizontal bars hugging the top of the viewport (LinkedIn's global nav). */
  function findStickyTopBars(root: Element): HTMLElement[] {
    const bars: HTMLElement[] = [];
    const seen = new Set<Element>();
    const consider = (el: Element | null): void => {
      if (!(el instanceof HTMLElement) || seen.has(el)) return;
      seen.add(el);
      if (el === root || el.contains(root) || root.contains(el)) return;
      if (el.closest('[data-postvault-ui]') || el.hasAttribute('data-postvault-notice')) return;
      const style = getComputedStyle(el);
      if (style.position !== 'fixed' && style.position !== 'sticky') return;
      if (style.visibility === 'hidden' || style.display === 'none') return;
      const rect = el.getBoundingClientRect();
      if (rect.height < 18 || rect.height > 180) return;
      if (rect.width < window.innerWidth * 0.5) return;
      if (rect.top > 8 || rect.bottom <= 0) return;
      bars.push(el);
    };
    document
      .querySelectorAll(
        'header, #global-nav, .global-nav, [role="banner"], [data-testid="top-nav"], [class*="global-nav"], [style*="position: fixed"], [style*="position: sticky"]',
      )
      .forEach(consider);
    for (const child of Array.from(document.body?.children ?? [])) {
      consider(child);
      for (const nested of Array.from(child.children)) consider(nested);
    }
    return bars;
  }

  function hideStickyTopBars(root: Element): () => void {
    const bars = findStickyTopBars(root).map((el) => ({
      el,
      value: el.style.getPropertyValue('visibility'),
      priority: el.style.getPropertyPriority('visibility'),
    }));
    for (const bar of bars) bar.el.style.setProperty('visibility', 'hidden', 'important');
    return () => {
      for (const bar of bars) {
        if (bar.value) bar.el.style.setProperty('visibility', bar.value, bar.priority);
        else bar.el.style.removeProperty('visibility');
      }
    };
  }

  interface StitchedScreenshot {
    dataUrl: string;
    width: number;
    height: number;
    segments: number;
    partial: boolean;
  }

  /**
   * Scrolls the post through the viewport and stitches consecutive viewport
   * segments into one low-resolution JPEG. Restores the original scroll
   * position and any temporarily hidden LinkedIn sticky bars in all cases.
   * Returns the segments captured so far if a later segment fails.
   */
  async function captureFullPostScreenshot(root: Element, actionHost: HTMLElement): Promise<StitchedScreenshot | null> {
    const initialRect = root.getBoundingClientRect();
    const leftCss = Math.max(0, Math.round(initialRect.left));
    const rightCss = Math.min(window.innerWidth, Math.round(initialRect.right));
    const cssWidth = rightCss - leftCss;
    const fullHeight = Math.round(initialRect.height);
    if (cssWidth < 40 || fullHeight < 40) return null;

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const capHeight = stitchHeightCap(viewportHeight, fullHeight);
    const dpr = window.devicePixelRatio || 1;
    const output = fitStitchDimensions(cssWidth * dpr, capHeight * dpr);
    if (output.width < 1 || output.height < 1) return null;

    const scrollContainer = findScrollContainer(root);
    const originalWindowX = window.scrollX;
    const originalWindowY = window.scrollY;
    const originalContainerTop = scrollContainer?.scrollTop ?? 0;
    const restoreSticky = hideStickyTopBars(root);
    const previousActionVisibility = actionHost.style.visibility;
    actionHost.style.setProperty('visibility', 'hidden', 'important');

    let working: HTMLCanvasElement | null = null;
    let context: CanvasRenderingContext2D | null = null;
    let sliceStart = 0;
    let segments = 0;
    let partial = false;

    try {
      working = document.createElement('canvas');
      working.width = output.width;
      working.height = output.height;
      context = working.getContext('2d');
      if (!context) return null;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, output.width, output.height);

      while (sliceStart < capHeight - 1 && segments < 12) {
        const overlap = segments === 0 ? 0 : STITCH_OVERLAP;
        const anchor = Math.max(0, sliceStart - overlap);
        const rectBefore = root.getBoundingClientRect();
        scrollCaptureBy(rectBefore.top + anchor - STITCH_TOP_GAP, scrollContainer);
        await nextPaint();
        await wait(STITCH_PAINT_MS);

        const rectAfter = root.getBoundingClientRect();
        const sliceViewportY = Math.max(0, rectAfter.top + sliceStart);
        const available = viewportHeight - STITCH_BOTTOM_GAP - sliceViewportY;
        if (available < 12) {
          partial = true;
          break;
        }
        const sliceLength = Math.min(available, capHeight - sliceStart);
        let dataUrl: string;
        try {
          dataUrl = await requestVisibleTabCapture();
        } catch (error) {
          console.warn('[PostVault] screenshot segment failed', error);
          partial = true;
          break;
        }
        const image = await loadCaptureImage(dataUrl);
        const imageWidth = image.naturalWidth || viewportWidth;
        const imageHeight = image.naturalHeight || viewportHeight;
        const scaleX = imageWidth / viewportWidth;
        const scaleY = imageHeight / viewportHeight;
        const sx = Math.max(0, Math.min(imageWidth - 1, Math.round(leftCss * scaleX)));
        const sw = Math.max(1, Math.min(imageWidth - sx, Math.round(cssWidth * scaleX)));
        const sy = Math.max(0, Math.min(imageHeight - 1, Math.round(sliceViewportY * scaleY)));
        const sh = Math.max(1, Math.min(imageHeight - sy, Math.round(sliceLength * scaleY)));
        const destY = (sliceStart / capHeight) * output.height;
        const destHeight = (sliceLength / capHeight) * output.height;
        context.drawImage(image, sx, sy, sw, sh, 0, destY, output.width, destHeight);
        segments += 1;
        sliceStart += sliceLength;
        if (sliceLength < 4) break;
      }

      if (!working || !context || segments === 0) return null;
      const finalHeight = Math.max(1, Math.min(output.height, Math.round((sliceStart / capHeight) * output.height)));
      let finalCanvas = working;
      if (finalHeight < output.height) {
        const cropped = document.createElement('canvas');
        cropped.width = output.width;
        cropped.height = finalHeight;
        const croppedContext = cropped.getContext('2d');
        if (!croppedContext) return null;
        croppedContext.drawImage(working, 0, 0, output.width, finalHeight, 0, 0, output.width, finalHeight);
        finalCanvas = cropped;
      }
      const dataUrl = finalCanvas.toDataURL('image/jpeg', SCREENSHOT_JPEG_QUALITY);
      if (!dataUrl.startsWith('data:image/jpeg')) return null;
      return {
        dataUrl,
        width: finalCanvas.width,
        height: finalCanvas.height,
        segments,
        partial: partial || sliceStart < capHeight - 1,
      };
    } catch (error) {
      console.warn('[PostVault] full-post screenshot unavailable', error);
      return null;
    } finally {
      restoreSticky();
      if (previousActionVisibility) actionHost.style.visibility = previousActionVisibility;
      else actionHost.style.removeProperty('visibility');
      if (scrollContainer) scrollContainer.scrollTop = originalContainerTop;
      window.scrollTo(originalWindowX, originalWindowY);
    }
  }

  function hideCaptureNotice(): void {
    if (noticeTimer) {
      clearTimeout(noticeTimer);
      noticeTimer = undefined;
    }
    if (noticeClearTimer) {
      clearTimeout(noticeClearTimer);
      noticeClearTimer = undefined;
    }
    const box = noticeHost?.shadowRoot?.querySelector('.pv-notice') as HTMLDivElement | null;
    if (box) {
      box.classList.remove('is-visible');
      box.textContent = '';
      box.removeAttribute('data-kind');
    }
  }

  function showCaptureNotice(kind: 'captured' | 'already-saved' | 'error', author?: string): void {
    if (!document.documentElement) return;
    if (!noticeHost || !noticeHost.isConnected) {
      const host = document.createElement('div');
      host.dataset.postvaultNotice = 'true';
      host.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;pointer-events:none;';
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        :host { font: 600 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
        .pv-notice { max-width: 340px; padding: 10px 14px; border-radius: 12px; background: #17212b; color: #fff; box-shadow: 0 16px 34px -14px rgba(8, 10, 16, 0.55); opacity: 0; transform: translateY(-6px); transition: opacity 0.25s ease, transform 0.25s ease; }
        .pv-notice.is-visible { opacity: 1; transform: translateY(0); transition-duration: 0.12s; }
        .pv-notice[data-kind="captured"] { background: #065f46; }
        .pv-notice[data-kind="already-saved"] { background: #1f2937; }
        .pv-notice[data-kind="error"] { background: #7f1d1d; }
      `;
      const box = document.createElement('div');
      box.className = 'pv-notice';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      shadow.append(style, box);
      document.documentElement.append(host);
      noticeHost = host;
    }
    const box = noticeHost.shadowRoot?.querySelector('.pv-notice') as HTMLDivElement | null;
    if (!box) return;
    if (noticeTimer) clearTimeout(noticeTimer);
    if (noticeClearTimer) clearTimeout(noticeClearTimer);
    const name = author?.trim();
    let message: string;
    if (kind === 'captured') message = name ? `Post by "${name}" was captured` : 'Post captured';
    else if (kind === 'already-saved') message = name ? `Post by "${name}" was already saved` : 'Post was already saved';
    else message = 'Could not save this post';
    box.dataset.kind = kind;
    box.textContent = message;
    box.classList.remove('is-visible');
    // Restart the entrance transition when a new save happens quickly.
    void box.offsetWidth;
    box.classList.add('is-visible');
    noticeTimer = setTimeout(() => {
      box.classList.remove('is-visible');
      noticeClearTimer = setTimeout(() => {
        if (!box.classList.contains('is-visible')) {
          box.textContent = '';
          box.removeAttribute('data-kind');
        }
      }, NOTICE_FADE_MS);
    }, NOTICE_VISIBLE_MS);
  }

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
      const foundUrn = getUrn(root);
      const sourceUrl = extractPostPermalink(root, foundUrn);
      const urn = foundUrn ?? linkedInActivityUrn(sourceUrl);
      const postBase = {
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
      hideCaptureNotice();
      // Keep PostVault's own control out of the captured post screenshot.
      host.style.visibility = 'hidden';
      const restoreAction = () => {
        host.style.visibility = '';
      };
      const sendSave = async () => {
        let stitched: StitchedScreenshot | null = null;
        try {
          stitched = await captureFullPostScreenshot(root, host);
        } catch {
          stitched = null;
        }
        // Geometry fallback for the background crop (used when stitching produced nothing).
        const post = {
          ...postBase,
          capture: captureGeometryFor(root),
          screenshot: stitched ? { dataUrl: stitched.dataUrl, width: stitched.width, height: stitched.height } : undefined,
        };
        try {
          chrome.runtime.sendMessage(
            { type: 'SAVE_POST_FROM_PAGE', post },
            (response:
              | { ok?: boolean; error?: string; missingFields?: string[]; alreadySaved?: boolean; screenshotSaved?: boolean; screenshotError?: string }
              | undefined) => {
              const runtimeError = chrome.runtime.lastError;
              restoreAction();
              if (runtimeError || !response) {
                button.disabled = false;
                button.textContent = 'Save to PostVault';
                status.textContent = 'Could not save this post. Check the extension and try again.';
                showCaptureNotice('error');
                return;
              }
              if (!response.ok) {
                button.disabled = false;
                button.textContent = 'Save to PostVault';
                status.textContent = response.error || 'Nothing was saved.';
                showCaptureNotice('error');
                return;
              }
              button.textContent = response.alreadySaved ? 'Already saved' : 'Saved';
              showCaptureNotice(response.alreadySaved ? 'already-saved' : 'captured', capturedName);
              const missing = response.missingFields ?? [];
              let text = '';
              if (missing.length) {
                text = `${response.alreadySaved ? 'Already saved' : 'Saved'}; missing: ${missing.join(', ')}.`;
              } else if (response.alreadySaved) {
                text = 'Already saved to your local library.';
              } else {
                text = 'Saved to your local library.';
              }
              if (!response.alreadySaved && response.screenshotSaved === false) {
                text = `${text} Screenshot unavailable.`;
              }
              status.textContent = text;
            },
          );
        } catch {
          restoreAction();
          button.disabled = false;
          button.textContent = 'Save to PostVault';
          status.textContent = 'Could not save this post. Check the extension and try again.';
          showCaptureNotice('error');
        }
      };
      // Let the hidden state paint before Chrome captures the visible tab segments.
      setTimeout(() => {
        void sendSave();
      }, 32);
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

  chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return undefined;
    if (message.type === 'PV_PING') {
      sendResponse({ ok: true, supported: true });
    }
    return undefined;
  });
})();
