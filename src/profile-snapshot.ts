/**
 * LinkedIn Profile Snapshot capture content script (`https://www.linkedin.com/in/*`).
 *
 * Captures a complete multi-page A4 PDF snapshot (full-page visual column
 * slices + LinkedIn's built-in "Save to PDF" extract) and structured section
 * entries (Experience, Education, Licenses & Certifications), storing each
 * save as a new local snapshot in IndexedDB via the background worker.
 */

import { canonicalizeProfileUrl, extractProfileIdentity, parseProfileSections } from './lib/profile-parser';
import type { ProfileSnapshot } from './lib/types';

const FLAG = '__postvaultProfileSnapshotLoaded__';
const PRE_SCROLL_MAX_STEPS = 18;
const PRE_SCROLL_TIMEOUT_MS = 14_000;

(() => {
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return;
  w[FLAG] = true;

  let host: HTMLDivElement | null = null;
  let button: HTMLButtonElement | null = null;
  let statusEl: HTMLDivElement | null = null;
  let noticeHost: HTMLDivElement | null = null;
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;
  let currentProfileUrl: string | null = null;
  let captureRunId = 0;
  let capturing = false;
  let lastCaptureAt = 0;

  function assertCaptureActive(runId: number): void {
    if (runId !== captureRunId) {
      throw new Error('Navigated away from the LinkedIn profile during capture.');
    }
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

  function sendRuntimeMessage<T>(payload: Record<string, unknown>): Promise<T> {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(payload, (response: T | undefined) => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message));
        else resolve(response as T);
      });
    });
  }

  function showNotice(text: string, variant: 'success' | 'error' = 'success'): void {
    if (noticeTimer) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    if (noticeHost) {
      noticeHost.remove();
      noticeHost = null;
    }
    const el = document.createElement('div');
    el.setAttribute('data-postvault-notice', '1');
    el.setAttribute('data-postvault-profile-notice', variant);
    el.style.cssText = 'position:fixed;top:18px;right:18px;z-index:2147483647;pointer-events:none;';
    const shadow = el.attachShadow({ mode: 'open' });
    const bg = variant === 'error' ? '#7f1d1d' : '#0f172a';
    const border = variant === 'error' ? 'rgba(254,202,202,0.35)' : 'rgba(148,163,184,0.3)';
    shadow.innerHTML = `
      <style>
        .pv-notice {
          font: 600 13px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          color: #f8fafc;
          background: ${bg};
          border: 1px solid ${border};
          border-radius: 10px;
          padding: 10px 14px;
          box-shadow: 0 10px 28px rgba(15, 23, 42, 0.28);
          max-width: 360px;
          opacity: 1;
          transition: opacity 0.25s ease;
        }
        .pv-notice.fade { opacity: 0; }
      </style>
      <div class="pv-notice" role="status" aria-live="polite"></div>
    `;
    const box = shadow.querySelector<HTMLDivElement>('.pv-notice')!;
    box.textContent = text;
    document.documentElement.appendChild(el);
    noticeHost = el;

    const holdMs = variant === 'error' ? 4000 : 2800;
    noticeTimer = setTimeout(() => {
      box.classList.add('fade');
      noticeTimer = setTimeout(() => {
        el.remove();
        if (noticeHost === el) noticeHost = null;
        noticeTimer = null;
      }, 260);
    }, holdMs);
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
      if (el.tagName === 'SECTION') return;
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

    const anchor =
      main.querySelector<HTMLElement>('a[href*="contact-info"]') ??
      main.querySelector<HTMLElement>('h1') ??
      main.querySelector<HTMLElement>('section h2');
    if (anchor) {
      let node: HTMLElement | null = anchor.parentElement;
      let bestCard: HTMLElement | null = null;
      while (node && node !== main && node !== document.body) {
        const r = node.getBoundingClientRect();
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
    const groups = [
      '[role="menuitem"], [role="button"], button, a',
      'li, div, span',
    ];
    for (const selector of groups) {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(selector));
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
    }
    return null;
  }

  /**
   * Bounded pre-scroll to hydrate lazy sections (REQ-08).
   * Aborts cleanly if loading stalls beyond the step/timeout bound without settling.
   */
  async function preScrollToHydrate(scroller: HTMLElement | null, runId: number): Promise<void> {
    const viewH = scroller ? scroller.clientHeight : window.innerHeight;
    const deadline = Date.now() + PRE_SCROLL_TIMEOUT_MS;
    let prevHeight = getScrollHeight(scroller);
    let stable = 0;
    let settled = false;

    for (let i = 0; i < PRE_SCROLL_MAX_STEPS; i += 1) {
      assertCaptureActive(runId);
      if (Date.now() > deadline) {
        throw new Error('Profile section loading timed out before completing.');
      }
      const totalH = getScrollHeight(scroller);
      const nextY = Math.min(totalH, getScrollTop(scroller) + Math.round(viewH * 0.85));
      setScrollTop(scroller, nextY);
      await sleep(340);
      assertCaptureActive(runId);
      const curH = getScrollHeight(scroller);
      const atBottom = getScrollTop(scroller) + viewH >= curH - 40;
      if (atBottom && Math.abs(curH - prevHeight) < 20) {
        stable += 1;
        if (stable >= 2) {
          settled = true;
          break;
        }
      } else {
        stable = 0;
        prevHeight = curH;
      }
    }

    if (!settled) {
      throw new Error('Profile section loading stalled before settling.');
    }

    setScrollTop(scroller, 0);
    await nextPaint();
    await sleep(250);
    assertCaptureActive(runId);
  }

  /**
   * Pre-scroll the active page to hydrate lazy LinkedIn sections, then capture
   * the profile column top-to-bottom (excluding the right rail and footer) as
   * clean A4-ready JPEG slices.
   */
  async function captureFullProfilePages(
    column: HTMLElement,
    restoreScrollTop: number,
    runId: number,
  ): Promise<{
    pages: string[];
    identity: { name: string; headline?: string };
    sections: ReturnType<typeof parseProfileSections>;
  }> {
    const scroller = findScrollContainer(column);
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;

    let restoreChrome: (() => void) | null = null;
    try {
      await preScrollToHydrate(scroller, runId);

      // Parse structured identity & sections after lazy sections are hydrated.
      const identity = extractProfileIdentity(document);
      const sections = parseProfileSections(document);

      restoreChrome = hideFixedChrome();
      const pages: string[] = [];

      const colRect = column.getBoundingClientRect();
      const leftCss = Math.max(0, Math.round(colRect.left));
      const rightCss = Math.min(viewW, Math.round(colRect.right));
      const widthCss = Math.max(40, rightCss - leftCss);

      const totalScrollH = getScrollHeight(scroller);
      const scrollerTopOffset = scroller ? Math.max(0, Math.round(scroller.getBoundingClientRect().top)) : 0;
      const scrollerViewH = scroller ? scroller.clientHeight : viewH;

      const mainEl = document.querySelector<HTMLElement>('main, [role="main"]');
      const sectionEls = Array.from((mainEl ?? document).querySelectorAll<HTMLElement>('section')).filter((sec) => {
        const r = sec.getBoundingClientRect();
        return r.width >= 350 && Math.abs(r.left - leftCss) <= 40;
      });
      let stopDocY = totalScrollH;
      if (sectionEls.length > 0) {
        const lastSec = sectionEls[sectionEls.length - 1];
        const lastBottom = Math.round(lastSec.getBoundingClientRect().bottom - scrollerTopOffset + getScrollTop(scroller));
        if (lastBottom > 400) stopDocY = Math.min(stopDocY, lastBottom + 16);
      }

      const startDocY = Math.max(0, Math.round(colRect.top - scrollerTopOffset + getScrollTop(scroller)));
      const maxPages = 14;
      let capturedDocY = startDocY;

      while (capturedDocY < stopDocY - 12 && pages.length < maxPages) {
        assertCaptureActive(runId);
        setScrollTop(scroller, capturedDocY);
        await nextPaint();
        await sleep(160);
        assertCaptureActive(runId);
        const restoreMid = hideFixedChrome();
        let rawDataUrl: string;
        let sliceViewportTop: number;
        let sliceHeight: number;
        try {
          const actualScrollY = getScrollTop(scroller);
          const sliceInScrollerTop = Math.max(0, Math.round(capturedDocY - actualScrollY));
          sliceViewportTop = scrollerTopOffset + sliceInScrollerTop;
          const remaining = stopDocY - capturedDocY;
          const available = Math.max(0, Math.min(viewH - sliceViewportTop, scrollerViewH - sliceInScrollerTop));
          sliceHeight = Math.min(remaining, available);
          if (sliceHeight < 24) break;

          rawDataUrl = await captureVisibleTabThrottled();
        } finally {
          restoreMid();
        }
        assertCaptureActive(runId);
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

      if (capturedDocY < stopDocY - 24) {
        throw new Error('Profile visual capture did not reach the end of the profile.');
      }

      return { pages, identity, sections };
    } finally {
      if (restoreChrome) restoreChrome();
      if (runId === captureRunId) setScrollTop(scroller, restoreScrollTop);
    }
  }

  async function runCapture(): Promise<void> {
    if (capturing || !button || !statusEl || !host) return;
    const profileUrl = canonicalizeProfileUrl(location.href);
    if (!profileUrl) return;

    const main = findProfileColumn();
    if (!main) {
      const msg = 'Could not find the LinkedIn profile main column.';
      statusEl.textContent = msg;
      showNotice(msg, 'error');
      return;
    }
    const menuBtn = findMoreOrResourcesButton(main);
    if (!menuBtn) {
      const msg = 'Could not find the "Resources" or "More" button on this profile.';
      statusEl.textContent = msg;
      showNotice(msg, 'error');
      return;
    }

    const runId = ++captureRunId;
    capturing = true;
    button.disabled = true;
    button.textContent = 'Capturing profile…';
    statusEl.textContent = '1/2 Triggering LinkedIn "Save to PDF"…';

    const scroller = findScrollContainer(main);
    const preClickScrollTop = getScrollTop(scroller);
    let didArm = false;

    try {
      // Step 1 FIRST (inside user-activation window so LinkedIn's download is never popup-blocked).
      const armed = await sendRuntimeMessage<{ ok?: boolean; error?: string }>({
        type: 'ARM_PROFILE_PDF_DOWNLOAD',
        profileUrl,
      });
      if (!armed?.ok) {
        throw new Error(armed?.error || 'Could not arm profile PDF download listener.');
      }
      didArm = true;
      assertCaptureActive(runId);

      setScrollTop(scroller, 0);
      menuBtn.click();

      let pdfItem: HTMLElement | null = null;
      const deadline = Date.now() + 4500;
      while (!pdfItem && Date.now() < deadline) {
        await sleep(100);
        assertCaptureActive(runId);
        pdfItem = findSaveToPdfItem();
      }
      if (!pdfItem) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        throw new Error('Could not find visible "Save to PDF" item after opening Resources/More menu.');
      }
      pdfItem.click();
      await sleep(300);
      assertCaptureActive(runId);

      // Step 2: Capture the full-page profile screenshot (strictly excluding right rail).
      if (statusEl) statusEl.textContent = '2/2 Scrolling & capturing full-page profile…';
      if (host) host.style.visibility = 'hidden';
      await sleep(80);
      const { pages: pageDataUrls, identity, sections } = await captureFullProfilePages(main, preClickScrollTop, runId);
      if (host) host.style.visibility = '';
      if (pageDataUrls.length === 0) {
        throw new Error('No profile screenshot pages were captured.');
      }

      if (statusEl) statusEl.textContent = `Saving snapshot (${pageDataUrls.length} visual pages + LinkedIn PDF)…`;
      const done = await sendRuntimeMessage<{ ok?: boolean; unchanged?: boolean; snapshot?: ProfileSnapshot; error?: string }>({
        type: 'SAVE_PROFILE_SNAPSHOT',
        profileUrl,
        name: identity.name,
        headline: identity.headline,
        sections,
        pageDataUrls,
      });
      if (!done?.ok || !done.snapshot) {
        throw new Error(done?.error || 'Failed to save profile snapshot.');
      }
      didArm = false;
      const savedName = done.snapshot.name || identity.name;
      if (done.unchanged) {
        if (statusEl) statusEl.textContent = 'No changes in Experience, Education, or Certifications — kept existing PDF.';
        if (host) showNotice(`No changes for "${savedName}" — kept existing PDF`, 'success');
      } else {
        if (statusEl) statusEl.textContent = `Saved snapshot (${done.snapshot.pageCount} pages).`;
        if (host) showNotice(`Saved profile snapshot for "${savedName}"`, 'success');
      }
    } catch (error) {
      if (host) host.style.visibility = '';
      if (didArm) {
        await sendRuntimeMessage({ type: 'CANCEL_PROFILE_PDF_CAPTURE' }).catch(() => undefined);
      }
      const msg = error instanceof Error ? error.message : String(error);
      if (statusEl) statusEl.textContent = `Capture failed: ${msg}`;
      if (host) showNotice(`Profile snapshot failed: ${msg}`, 'error');
    } finally {
      if (runId === captureRunId) setScrollTop(scroller, preClickScrollTop);
      capturing = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'Save Profile Snapshot';
      }
    }
  }

  function mountUi(): void {
    if (host) return;
    host = document.createElement('div');
    host.setAttribute('data-postvault-profile-ui', '1');
    host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483646;';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .pv-box {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 6px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        button {
          appearance: none;
          border: 1px solid rgba(255,255,255,0.18);
          background: #0a66c2;
          color: #ffffff;
          font-size: 13px;
          font-weight: 600;
          padding: 9px 14px;
          border-radius: 999px;
          cursor: pointer;
          box-shadow: 0 6px 20px rgba(15, 23, 42, 0.25);
          transition: background 0.15s ease, opacity 0.15s ease;
        }
        button:hover:not(:disabled) { background: #004182; }
        button:disabled { opacity: 0.72; cursor: wait; }
        .pv-status {
          max-width: 300px;
          font-size: 12px;
          line-height: 1.35;
          color: #0f172a;
          background: rgba(255,255,255,0.96);
          border: 1px solid rgba(15,23,42,0.12);
          border-radius: 8px;
          padding: 6px 10px;
          box-shadow: 0 4px 12px rgba(15,23,42,0.12);
        }
        .pv-status:empty { display: none; }
      </style>
      <div class="pv-box">
        <div class="pv-status" role="status" aria-live="polite"></div>
        <button type="button" data-postvault-profile-save="1">Save Profile Snapshot</button>
      </div>
    `;
    button = shadow.querySelector('button');
    statusEl = shadow.querySelector('.pv-status');
    button?.addEventListener('click', () => {
      void runCapture();
    });
    document.documentElement.appendChild(host);
  }

  function unmountUi(): void {
    if (noticeTimer) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    if (noticeHost) {
      noticeHost.remove();
      noticeHost = null;
    }
    if (!host) return;
    host.remove();
    host = null;
    button = null;
    statusEl = null;
  }

  function syncRoute(): void {
    const nextUrl = canonicalizeProfileUrl(location.href);
    if (nextUrl !== currentProfileUrl) {
      if (capturing) {
        captureRunId += 1;
        void sendRuntimeMessage({ type: 'CANCEL_PROFILE_PDF_CAPTURE' }).catch(() => undefined);
      }
      currentProfileUrl = nextUrl;
      if (statusEl) statusEl.textContent = '';
    }
    if (nextUrl) mountUi();
    else unmountUi();
  }

  window.addEventListener('pagehide', () => {
    if (capturing) {
      captureRunId += 1;
      void sendRuntimeMessage({ type: 'CANCEL_PROFILE_PDF_CAPTURE' }).catch(() => undefined);
    }
  });

  syncRoute();
  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      syncRoute();
    }
  }, 800);
})();
