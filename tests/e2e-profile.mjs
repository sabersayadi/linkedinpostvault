/**
 * End-to-end verification for Story 2: Save a LinkedIn profile as a timestamped PDF snapshot.
 *
 * Loads the built Chrome extension from `dist/` in a real Chromium instance,
 * serves mock `/in/<slug>/` and `/company/<slug>/` fixtures over localhost,
 * and verifies REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-09, REQ-10,
 * REQ-11, REQ-12, REQ-18, REQ-19.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { PDFDocument } from 'pdf-lib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

async function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cacheRoot = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  try {
    const entries = await fs.readdir(cacheRoot);
    for (const entry of entries.sort().reverse()) {
      if (!entry.startsWith('chromium-')) continue;
      for (const rel of [
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      ]) {
        const full = path.join(cacheRoot, entry, rel);
        try {
          await fs.access(full);
          return full;
        } catch {
          // try next
        }
      }
    }
  } catch {
    // ignore
  }
  return undefined;
}

async function createSampleLinkedInPdf() {
  const doc = await PDFDocument.create();
  const p1 = doc.addPage([595.28, 841.89]);
  p1.drawText('Sami Sayadi - LinkedIn Profile Extract', { x: 40, y: 780, size: 16 });
  p1.drawText('Experience: Acme Corp - Principal Engineer', { x: 40, y: 740, size: 12 });
  const p2 = doc.addPage([595.28, 841.89]);
  p2.drawText('Education: Sorbonne University - MSc Computer Science', { x: 40, y: 780, size: 12 });
  return Buffer.from(await doc.save());
}

function profileHtml({ includeMore = true, includeResources = false, pdfUrl = '/mock-profile.pdf', stalledScroll = false } = {}) {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Sami Sayadi | LinkedIn</title>
  <style>
    body { margin: 0; font-family: -apple-system, sans-serif; background: #f3f2ef; }
    header#global-nav { position: fixed; top: 0; left: 0; right: 0; height: 52px; background: #fff; border-bottom: 1px solid #ddd; z-index: 50; display: flex; align-items: center; padding: 0 20px; }
    .layout { display: flex; max-width: 1120px; margin: 72px auto 80px; gap: 24px; padding: 0 16px; }
    main { flex: 1; }
    .profile-col { width: 720px; background: #fff; border-radius: 8px; padding: 24px; box-sizing: border-box; }
    aside.right-rail { width: 300px; background: #fff; border-radius: 8px; padding: 16px; height: 600px; }
    section { margin-bottom: 28px; padding-bottom: 20px; border-bottom: 1px solid #eee; }
    #more-menu { display: none; margin-top: 8px; padding: 8px; border: 1px solid #ccc; background: #fff; }
    #more-menu.open { display: block; }
    #msg-overlay { position: fixed; right: 12px; bottom: 0; width: 260px; height: 42px; background: #fff; border: 1px solid #ccc; }
  </style>
</head>
<body>
  <header id="global-nav">LinkedIn Global Nav</header>
  <div class="layout">
    <main>
      <div class="profile-col">
        <section>
          <h1>Sami Sayadi</h1>
          <div class="text-body-medium break-words">Staff Engineer building local-first tools</div>
          <a href="/in/sabers/overlay/contact-info/">Contact info</a>
          ${
            includeMore
              ? `<div style="margin-top:12px;">
                   <button id="more-btn" type="button">More</button>
                   <div id="more-menu" role="menu">
                     <a id="save-pdf-link" role="menuitem" href="${pdfUrl}" target="_blank" download="Profile.pdf">Save to PDF</a>
                   </div>
                 </div>`
              : ''
          }
          ${
            includeResources
              ? `<div style="margin-top:12px;">
                   <button id="resources-btn" type="button">Resources</button>
                 </div>`
              : ''
          }
        </section>

        <section style="min-height: 520px;">
          <div id="experience"></div>
          <h2><span aria-hidden="true">Experience</span></h2>
          <ul>
            <li>
              <span aria-hidden="true">Principal Engineer</span>
              <span aria-hidden="true">Acme Corp · Full-time</span>
              <span aria-hidden="true">Jan 2023 - Present · 3 yrs</span>
              <span aria-hidden="true">Paris, France · Hybrid</span>
              <span aria-hidden="true">Led browser extension architecture.</span>
            </li>
            <li>
              <span aria-hidden="true">Globex Inc</span>
              <span aria-hidden="true">4 yrs</span>
              <span aria-hidden="true">Lyon, France</span>
              <ul>
                <li>
                  <span aria-hidden="true">Senior Engineer</span>
                  <span aria-hidden="true">Mar 2020 - Dec 2022</span>
                </li>
                <li>
                  <span aria-hidden="true">Software Engineer</span>
                  <span aria-hidden="true">Nov 2018 - Feb 2020</span>
                </li>
              </ul>
            </li>
          </ul>
        </section>

        <section style="min-height: 480px;">
          <div id="education"></div>
          <h2><span aria-hidden="true">Education</span></h2>
          <ul>
            <li>
              <span aria-hidden="true">Sorbonne University</span>
              <span aria-hidden="true">Master of Science, Computer Science</span>
              <span aria-hidden="true">2014 - 2016</span>
            </li>
          </ul>
        </section>
      </div>
    </main>
    <aside class="right-rail">People also viewed (Right Rail)</aside>
  </div>
  <div id="msg-overlay">Messaging</div>
  <script>
    const btn = document.getElementById('more-btn');
    const menu = document.getElementById('more-menu');
    if (btn && menu) {
      btn.addEventListener('click', () => menu.classList.toggle('open'));
    }
    const pdfLink = document.getElementById('save-pdf-link');
    if (pdfLink) {
      pdfLink.addEventListener('click', (e) => {
        e.preventDefault();
        if (menu) menu.classList.remove('open');
        fetch('/trigger-mock-pdf').catch(() => undefined);
      });
    }
    ${
      stalledScroll
        ? `window.addEventListener('scroll', () => {
             const spacer = document.createElement('div');
             spacer.style.height = '1800px';
             document.querySelector('.profile-col').appendChild(spacer);
           });`
        : ''
    }
  </script>
</body>
</html>`;
}

async function main() {
  const samplePdf = await createSampleLinkedInPdf();
  let failNextPdfFetch = false;
  let onTriggerMockPdf = null;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/trigger-mock-pdf') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      if (onTriggerMockPdf) void onTriggerMockPdf();
      return;
    }
    if (url.pathname === '/mock-profile.pdf') {
      if (failNextPdfFetch) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Simulated LinkedIn PDF failure');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="Profile.pdf"',
      });
      res.end(samplePdf);
      return;
    }
    if (url.pathname.startsWith('/in/no-more')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(profileHtml({ includeMore: false }));
      return;
    }
    if (url.pathname.startsWith('/in/own-profile')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(profileHtml({ includeMore: false, includeResources: true, pdfUrl: `${baseUrl}/mock-profile.pdf` }));
      return;
    }
    if (url.pathname.startsWith('/in/stalled-scroll')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(profileHtml({ includeMore: true, pdfUrl: `${baseUrl}/mock-profile.pdf`, stalledScroll: true }));
      return;
    }
    if (url.pathname.startsWith('/in/')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(profileHtml({ includeMore: true, pdfUrl: `${baseUrl}/mock-profile.pdf` }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Acme | LinkedIn</title></head><body><main><h1>Acme Corp</h1></main></body></html>');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'postvault-profile-e2e-'));

  let context;
  try {
    const executablePath = await findChrome();
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      executablePath,
      args: [
        `--disable-extensions-except=${dist}`,
        `--load-extension=${dist}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--allow-running-insecure-content',
      ],
    });

    // Wait for service worker to register.
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    const extensionId = new URL(sw.url()).host;

    // Route https://www.linkedin.com/* to our local fixture server so the real
    // manifest content script (`https://www.linkedin.com/in/*`) injects naturally.
    await context.route('https://www.linkedin.com/**', async (route) => {
      const reqUrl = new URL(route.request().url());
      const target = `${baseUrl}${reqUrl.pathname}${reqUrl.search}`;
      const resp = await fetch(target);
      const body = Buffer.from(await resp.arrayBuffer());
      const headers = Object.fromEntries(resp.headers.entries());
      await route.fulfill({ status: resp.status, headers, body });
    });

    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 820 });

    // Bridge the mock page's Save-to-PDF click into chrome.downloads.download so the real
    // background chrome.downloads.onCreated listener + fetch + pdf-lib merge + IndexedDB path runs.
    onTriggerMockPdf = async () => {
      await sw
        .evaluate((url) => chrome.downloads.download({ url, filename: 'Profile.pdf' }), `${baseUrl}/mock-profile.pdf`)
        .catch(() => undefined);
    };

    // 0. Content-script bundle size guard (must not bundle pdf-lib).
    const csStat = await fs.stat(path.join(dist, 'profile-snapshot.js'));
    assert.ok(csStat.size < 50_000, `profile-snapshot.js unexpectedly large (${csStat.size} bytes)`);
    console.log(`  ✓ Bundle guard: dist/profile-snapshot.js is ${Math.round(csStat.size / 1024)} KB (< 50 KB)`);

    // 1. REQ-02 SPA navigation: /feed/ -> /in/judynam/ -> /company/acme/ via pushState (no full reload).
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);
    assert.equal(await page.locator('[data-postvault-profile-ui]').count(), 0, 'Feed must not mount profile UI');
    await page.evaluate(() => history.pushState({}, '', '/in/judynam/'));
    await page.waitForSelector('[data-postvault-profile-ui]', { timeout: 5_000 });
    await page.evaluate(() => history.pushState({}, '', '/company/acme/'));
    await page.waitForFunction(() => !document.querySelector('[data-postvault-profile-ui]'), { timeout: 5_000 });
    console.log('  ✓ REQ-02 SPA: /feed/ -> /in/judynam/ -> /company/acme/ mounts & unmounts via pushState');

    // 1b. REQ-02 negative check: /company/ should NOT show profile save button.
    await page.goto('https://www.linkedin.com/company/acme/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);
    const companyBtnCount = await page.locator('[data-postvault-profile-ui]').count();
    assert.equal(companyBtnCount, 0, 'Company page must not mount profile snapshot UI');
    console.log('  ✓ REQ-02 negative: /company/ page has no profile save button');

    // 1c. REQ-24: own profile (Resources) keeps the existing floating button and no inline buttons.
    await page.goto('https://www.linkedin.com/in/own-profile/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-postvault-profile-ui="floating"]', { timeout: 10_000 });
    assert.equal(await page.locator('[data-postvault-profile-ui="name"]').count(), 0, 'Own profile must not show inline name button');
    assert.equal(await page.locator('[data-postvault-profile-ui="more"]').count(), 0, 'Own profile must not show inline More button');
    console.log('  ✓ REQ-24 own profile uses the floating Save Profile Snapshot button');

    // 2. REQ-02 positive check: /in/sabers/?trk=foo (other person) mounts both inline save buttons.
    await page.goto('https://www.linkedin.com/in/sabers/?trk=foo', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-postvault-profile-ui="name"]', { timeout: 10_000 });
    await page.waitForSelector('[data-postvault-profile-ui="more"]', { timeout: 10_000 });
    assert.equal(await page.locator('button[data-postvault-profile-save]').count(), 2, 'Other profile must show exactly two inline save buttons');
    assert.equal(await page.locator('[data-postvault-profile-ui="floating"]').count(), 0, 'Other profile must not also show the floating button');
    const placement = await page.evaluate(() => {
      const nameHost = document.querySelector('[data-postvault-profile-ui="name"]');
      const moreHost = document.querySelector('[data-postvault-profile-ui="more"]');
      const h1 = document.querySelector('h1');
      const moreBtn = document.getElementById('more-btn');
      return {
        nameInsideH1: nameHost?.parentElement === h1,
        nameAfterText: nameHost?.previousSibling?.textContent?.trim() === 'Sami Sayadi',
        moreAfterButton: moreHost?.previousElementSibling === moreBtn,
      };
    });
    assert.deepEqual(
      placement,
      { nameInsideH1: true, nameAfterText: true, moreAfterButton: true },
      `Unexpected inline button placement: ${JSON.stringify(placement)}`,
    );

    // Re-render resilience: if LinkedIn replaces/removes the injected hosts, they reattach.
    await page.evaluate(() => {
      document.querySelector('[data-postvault-profile-ui="name"]')?.remove();
      document.querySelector('[data-postvault-profile-ui="more"]')?.remove();
    });
    await page.waitForFunction(
      () => {
        const nameHost = document.querySelector('[data-postvault-profile-ui="name"]');
        const moreHost = document.querySelector('[data-postvault-profile-ui="more"]');
        return Boolean(
          nameHost?.parentElement === document.querySelector('h1') &&
            moreHost?.previousElementSibling === document.getElementById('more-btn'),
        );
      },
      { timeout: 5_000 },
    );
    console.log('  ✓ REQ-24 other profile save buttons mounted right of name and right of More (reattach after re-render)');

    const nameSaveBtn = page.locator('[data-postvault-profile-ui="name"] >> button[data-postvault-profile-save]');
    const moreSaveBtn = page.locator('[data-postvault-profile-ui="more"] >> button[data-postvault-profile-save]');
    const floatingSaveBtn = page.locator('[data-postvault-profile-ui="floating"] >> button[data-postvault-profile-save]');

    // Scroll down first to test REQ-12 scroll restore.
    await page.evaluate(() => window.scrollTo(0, 220));
    await page.waitForTimeout(150);

    // 3. Click Save Profile Snapshot next to the name (first save) + verify REQ-10 overlapping click ignored.
    // Use a programmatic click so the test's off-top scroll position is not changed by Playwright.
    await nameSaveBtn.evaluate((el) => el.click());
    // Immediately attempt a second click while capturing (should be ignored).
    await nameSaveBtn.evaluate((el) => el.click()).catch(() => undefined);

    // Wait for confirmation notice (REQ-19).
    const notice = page.locator('[data-postvault-profile-notice="success"] >> .pv-notice');
    try {
      await notice.waitFor({ timeout: 25_000 });
    } catch (err) {
      const diag = await page.evaluate(() => {
        const status = Array.from(document.querySelectorAll('[data-postvault-profile-ui]'))
          .map((ui) => ui.shadowRoot?.querySelector('.pv-status')?.textContent || '')
          .find(Boolean) || '(no status)';
        const noticeEl = document.querySelector('[data-postvault-profile-notice]');
        return {
          status,
          noticeVariant: noticeEl?.getAttribute('data-postvault-profile-notice') || '(none)',
          noticeText: noticeEl?.shadowRoot?.textContent?.trim() || '(none)',
        };
      });
      throw new Error(`Notice wait failed (${JSON.stringify(diag)}): ${err.message}`);
    }
    const noticeText = (await notice.textContent())?.trim() || '';
    assert.match(noticeText, /Saved profile snapshot for "Sami Sayadi"/, `Unexpected notice: ${noticeText}`);
    console.log('  ✓ REQ-19: Confirmation notice shown naming saved profile');

    // Verify REQ-12: scroll position and fixed chrome restored.
    const afterScrollY = await page.evaluate(() => Math.round(window.scrollY));
    assert.ok(Math.abs(afterScrollY - 220) <= 5, `Expected scrollY ~220, got ${afterScrollY}`);
    const navVis = await page.evaluate(() => getComputedStyle(document.getElementById('global-nav')).visibility);
    assert.equal(navVis, 'visible', 'Global nav visibility must be restored');
    console.log('  ✓ REQ-12: Scroll position and page chrome restored');

    // 4. Option A: Second save with NO changes in Experience/Education/Certifications keeps the
    //    existing PDF and updates lastCheckedAt instead of duplicating storage.
    await notice.waitFor({ state: 'detached', timeout: 8_000 });
    await moreSaveBtn.click();
    await notice.waitFor({ timeout: 25_000 });
    const unchangedNoticeText = (await notice.textContent())?.trim() || '';
    assert.match(unchangedNoticeText, /No changes for "Sami Sayadi" — kept existing PDF/, `Unexpected notice: ${unchangedNoticeText}`);
    console.log('  ✓ Option A: Unchanged re-save from More-button link kept existing PDF and showed unchanged notice');

    // 4b. Mutate Experience (add a new role) and save again -> must create snapshot #2 (REQ-03).
    await page.evaluate(() => {
      const expList = document.querySelector('#experience')?.closest('section')?.querySelector('ul');
      if (expList) {
        const li = document.createElement('li');
        li.innerHTML =
          '<span aria-hidden="true">VP Engineering</span><span aria-hidden="true">NewCo · Full-time</span><span aria-hidden="true">Jan 2026 - Present</span>';
        expList.prepend(li);
      }
    });
    await notice.waitFor({ state: 'detached', timeout: 8_000 });
    await nameSaveBtn.click();
    await notice.waitFor({ timeout: 25_000 });
    const changedNoticeText = (await notice.textContent())?.trim() || '';
    assert.match(changedNoticeText, /Saved profile snapshot for "Sami Sayadi"/, `Unexpected notice: ${changedNoticeText}`);
    console.log('  ✓ REQ-03: Save after Experience change created snapshot #2');

    // 5. Inspect stored snapshots & PDF blobs via extension dashboard page (REQ-03, REQ-04, REQ-05, REQ-06, REQ-09).
    const extPage = await context.newPage();
    await extPage.goto(`chrome-extension://${extensionId}/dashboard.html`, { waitUntil: 'domcontentloaded' });
    const stored = await extPage.evaluate(async () => {
      const res = await chrome.runtime.sendMessage({
        type: 'GET_PROFILE_SNAPSHOTS',
        profileUrl: 'https://www.linkedin.com/in/sabers/',
      });
      const pdfRes = res.snapshots?.[0]
        ? await chrome.runtime.sendMessage({ type: 'GET_PROFILE_SNAPSHOT_PDF', id: res.snapshots[0].id })
        : null;
      return { res, pdfRes };
    });

    assert.equal(stored.res.ok, true);
    assert.equal(stored.res.snapshots.length, 2, 'Two snapshots must exist (unchanged re-save deduplicated, changed save created #2)');
    const [latest, first] = stored.res.snapshots;
    assert.notEqual(latest.id, first.id);
    assert.ok(typeof first.lastCheckedAt === 'number', 'Unchanged re-save must record lastCheckedAt on first snapshot');
    assert.equal(latest.profileUrl, 'https://www.linkedin.com/in/sabers/');
    assert.equal(latest.name, 'Sami Sayadi');
    assert.equal(latest.headline, 'Staff Engineer building local-first tools');
    assert.equal(latest.sections.experience.length, 4, 'Latest snapshot should include the newly added role');
    assert.equal(latest.sections.education.length, 1);
    assert.deepEqual(latest.sections.certifications, [], 'Absent certifications omitted cleanly');
    assert.ok(latest.pageCount >= 3, `Expected multi-page combined PDF, got ${latest.pageCount} pages`);
    assert.equal(stored.pdfRes?.ok, true);
    const pdfBytes = Buffer.from(stored.pdfRes.base64, 'base64');
    assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-', 'Stored blob must be a valid PDF');
    console.log(`  ✓ REQ-03/04/05/06/09: 2 snapshots stored atomically (${latest.pageCount} pages, ${pdfBytes.length} bytes)`);

    // 6. REQ-11: Failure case (missing Resources/More button) shows error and creates no snapshot.
    await page.goto('https://www.linkedin.com/in/no-more/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-postvault-profile-ui="floating"]', { timeout: 10_000 });
    await floatingSaveBtn.click();
    const errNotice = page.locator('[data-postvault-profile-notice="error"] >> .pv-notice');
    await errNotice.waitFor({ timeout: 5_000 });
    const countAfterErr = await extPage.evaluate(async () => {
      const r = await chrome.runtime.sendMessage({ type: 'GET_PROFILE_SNAPSHOTS' });
      return r.snapshots.length;
    });
    assert.equal(countAfterErr, 2, 'Failed capture must not create a snapshot');
    console.log('  ✓ REQ-11: Failed capture shows error notice and leaves snapshot count unchanged');

    // 7. Post-arm failure recovery (HTTP 500 on LinkedIn PDF fetch): must abort, show error,
    //    leave snapshot count unchanged, AND release pendingProfilePdf so the next capture succeeds.
    await page.goto('https://www.linkedin.com/in/sabers/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-postvault-profile-ui="name"]', { timeout: 10_000 });
    await page.waitForSelector('[data-postvault-profile-ui="more"]', { timeout: 10_000 });
    failNextPdfFetch = true;
    await nameSaveBtn.click();
    await errNotice.waitFor({ timeout: 25_000 });
    failNextPdfFetch = false;
    const countAfter500 = await extPage.evaluate(async () => {
      const r = await chrome.runtime.sendMessage({ type: 'GET_PROFILE_SNAPSHOTS' });
      return r.snapshots.length;
    });
    assert.equal(countAfter500, 2, 'Post-arm HTTP 500 must not create a snapshot');
    await errNotice.waitFor({ state: 'detached', timeout: 8_000 });
    await moreSaveBtn.click();
    await notice.waitFor({ timeout: 25_000 });
    const countAfterRecovery = await extPage.evaluate(async () => {
      const r = await chrome.runtime.sendMessage({ type: 'GET_PROFILE_SNAPSHOTS' });
      return r.snapshots.length;
    });
    assert.equal(countAfterRecovery, 3, 'Subsequent capture must succeed after post-arm failure cleanup');
    console.log('  ✓ REQ-11 post-arm recovery: HTTP 500 cleaned up session and next capture succeeded');

    // 8. REQ-08 stalled-scroll abort: infinite-growing profile hits step/time bound and aborts cleanly.
    await page.goto('https://www.linkedin.com/in/stalled-scroll/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-postvault-profile-ui="name"]', { timeout: 10_000 });
    await page.waitForSelector('[data-postvault-profile-ui="more"]', { timeout: 10_000 });
    await page.evaluate(() => window.scrollTo(0, 120));
    await page.waitForTimeout(100);
    await nameSaveBtn.evaluate((el) => el.click());
    await errNotice.waitFor({ timeout: 25_000 });
    const stalledScrollY = await page.evaluate(() => Math.round(window.scrollY));
    assert.ok(Math.abs(stalledScrollY - 120) <= 5, `Expected scrollY ~120 after stall abort, got ${stalledScrollY}`);
    const countAfterStall = await extPage.evaluate(async () => {
      const r = await chrome.runtime.sendMessage({ type: 'GET_PROFILE_SNAPSHOTS' });
      return r.snapshots.length;
    });
    assert.equal(countAfterStall, 3, 'Stalled scroll must not create a snapshot');
    console.log('  ✓ REQ-08 stalled scroll: aborted cleanly, restored scroll, and stored 0 snapshots');

    // 9. Invalid profileUrl filter must not leak all snapshots.
    const invalidFilter = await extPage.evaluate(() =>
      chrome.runtime.sendMessage({ type: 'GET_PROFILE_SNAPSHOTS', profileUrl: 'https://www.linkedin.com/company/acme/' }),
    );
    assert.equal(invalidFilter.ok, false, 'Invalid profileUrl filter must fail instead of returning all snapshots');
    console.log('  ✓ Filter guard: invalid profileUrl query rejected');

    // 10. REQ-18: Reload extension page and verify snapshots + PDF remain readable.
    await extPage.reload({ waitUntil: 'domcontentloaded' });
    const afterReload = await extPage.evaluate(async () => {
      const r = await chrome.runtime.sendMessage({ type: 'GET_PROFILE_SNAPSHOTS' });
      return r.snapshots.length;
    });
    assert.equal(afterReload, 3, 'Snapshots must remain intact after reload');
    console.log('  ✓ REQ-18: Snapshots remain intact after reload');

    // 11. Dashboard EmptyState must NOT show "Try it with demo data".
    const demoBtnCount = await extPage.getByRole('button', { name: /try it with demo data/i }).count();
    assert.equal(demoBtnCount, 0, 'EmptyState must not render Try it with demo data');
    console.log('  ✓ EmptyState: "Try it with demo data" button removed');

    // Seed matching and unrelated saved posts for REQ-21/REQ-23 navigation checks.
    await extPage.evaluate(async () => {
      const posts = [
        {
          id: 'post-sami-1',
          kind: 'post',
          source: 'linkedin',
          url: 'https://www.linkedin.com/feed/update/urn:li:activity:5550000000000000001/',
          postUrn: 'urn:li:activity:5550000000000000001',
          links: [],
          author: {
            name: 'Sami Sayadi',
            headline: 'Staff Engineer building local-first tools',
            profileUrl: 'https://www.linkedin.com/in/sabers/',
          },
          text: 'A saved post authored by Sami Sayadi about local-first tools.',
          savedAt: Date.now(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          note: '',
          comment: '',
          manualTags: [],
          autoTags: [],
          aiTags: [],
          dismissedTags: [],
          hasScreenshot: false,
          ocr: { status: 'skipped', text: '' },
          ai: { status: 'idle' },
          reminderAt: null,
          reminderNotifiedAt: null,
        },
        {
          id: 'post-other-1',
          kind: 'post',
          source: 'linkedin',
          url: 'https://www.linkedin.com/feed/update/urn:li:activity:5550000000000000002/',
          postUrn: 'urn:li:activity:5550000000000000002',
          links: [],
          author: {
            name: 'Other Author',
            headline: 'Different person',
            profileUrl: 'https://www.linkedin.com/in/other-author/',
          },
          text: 'A saved post by someone without a profile snapshot.',
          savedAt: Date.now() - 1000,
          createdAt: Date.now() - 1000,
          updatedAt: Date.now() - 1000,
          note: '',
          comment: '',
          manualTags: [],
          autoTags: [],
          aiTags: [],
          dismissedTags: [],
          hasScreenshot: false,
          ocr: { status: 'skipped', text: '' },
          ai: { status: 'idle' },
          reminderAt: null,
          reminderNotifiedAt: null,
        },
      ];
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('postvault', 2);
        request.onerror = () => reject(request.error ?? new Error('IDB open failed'));
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('items', 'readwrite');
          for (const post of posts) tx.objectStore('items').put(post);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error ?? new Error('IDB seed failed'));
        };
      });
    });
    await extPage.reload({ waitUntil: 'domcontentloaded' });
    await extPage.waitForSelector('.card', { timeout: 5_000 });

    // REQ-23: only the post matching a saved profile shows the back-link.
    const samiCard = extPage.locator('.card').filter({ hasText: 'Sami Sayadi' });
    const otherCard = extPage.locator('.card').filter({ hasText: 'Other Author' });
    assert.equal(await samiCard.locator('.card-profile-link').count(), 1, 'Matching post card must link back to saved profile');
    assert.equal(await otherCard.locator('.card-profile-link').count(), 0, 'Unmatched post card must not show saved-profile link');

    // 12. Story 3: Dashboard left-sidebar "Profiles" tab groups snapshots, shows diff, search, and delete.
    const profilesTab = extPage.getByRole('button', { name: /profiles/i });
    await profilesTab.click();
    await extPage.waitForSelector('.pv-profile-card', { timeout: 5_000 });
    const rowCount = await extPage.locator('.pv-snapshot-row').count();
    assert.equal(rowCount, 3, 'Profiles view must show all 3 snapshots for Sami Sayadi');
    const diffText = await extPage.locator('.pv-diff-box').first().textContent();
    assert.match(diffText || '', /VP Engineering at NewCo/i, 'Profiles view must show the changed/removed role diff');

    // REQ-21: profile's saved-post link opens the filtered Saved posts view, and
    // REQ-23: the post card links back to the saved profile with its latest snapshot highlighted.
    assert.match(await extPage.locator('.pv-profile-posts-link').textContent(), /1 saved post/i);
    await extPage.locator('.pv-profile-posts-link').click();
    await extPage.waitForSelector('.card', { timeout: 5_000 });
    assert.equal(await extPage.locator('.card').count(), 1, 'Profile link must filter to the matching saved post');
    assert.match(await extPage.locator('.card').textContent(), /Sami Sayadi/);
    await extPage.locator('.card-profile-link').click();
    await extPage.waitForSelector('.pv-profile-card', { timeout: 5_000 });
    assert.equal(await extPage.locator('.pv-snapshot-row.is-highlighted').count(), 1, 'Card back-link must highlight the profile snapshot');

    // REQ-23: the Detail Drawer also links back and closes when navigating to the profile.
    await extPage.getByRole('button', { name: /saved posts/i }).click();
    await extPage.waitForSelector('.card', { timeout: 5_000 });
    await extPage.locator('.card').filter({ hasText: 'Sami Sayadi' }).locator('.card-excerpt').click();
    await extPage.waitForSelector('.drawer-profile-link', { timeout: 5_000 });
    assert.equal(await extPage.locator('.drawer-profile-link').count(), 1);
    await extPage.locator('.drawer-profile-link').click();
    await extPage.waitForSelector('.pv-profile-card', { timeout: 5_000 });
    assert.equal(await extPage.locator('.drawer').count(), 0, 'Profile back-link from drawer must close the drawer');
    assert.equal(await extPage.locator('.pv-snapshot-row.is-highlighted').count(), 1, 'Drawer back-link must highlight the profile snapshot');

    // REQ-17: Search by headline matches, non-matching hides card.
    const searchInput = extPage.locator('.pv-profiles-search input');
    await searchInput.fill('local-first');
    assert.equal(await extPage.locator('.pv-profile-card').count(), 1);
    await searchInput.fill('zzznomatch');
    assert.equal(await extPage.locator('.pv-profile-card').count(), 0);
    await searchInput.fill('');
    assert.equal(await extPage.locator('.pv-profile-card').count(), 1);

    // REQ-16: Delete one snapshot removes only that snapshot.
    await extPage.locator('.pv-snapshot-row').first().locator('button[title="Delete this snapshot"]').click();
    await extPage.waitForFunction(() => document.querySelectorAll('.pv-snapshot-row').length === 2, { timeout: 5_000 });
    console.log('  ✓ Story 3 (REQ-13/15/16/17/21/23): Dashboard Profiles tab, grouping, diff, search, delete, and bidirectional post/profile links verified');

    // 13. REQ-22: Side panel Recent saves lists saved profile snapshots.
    const spPage = await context.newPage();
    await spPage.goto(`chrome-extension://${extensionId}/sidepanel.html`, { waitUntil: 'domcontentloaded' });
    await spPage.waitForSelector('[data-recent-kind="profile"]', { timeout: 5_000 });
    const spRowText = await spPage.locator('[data-recent-kind="profile"]').first().textContent();
    assert.match(spRowText || '', /Sami Sayadi.*Profile PDF/i, `Expected profile row in side panel, got: ${spRowText}`);
    console.log('  ✓ REQ-22: Side panel Recent saves displays saved profile snapshots');

    console.log('\nAll Story 2 + Story 3 E2E checks passed!');
  } finally {
    if (context) await context.close().catch(() => undefined);
    server.close();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('\nStory 2 E2E failed:', err);
  process.exit(1);
});
