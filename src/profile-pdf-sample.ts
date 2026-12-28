/**
 * Prototype Profile PDF capture trigger (`https://www.linkedin.com/in/*`).
 *
 * Spike 1 (`epic-linkedin-profile-pdf-snapshots`):
 *   1. Pre-scrolls the active profile page so lazy sections hydrate with zero skeletons.
 *   2. Hides LinkedIn's top nav bar and captures a full-page screenshot of `<main>`
 *      (excluding the right rail and bottom footer) sliced into clean A4-ready pages.
 *   3. Triggers LinkedIn's built-in "Save to PDF" under Resources / More.
 *   4. Background worker appends LinkedIn's PDF after the full-page screenshot pages
 *      and saves `profile-snapshot-sample.pdf` in Downloads.
 */

const FLAG = '__postvaultProfilePdfSampleLoaded__';

(() => {
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return;
  w[FLAG] = true;

  let host: HTMLDivElement | null = null;
  let button: HTMLButtonElement | null = null;
  let statusEl: HTMLDivElement | null = null;
  let capturing = false;
  let lastCaptureAt = 0;

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

  function canonicalProfileUrl(raw: string): string | null {
    try {
      const url = new URL(raw);
      if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return null;
      const m = url.pathname.match(/^\/in\/([^/?#]+)/i);
      if (!m) return null;
      return `https://www.linkedin.com/in/${encodeURIComponent(decodeURIComponent(m[1]).trim().toLowerCase())}/`;
    } catch {
      return null;
    }
  }

  function sendRuntimeMessage<T>(payload: Record<string, unknown>): Promise<T> {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(payload, (response: T | undefined) => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message));
        else resolve(response as T);
      });
    });
  }

  async function captureVisibleTabThrottled(): Promise<string> {
    const elapsed = Date.now() - lastCaptureAt;
    if (lastCaptureAt > 0 && elapsed < 580) {
      await sleep(580 - elapsed);
    }
    const res = await sendRuntimeMessage<{ ok?: boolean; dataUrl?: string; error?: string }>({
      type: 'CAPTURE_VISIBLE_TAB',
    });
    lastCaptureAt = Date.now();
    if (!res?.ok || !res.dataUrl) {
      throw new Error(res?.error || 'Visible tab capture failed.');
    }
    return res.dataUrl;
  }

  function loadImage(dataUrl: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode captured screenshot.'));
      img.src = dataUrl;
    });
  }

  /** Hide fixed/sticky top bars, LinkedIn mini-header, messaging overlays, and PostVault post buttons. */
  function hideFixedChrome(): () => void {
    const hidden: Array<{ el: HTMLElement; prev: string; prio: string }> = [];
    const seen = new Set<HTMLElement>();
    const hideEl = (el: Element | null) => {
      if (!(el instanceof HTMLElement) || seen.has(el)) return;
      if (el.closest('[data-postvault-profile-ui]')) return;
      const style = getComputedStyle(el);
      const isFixedOrSticky = style.position === 'fixed' || style.position === 'sticky';
      const rect = el.getBoundingClientRect();
      const isTopBar =
        el.matches('header, #global-nav, .global-nav, [role="banner"], [data-testid="top-nav"], [class*="global-nav"]') ||
        (isFixedOrSticky && rect.top <= 90 && rect.height >= 24 && rect.height <= 180 && rect.width >= 300);
      const isOverlayOrPv = el.matches(
        '#msg-overlay, .msg-overlay-list-bubble, .msg-overlay-container, [class*="msg-overlay"], [data-postvault-ui], [data-postvault-notice]',
      );
      if (!isTopBar && !isOverlayOrPv) return;
      seen.add(el);
      hidden.push({
        el,
        prev: el.style.getPropertyValue('visibility'),
        prio: el.style.getPropertyPriority('visibility'),
      });
      el.style.setProperty('visibility', 'hidden', 'important');
    };
    document
      .querySelectorAll(
        'header, #global-nav, .global-nav, [role="banner"], [data-testid="top-nav"], [class*="global-nav"], #msg-overlay, .msg-overlay-list-bubble, [class*="msg-overlay"], [data-postvault-ui], [data-postvault-notice]',
      )
      .forEach(hideEl);
    // Also scan for sticky/fixed mini profile headers inside <main> and body children.
    for (const el of Array.from(document.querySelectorAll('main *, body > *, body > * > *'))) {
      const s = getComputedStyle(el);
      if (s.position === 'fixed' || s.position === 'sticky') hideEl(el);
    }
    return () => {
      for (const item of hidden) {
        if (item.prev) item.el.style.setProperty('visibility', item.prev, item.prio);
        else item.el.style.removeProperty('visibility');
      }
    };
  }

  /** Find the actual scrollable container for the profile page (LinkedIn may scroll an inner container or window). */
  function findScrollContainer(start: Element): HTMLElement | null {
    let node = start.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      const style = getComputedStyle(node);
      const oy = style.overflowY;
      if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && node.scrollHeight > node.clientHeight + 20) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function getScrollTop(container: HTMLElement | null): number {
    return container ? container.scrollTop : window.scrollY;
  }

  function setScrollTop(container: HTMLElement | null, y: number): void {
    if (container) container.scrollTop = y;
    else window.scrollTo(window.scrollX, y);
  }

  function getScrollHeight(container: HTMLElement | null): number {
    return container ? container.scrollHeight : Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  }

  /**
   * Find the left/center profile column (strictly excluding the right rail).
   * Anchors on the top profile card containing "Contact info" or the profile <h1>.
   */
  function findProfileColumn(): HTMLElement | null {
    const main = document.querySelector<HTMLElement>('main, [role="main"]');
    if (!main) return null;

    // Anchor on the top card (contains Contact info link or main h1).
    const anchor =
      main.querySelector<HTMLElement>('a[href*="contact-info"]') ??
      main.querySelector<HTMLElement>('h1');
    if (anchor) {
      let node: HTMLElement | null = anchor.parentElement;
      let bestCard: HTMLElement | null = null;
      while (node && node !== main && node !== document.body) {
        const r = node.getBoundingClientRect();
        // Profile column is typically 500–920px wide and narrower than the full main+aside wrapper.
        if (r.width >= 420 && r.width <= Math.min(960, window.innerWidth * 0.78) && r.height >= 160) {
          bestCard = node;
        }
        node = node.parentElement;
      }
      if (bestCard) return bestCard;
    }

    const primary = main.querySelector<HTMLElement>('.scaffold-layout__main, [class*="scaffold-layout__main"]');
    return primary ?? main;
  }

  /** Find the "Resources" (own profile) or "More" (other profiles) button in the top card. */
  function findMoreOrResourcesButton(main: HTMLElement): HTMLButtonElement | null {
    const buttons = Array.from(main.querySelectorAll<HTMLButtonElement>('button'));
    for (const btn of buttons) {
      const text = (btn.innerText || btn.textContent || '').trim();
      const aria = (btn.getAttribute('aria-label') || '').trim();
      if (/^(resources|more)$/i.test(text) || /^(more actions|resources)$/i.test(aria)) {
        return btn;
      }
    }
    return null;
  }

  function findSaveToPdfItem(): HTMLElement | null {
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="button"], button, a, li, div, span'),
    );
    for (const el of candidates) {
      if (el.children.length > 3) continue;
      const text = (el.innerText || '').trim();
      if (/^save to pdf$/i.test(text)) {
        const clickable = (el.closest('button, a, [role="menuitem"], [role="button"]') as HTMLElement | null) ?? el;
        const style = getComputedStyle(clickable);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
        const r = clickable.getBoundingClientRect();
        if (r.width >= 20 && r.height >= 14 && r.top >= 0 && r.top < window.innerHeight) return clickable;
      }
    }
    return null;
  }

  /**
   * Pre-scroll the active page to hydrate lazy LinkedIn sections, then capture
   * the profile column top-to-bottom (excluding the right rail and footer) as
   * clean A4-ready JPEG slices.
   */
  async function captureFullProfilePages(column: HTMLElement): Promise<string[]> {
    const scroller = findScrollContainer(column);
    const origScrollTop = getScrollTop(scroller);
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;

    // 1. Pre-scroll down in steps so LinkedIn loads all lazy sections on the active tab.
    const maxPreSteps = 16;
    let prevHeight = 0;
    let stable = 0;
    for (let i = 0; i < maxPreSteps; i += 1) {
      const totalH = getScrollHeight(scroller);
      const nextY = Math.min(totalH, (i + 1) * Math.round(viewH * 0.85));
      setScrollTop(scroller, nextY);
      await sleep(340);
      const curH = getScrollHeight(scroller);
      const atBottom = getScrollTop(scroller) + viewH >= curH - 40;
      if (atBottom && Math.abs(curH - prevHeight) < 20) {
        stable += 1;
        if (stable >= 2) break;
      } else {
        stable = 0;
        prevHeight = curH;
      }
    }
    setScrollTop(scroller, 0);
    await nextPaint();
    await sleep(250);

    // 2. Measure the profile column's horizontal bounds (strictly excluding the right rail)
    //    and total scrollable content height (stopping before LinkedIn's bottom footer).
    const restoreChrome = hideFixedChrome();
    const pages: string[] = [];
    try {
      const colRect = column.getBoundingClientRect();
      const leftCss = Math.max(0, Math.round(colRect.left));
      const rightCss = Math.min(viewW, Math.round(colRect.right));
      const widthCss = Math.max(40, rightCss - leftCss);

      const totalScrollH = getScrollHeight(scroller);
      const scrollerTopOffset = scroller ? Math.max(0, Math.round(scroller.getBoundingClientRect().top)) : 0;
      const scrollerViewH = scroller ? scroller.clientHeight : viewH;

      // Stop at the bottom of the last profile <section> in the column (before LinkedIn's footer).
      const mainEl = document.querySelector<HTMLElement>('main, [role="main"]');
      const sections = Array.from((mainEl ?? document).querySelectorAll<HTMLElement>('section')).filter((sec) => {
        const r = sec.getBoundingClientRect();
        return r.width >= 350 && Math.abs(r.left - leftCss) <= 40;
      });
      let stopDocY = totalScrollH;
      if (sections.length > 0) {
        const lastSec = sections[sections.length - 1];
        const lastBottom = Math.round(lastSec.getBoundingClientRect().bottom - scrollerTopOffset + getScrollTop(scroller));
        if (lastBottom > 400) stopDocY = Math.min(stopDocY, lastBottom + 16);
      }

      const startDocY = Math.max(0, Math.round(colRect.top - scrollerTopOffset + getScrollTop(scroller)));
      const maxPages = 14;
      let capturedDocY = startDocY;

      while (capturedDocY < stopDocY - 12 && pages.length < maxPages) {
        setScrollTop(scroller, capturedDocY);
        await nextPaint();
        await sleep(160);
        // Re-hide any sticky mini profile header that LinkedIn mounts only after scrolling down.
        const restoreMid = hideFixedChrome();

        const actualScrollY = getScrollTop(scroller);
        const sliceInScrollerTop = Math.max(0, Math.round(capturedDocY - actualScrollY));
        const sliceViewportTop = scrollerTopOffset + sliceInScrollerTop;
        const remaining = stopDocY - capturedDocY;
        const available = Math.max(0, Math.min(viewH - sliceViewportTop, scrollerViewH - sliceInScrollerTop));
        const sliceHeight = Math.min(remaining, available);
        if (sliceHeight < 24) {
          restoreMid();
          break;
        }

        const rawDataUrl = await captureVisibleTabThrottled();
        restoreMid();
        const img = await loadImage(rawDataUrl);
        const scaleX = (img.naturalWidth || viewW) / viewW;
        const scaleY = (img.naturalHeight || viewH) / viewH;

        const sx = Math.max(0, Math.round(leftCss * scaleX));
        const sy = Math.max(0, Math.round(sliceViewportTop * scaleY));
        const sw = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(widthCss * scaleX)));
        const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(sliceHeight * scaleY)));

        const outScale = Math.min(1, 1200 / sw);
        const outW = Math.max(1, Math.round(sw * outScale));
        const outH = Math.max(1, Math.round(sh * outScale));

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable.');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

        pages.push(canvas.toDataURL('image/jpeg', 0.86));
        capturedDocY += sliceHeight;
      }
      return pages;
    } finally {
      restoreChrome();
      setScrollTop(scroller, origScrollTop);
    }
  }

  async function runCapture(): Promise<void> {
    if (capturing || !button || !statusEl || !host) return;
    const profileUrl = canonicalProfileUrl(location.href);
    if (!profileUrl) return;

    const main = findProfileColumn();
    if (!main) {
      statusEl.textContent = 'Could not find the LinkedIn profile main column.';
      return;
    }
    const menuBtn = findMoreOrResourcesButton(main);
    if (!menuBtn) {
      statusEl.textContent = 'Could not find the "Resources" or "More" button on this profile.';
      return;
    }

    capturing = true;
    button.disabled = true;
    button.textContent = 'Capturing full profile…';
    statusEl.textContent = '1/2 Triggering LinkedIn "Save to PDF"…';

    try {
      // Step 1 FIRST (while Chrome's user-activation window is fresh so
      // LinkedIn's openInNewTab PDF download is never popup-blocked).
      const armed = await sendRuntimeMessage<{ ok?: boolean; error?: string }>({
        type: 'ARM_PROFILE_PDF_DOWNLOAD',
      });
      if (!armed?.ok) {
        throw new Error(armed?.error || 'Could not arm profile PDF download listener.');
      }

      setScrollTop(findScrollContainer(main), 0);
      menuBtn.click();

      let pdfItem: HTMLElement | null = null;
      const deadline = Date.now() + 4500;
      while (!pdfItem && Date.now() < deadline) {
        await sleep(100);
        pdfItem = findSaveToPdfItem();
      }
      if (!pdfItem) {
        await sendRuntimeMessage({ type: 'CANCEL_PROFILE_PDF_SAMPLE' }).catch(() => undefined);
        throw new Error('Could not find visible "Save to PDF" item after opening Resources/More menu.');
      }
      pdfItem.click();
      await sleep(300);

      // Step 2: Capture the full-page profile screenshot (strictly excluding right rail).
      statusEl.textContent = '2/2 Scrolling & capturing full-page profile…';
      host.style.visibility = 'hidden';
      await sleep(80);
      const pageDataUrls = await captureFullProfilePages(main);
      host.style.visibility = '';
      if (pageDataUrls.length === 0) {
        await sendRuntimeMessage({ type: 'CANCEL_PROFILE_PDF_SAMPLE' }).catch(() => undefined);
        throw new Error('No profile screenshot pages were captured.');
      }

      statusEl.textContent = `Merging ${pageDataUrls.length} visual pages + LinkedIn PDF…`;
      const done = await sendRuntimeMessage<{ ok?: boolean; filename?: string; visualPages?: number; error?: string }>({
        type: 'MERGE_PROFILE_PDF_SAMPLE',
        profileUrl,
        pageDataUrls,
      });
      if (!done?.ok) {
        throw new Error(done?.error || 'Failed to merge profile PDF.');
      }
      statusEl.textContent = `Saved ${done.filename || 'profile-snapshot-sample.pdf'} (${done.visualPages ?? pageDataUrls.length} visual pages + LinkedIn PDF).`;
    } catch (error) {
      host.style.visibility = '';
      statusEl.textContent = `Capture failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      capturing = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'Save Profile PDF (Sample)';
      }
    }
  }

  function ensureUi(): void {
    const canonical = canonicalProfileUrl(location.href);
    if (!canonical) {
      if (host && host.isConnected) host.remove();
      return;
    }
    if (host && host.isConnected) return;

    host = document.createElement('div');
    host.dataset.postvaultProfileUi = 'true';
    host.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483646;';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host { font: 600 13px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      .wrap { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
      button {
        appearance: none;
        border: 1px solid #0a66c2;
        border-radius: 999px;
        background: #0a66c2;
        color: #fff;
        cursor: pointer;
        font: inherit;
        padding: 9px 16px;
        box-shadow: 0 10px 24px -10px rgba(8, 10, 16, 0.45);
      }
      button:hover:not(:disabled) { background: #004182; }
      button:disabled { opacity: 0.72; cursor: default; }
      .status {
        max-width: 300px;
        padding: 6px 10px;
        border-radius: 8px;
        background: #17212b;
        color: #fff;
        font-weight: 500;
        font-size: 12px;
      }
      .status:empty { display: none; }
    `;

    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Save Profile PDF (Sample)';
    button.setAttribute('aria-label', 'Save this LinkedIn profile as a sample PDF');
    statusEl = document.createElement('div');
    statusEl.className = 'status';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');

    button.addEventListener('click', () => {
      void runCapture();
    });

    wrap.append(statusEl, button);
    shadow.append(style, wrap);
    document.documentElement.append(host);
  }

  ensureUi();
  const observer = new MutationObserver(() => ensureUi());
  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
  window.addEventListener('popstate', ensureUi);
})();
