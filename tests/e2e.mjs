#!/usr/bin/env node
/**
 * PostVault end-to-end test (real Chrome, real MV3 extension, real Tesseract OCR).
 *
 * What it covers:
 *   1. The content script attaches inline Save to PostVault buttons on the mock
 *      LinkedIn feed and extracts current live-style post markup.
 *   2. The real side panel opens beside the page as a minimal connection-status
 *      launcher and shows the extension version; inline saves capture post text,
 *      resolved outbound links and a cropped screenshot.
 *   3. Automatic full-screenshot OCR is skipped on save; a manual re-run indexes
 *      the screenshot via Tesseract.js in an offscreen document, updates OCR
 *      auto-tags, and the dashboard refreshes.
 *   4. A reminder alarm is scheduled in the service worker.
 *   5. A second inline-saved post flows into the dashboard, which live-refreshes.
 *   6. The dashboard drawer shows post text, screenshot/OCR, notes, links and
 *      tags; edits persist; search covers post text, notes, screenshot OCR and
 *      tags; tasks, reminders, tags and settings views work.
 *   7. No page errors and no unexpected external network requests.
 *
 * Run `npm run build` first, then `npm run test:e2e` (uses headless Chromium).
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PACKAGE_VERSION = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8')).version;
const SHOTS_DIR = '/tmp/opencode/shots';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
  }
}

/** Escapes a string for embedding in an evaluated JS expression. */
const jsString = (value) => JSON.stringify(value);

async function findChrome() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  try {
    candidates.push(chromium.executablePath());
  } catch {
    // ignore
  }
  const cacheRoots = [
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
  ];
  for (const cacheRoot of cacheRoots) {
    try {
      const entries = await readdir(cacheRoot);
      for (const entry of entries.filter((name) => name.startsWith('chromium-')).sort().reverse()) {
        candidates.push(path.join(cacheRoot, entry, 'chrome-linux64', 'chrome'));
        candidates.push(path.join(cacheRoot, entry, 'chrome-linux', 'chrome'));
        candidates.push(path.join(cacheRoot, entry, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'));
        candidates.push(path.join(cacheRoot, entry, 'chrome-mac', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'));
      }
    } catch {
      // ignore
    }
  }
  candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  for (const candidate of candidates) {
    try {
      await access(candidate, fsConstants.X_OK);
      return candidate;
    } catch {
      // keep looking
    }
  }
  throw new Error('Could not find a Chromium binary. Set CHROME_PATH or run `npx playwright install chromium`.');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Minimal browser-level CDP client (supports flattened sessions for the side panel target). */
class RawCDP {
  constructor(url) {
    this.url = url;
    this.nextId = 0;
    this.pending = new Map();
    this.handlers = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', () => reject(new Error('CDP WebSocket failed to open')), { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(`${message.error.message ?? 'CDP error'} (${JSON.stringify(message.error)})`));
        else pending.resolve(message.result);
        return;
      }
      if (message.method) {
        for (const handler of this.handlers.get(message.method) ?? []) handler(message.params, message.sessionId);
      }
    });
    this.ws.addEventListener('close', () => {
      for (const pending of this.pending.values()) pending.reject(new Error('CDP connection closed'));
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(handler);
  }
}

/** Evaluates JS in a flattened CDP target session and returns the value. */
async function evaluateIn(raw, sessionId, expression, awaitPromise = false) {
  const result = await raw.send(
    'Runtime.evaluate',
    { expression, awaitPromise, returnByValue: true, userGesture: true },
    sessionId,
  );
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'evaluation failed';
    throw new Error(`CDP evaluate failed: ${detail}`);
  }
  return result.result?.value;
}

/** Wait until an expression evaluated via a callback returns truthy. */
async function pollUntil(check, description, { timeout = 15_000, interval = 120 } = {}) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeout) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(`Timed out after ${timeout}ms waiting for ${description}${lastError ? ` (last error: ${lastError.message})` : ''}`);
}

// ---------------------------------------------------------------------------
// Mock LinkedIn feed
// ---------------------------------------------------------------------------

function postImageDataUrl() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="190" viewBox="0 0 600 190">
  <rect width="600" height="190" fill="#ffffff"/>
  <rect x="0" y="0" width="12" height="190" fill="#4f46e5"/>
  <text x="34" y="60" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="38" font-weight="700" fill="#111111">KUBERNETES ROLLOUT</text>
  <text x="34" y="112" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="38" font-weight="700" fill="#111111">DOCKER IMAGES</text>
  <text x="34" y="164" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="38" font-weight="700" fill="#111111">TERRAFORM MODULES</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function linkedInFeedHtml() {
  const image = postImageDataUrl();
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Feed | LinkedIn</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #f3f2ef; font-family: "DejaVu Sans", Arial, Helvetica, sans-serif; color: #1d2226; }
  header { height: 56px; background: #ffffff; border-bottom: 1px solid #e0dfdc; display: flex; align-items: center; padding: 0 28px; gap: 10px; font-weight: 700; font-size: 18px; position: sticky; top: 0; z-index: 5; }
  header span { color: #0a66c2; }
  main { width: 620px; margin: 14px auto 24px; display: flex; flex-direction: column; gap: 12px; }
  [role="listitem"] { background: #ffffff; border: 1px solid #e0dfdc; border-radius: 10px; padding: 12px 20px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
  .update-components-actor { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
  .avatar { width: 42px; height: 42px; border-radius: 50%; background: #0a66c2; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; }
  .update-components-actor__meta { display: flex; flex-direction: column; text-decoration: none; color: inherit; gap: 2px; }
  .update-components-actor__name { font-weight: 700; font-size: 15px; }
  .update-components-actor__description { font-size: 12px; color: #5f6163; }
  .post-menu { margin-left: auto; border: 0; background: transparent; color: #5f6163; font-size: 18px; }
  .update-components-text { font-size: 15px; line-height: 1.45; white-space: pre-line; margin: 4px 0 10px; }
  .update-components-image img { display: block; width: 100%; height: auto; border-radius: 8px; border: 1px solid #e6e6e6; }
  .social-details-social-counts { display: flex; gap: 6px; margin-top: 8px; font-size: 12px; color: #5f6163; }
  .comments-comment-item { margin-top: 10px; padding: 8px 10px; border-top: 1px solid #e6e6e6; font-size: 12px; color: #394b59; }
</style>
</head>
<body>
<header><span>in</span> Mock LinkedIn</header>
<main data-testid="mainFeed">
  <div role="listitem">
    <h2 class="sr-only">Feed post</h2>
    <div data-sdui-anchor-id="feed-header-urn:li:activity:7410000000000000001-0">
      <div class="update-components-actor">
        <a href="https://www.linkedin.com/in/maya-chen/"><span class="avatar">MC</span></a>
        <a class="update-components-actor__meta" href="https://www.linkedin.com/in/maya-chen/">
          <span class="update-components-actor__name">Maya Chen</span>
          <span class="update-components-actor__description">Head of Product at Northstar Labs</span>
        </a>
        <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000001/" aria-label="Open control menu for post by Maya Chen">…</button>
      </div>
    </div>
    <div data-testid="expandable-text-box" class="update-components-text">Pricing experiments taught us more about activation than any roadmap review. We tested three packaging tiers with new teams and learned that the value metric matters more than the price point. A lesson for next steps: try this checklist. <a href="https://www.linkedin.com/safety/go/?url=https%3A%2F%2Fguides.example.org%2Fpricing-playbook%3Fref%3Dli&amp;urlhash=abc">Read the pricing playbook</a> and <a href="https://tools.example.net/library?ref=post">open the toolkit</a>. #SaaS #Pricing</div>
    <div class="update-components-image"><img alt="Pricing playbook slide" src="${image}"></div>
    <div class="social-details-social-counts">
      <span class="social-details-social-counts__reactions-count">128</span>
      <span>reactions</span>
      <span>·</span>
      <span class="social-details-social-counts__comments">24 comments</span>
    </div>
    <div class="comments-comment-item" id="replaceableComment_urn:li:comment:(activity:7410000000000000001,7410000000000000099)">
      <div data-testid="expandable-text-box">COMMENT TEXT SHOULD NEVER BE CAPTURED WITH THE POST.</div>
    </div>
  </div>

  <div role="listitem">
    <h2 class="sr-only">Feed post</h2>
    <div data-sdui-anchor-id="feed-header-urn:li:activity:7410000000000000002-0">
      <div class="update-components-actor">
        <a href="https://www.linkedin.com/in/daniel-okafor/"><span class="avatar" style="background:#0f766e">DO</span></a>
        <a class="update-components-actor__meta" href="https://www.linkedin.com/in/daniel-okafor/">
          <span class="update-components-actor__name">Daniel Okafor</span>
          <span class="update-components-actor__description">Engineering lead, platform teams</span>
        </a>
        <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000002/" aria-label="Open control menu for post by Daniel Okafor">…</button>
      </div>
    </div>
    <div data-testid="expandable-text-box" class="update-components-text">We cut p95 latency by 40% by moving image resizing to an edge worker. The thumbnail pipeline is finally boring to operate. #PlatformEngineering</div>
    <div class="social-details-social-counts">
      <span class="social-details-social-counts__reactions-count">64</span>
      <span>reactions</span>
      <span>·</span>
      <span class="social-details-social-counts__comments">9 comments</span>
    </div>
  </div>
</main>
<script>
document.addEventListener('click', (e) => {
  const btn = e.target && e.target.closest && e.target.closest('button.post-menu[data-copy-url]');
  if (!btn) return;
  const existing = document.getElementById('mock-post-menu');
  if (existing) existing.remove();
  const menu = document.createElement('div');
  menu.id = 'mock-post-menu';
  menu.setAttribute('role', 'menu');
  menu.style.cssText = 'position:fixed;top:60px;right:20px;background:#fff;border:1px solid #ccc;padding:4px;z-index:9999;';
  const item = document.createElement('button');
  item.type = 'button';
  item.setAttribute('role', 'menuitem');
  item.textContent = 'Copy link to post';
  item.addEventListener('click', () => {
    const url = btn.getAttribute('data-copy-url');
    if (url && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    menu.remove();
  });
  menu.appendChild(item);
  document.body.appendChild(menu);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.getElementById('mock-post-menu')?.remove();
});
</script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Test run
// ---------------------------------------------------------------------------

async function main() {
  try {
    await access(path.join(DIST, 'manifest.json'));
  } catch {
    throw new Error('dist/ is missing. Run `npm run build` before `npm run test:e2e`.');
  }

  const chromePath = await findChrome();
  const port = await getFreePort();
  const tempRoot = (await access('/tmp/opencode').then(() => true).catch(() => false)) ? '/tmp/opencode' : os.tmpdir();
  const userDataDir = await mkdtemp(path.join(tempRoot, 'pv-e2e-'));
  await mkdir(SHOTS_DIR, { recursive: true });

  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      '--no-sandbox',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let chromeStderr = '';
  chrome.stderr.on('data', (chunk) => {
    chromeStderr += chunk.toString();
    if (chromeStderr.length > 20_000) chromeStderr = chromeStderr.slice(-10_000);
  });

  let browser;
  let raw;
  const pageErrors = [];
  const networkRequests = [];
  let stepNumber = 0;
  const passed = [];

  const step = async (label, fn) => {
    stepNumber += 1;
    const started = Date.now();
    try {
      await fn();
      passed.push(label);
      console.log(`  ✓ ${String(stepNumber).padStart(2, '0')} ${label} (${Date.now() - started}ms)`);
    } catch (error) {
      console.error(`  ✗ ${String(stepNumber).padStart(2, '0')} ${label}`);
      throw error;
    }
  };

  try {
    console.log('\nPostVault E2E\n');

    const version = await pollUntil(
      async () => {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/json/version`);
          return res.ok ? await res.json() : null;
        } catch {
          return null;
        }
      },
      'Chrome DevTools endpoint',
      { timeout: 20_000 },
    );
    console.log(`  Chrome ${version.Browser}\n`);

    raw = new RawCDP(version.webSocketDebuggerUrl);
    await raw.connect();
    const targetsOf = async (...types) => {
      const { targetInfos } = await raw.send('Target.getTargets', { filter: types.map((type) => ({ type })) });
      return targetInfos;
    };

    // Discover PostVault's service worker by asking each extension SW for its manifest.
    let extId = null;
    let swTargetId = null;
    await pollUntil(
      async () => {
        const targetInfos = await targetsOf('service_worker');
        for (const target of targetInfos.filter((entry) => entry.url.includes('/background.js'))) {
          try {
            const { sessionId } = await raw.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
            const shortName = await evaluateIn(raw, sessionId, 'chrome.runtime.getManifest().short_name');
            if (shortName === 'PostVault') {
              extId = new URL(target.url).host;
              swTargetId = target.targetId;
              return true;
            }
          } catch {
            // Not our worker; keep looking.
          }
        }
        return false;
      },
      'PostVault service worker',
      { timeout: 15_000, interval: 200 },
    );
    assert(extId, 'extension id discovered');

    // Include "tab" targets so Extensions.triggerAction can invoke the real toolbar action
    // (which is what grants activeTab in production).
    await raw.send('Target.setDiscoverTargets', {
      discover: true,
      filter: [{ type: 'tab' }, { type: 'page' }, { type: 'service_worker' }, { type: 'browser_ui' }],
    });

    const swCall = async (expression) => {
      const targetInfos = await targetsOf('service_worker');
      const target = targetInfos.find((entry) => entry.type === 'service_worker' && entry.url === `chrome-extension://${extId}/background.js`);
      assert(target, 'PostVault service worker target exists');
      const { sessionId } = await raw.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
      return evaluateIn(raw, sessionId, expression, true);
    };

    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const context = browser.contexts()[0];
    assert(context, 'browser context available');

    const watchPage = (page, label) => {
      page.on('pageerror', (error) => pageErrors.push(`[${label}] pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') pageErrors.push(`[${label}] console.error: ${message.text()}`);
      });
      page.on('request', (request) => {
        const url = request.url();
        if (!/^(chrome-extension:|data:|blob:|about:)/.test(url) && !url.startsWith('https://www.linkedin.com/')) {
          networkRequests.push(`[${label}] ${request.method()} ${url}`);
        }
      });
    };

    const readDb = (page) =>
      page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open('postvault');
            request.onerror = () => reject(request.error ?? new Error('IDB open failed'));
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction(['items', 'screenshots'], 'readonly');
              const itemsRequest = tx.objectStore('items').getAll();
              const shotsRequest = tx.objectStore('screenshots').getAll();
              tx.oncomplete = () => {
                const items = itemsRequest.result;
                const shots = shotsRequest.result.map((shot) => ({
                  id: shot.id,
                  width: shot.width,
                  height: shot.height,
                  mime: shot.mime,
                  bytes: shot.bytes,
                  blobSize: shot.blob && shot.blob.size,
                }));
                db.close();
                resolve({ items, shots });
              };
              tx.onerror = () => reject(tx.error ?? new Error('IDB transaction failed'));
            };
          }),
      );

    // -----------------------------------------------------------------------
    // Setup: LinkedIn feed page and a dashboard tab
    // -----------------------------------------------------------------------
    let linkedinPage;
    let dashboard;
    let sidepanel; // CDP-backed wrapper
    let sidepanelSession;
    let sidepanelTargetId;

    // -----------------------------------------------------------------------
    const run = async () => {
      await step('Mock LinkedIn feed loads with the content script', async () => {
        linkedinPage = await context.newPage();
        watchPage(linkedinPage, 'linkedin');
        await linkedinPage.route('https://www.linkedin.com/**', async (route) => {
          const url = route.request().url();
          if (url.startsWith('https://www.linkedin.com/feed')) {
            await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: linkedInFeedHtml() });
          } else {
            await route.fulfill({ status: 204, body: '' });
          }
        });
        await linkedinPage.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded' });
        await linkedinPage.waitForSelector('[data-testid="mainFeed"] [role="listitem"]');
        await linkedinPage.bringToFront();
        assertEqual(await linkedinPage.locator('[data-testid="mainFeed"] [role="listitem"]').count(), 2, 'feed has two posts');
        await pollUntil(
          () => linkedinPage.evaluate(() => document.querySelectorAll('[data-testid="mainFeed"] [role="listitem"] [data-postvault-ui]').length === 2),
          'both mock feed posts get an inline Save to PostVault button',
        );
        await linkedinPage.screenshot({ path: path.join(SHOTS_DIR, 'e2e-feed-inline-actions.png') });
      });

      await step('Dashboard tab loads the extension UI', async () => {
        // Close the welcome tab the extension may have opened on install.
        for (const page of context.pages()) {
          if (page.url().includes('dashboard.html')) await page.close().catch(() => undefined);
        }
        dashboard = await context.newPage();
        watchPage(dashboard, 'dashboard');
        await dashboard.goto(`chrome-extension://${extId}/dashboard.html`);
        await dashboard.waitForSelector('.dash');
        await dashboard.waitForFunction(() => !document.querySelector('.app-loading'), null, { timeout: 10_000 });
        assert((await dashboard.title()).includes('PostVault'), 'dashboard title');
      });

      await step('Toolbar action opens the side panel and reports LinkedIn connected without a scanner', async () => {
        // Bring LinkedIn to the front first (the fresh-install dashboard tab may have stolen focus).
        await linkedinPage.bringToFront();
        await sleep(150);
        const tabTarget = await pollUntil(
          async () => (await targetsOf('tab')).find((target) => target.url.startsWith('https://www.linkedin.com/feed')) ?? null,
          'LinkedIn tab target',
          { timeout: 8000 },
        );
        // Simulates clicking the PostVault toolbar icon: grants activeTab and opens the panel.
        await raw.send('Extensions.triggerAction', { id: extId, targetId: tabTarget.targetId });

        const sidepanelTarget = await pollUntil(
          async () => (await targetsOf('page')).find((target) => target.url.endsWith('/sidepanel.html')) ?? null,
          'sidepanel target',
          { timeout: 8000 },
        );
        sidepanelTargetId = sidepanelTarget.targetId;
        ({ sessionId: sidepanelSession } = await raw.send('Target.attachToTarget', { targetId: sidepanelTargetId, flatten: true }));

        const sidepanelErrors = [];
        raw.on('Runtime.exceptionThrown', (params, sessionId) => {
          if (sessionId === sidepanelSession) sidepanelErrors.push(params.exceptionDetails?.exception?.description ?? params.exceptionDetails?.text ?? 'exception');
        });
        raw.on('Runtime.consoleAPICalled', (params, sessionId) => {
          if (sessionId === sidepanelSession && params.type === 'error') {
            sidepanelErrors.push(params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '));
          }
        });
        await raw.send('Runtime.enable', {}, sidepanelSession);
        await raw.send('Page.enable', {}, sidepanelSession);
        // Expose side panel console errors through the same error bucket.
        const recordSidepanelError = (message) => {
          if (!message.includes('[sidepanel]')) pageErrors.push(`[sidepanel] ${message}`);
        };
        sidepanelErrors.forEach(recordSidepanelError);
        const sidepanelErrorProxy = setInterval(() => {
          while (sidepanelErrors.length > 0) recordSidepanelError(sidepanelErrors.shift());
        }, 250);
        sidepanelErrorProxy.unref?.();

        sidepanel = {
          async evaluate(expression, awaitPromise = false) {
            return evaluateIn(raw, sidepanelSession, expression, awaitPromise);
          },
          async waitFor(expression, label = expression, timeout = 15_000) {
            return pollUntil(() => this.evaluate(`Boolean(${expression})`), `sidepanel: ${label}`, { timeout });
          },
          async text() {
            return this.evaluate('document.body.innerText');
          },
          async screenshot(name) {
            const shot = await raw.send('Page.captureScreenshot', { format: 'png' }, sidepanelSession);
            await writeFile(path.join(SHOTS_DIR, name), Buffer.from(shot.data, 'base64'));
          },
        };

        // The panel initially sees the dashboard tab; bring LinkedIn to the front so it checks again.
        await linkedinPage.bringToFront();
        await sleep(400);
        await sidepanel.waitFor("document.body.innerText.includes('Connected to LinkedIn.')", 'LinkedIn connected context', 10_000);
        const sidePanelText = await sidepanel.text();
        assert(!/Visible on this page|What caught your eye|Rescan this page|Save this page as a link/i.test(sidePanelText), 'old page scanner UI is gone');
        assert(sidePanelText.includes(`v${PACKAGE_VERSION}`), `side panel shows version v${PACKAGE_VERSION}`);
        assert(/recent saves/i.test(sidePanelText), 'side panel shows the Recent saves section');
        assert(sidePanelText.includes('No saves yet'), 'empty Recent saves list shows the compact empty message');
        await sidepanel.screenshot('e2e-sp-connected.png');
      });

      const clickInlineSave = async (author) => {
        const card = linkedinPage.locator('[role="listitem"]', { hasText: author }).first();
        await pollUntil(
          () => card.evaluate((el) => Boolean(el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button'))),
          `inline Save to PostVault button for ${author}`,
        );
        await card.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        return card;
      };

      const inlineStatus = (card) =>
        card.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('[role="status"]')?.textContent ?? '');

      const noticeText = () =>
        linkedinPage.evaluate(() => document.querySelector('[data-postvault-notice]')?.shadowRoot?.querySelector('.pv-notice')?.textContent ?? '');
      const noticeKind = () =>
        linkedinPage.evaluate(() => document.querySelector('[data-postvault-notice]')?.shadowRoot?.querySelector('.pv-notice')?.getAttribute('data-kind') ?? '');

      // ---------------------------------------------------------------------
      // Save post 1 through the inline button (text + links + screenshot)
      // ---------------------------------------------------------------------
      await step('Inline Save to PostVault captures post text, resolved links and a cropped screenshot', async () => {
        await linkedinPage.bringToFront();
        const mayaCard = await clickInlineSave('Maya Chen');
        await pollUntil(async () => (await inlineStatus(mayaCard)).includes('Saved to your local library.'), 'inline save reports a complete save with its resolved source URL', { timeout: 15_000 });
        const statusText = await inlineStatus(mayaCard);
        assert(!/Screenshot unavailable/i.test(statusText), `inline save did not report a missing screenshot (${statusText})`);
        assert(!/post text|author|outbound links|source URL/i.test(statusText), `inline save keeps text, author, URL and links (${statusText})`);

        const saved = await pollUntil(
          async () => {
            const db = await readDb(dashboard);
            return db.items.length === 1 ? db : null;
          },
          'item written to IndexedDB',
          { timeout: 8000 },
        );
        const item = saved.items[0];
        assertEqual(item.author.name, 'Maya Chen', 'author name');
        assertEqual(item.author.headline, 'Head of Product at Northstar Labs', 'author headline');
        assertEqual(item.author.profileUrl, 'https://www.linkedin.com/in/maya-chen/', 'author profile URL');
        assertEqual(item.kind, 'post', 'kind');
        assertEqual(item.url, 'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000001/', 'pre-screenshot URL resolution stores the real post URL');
        assertEqual(item.postUrn ?? '', 'urn:li:activity:7410000000000000001', 'pre-screenshot URL resolution derives the activity URN');
        assert(item.text.includes('Pricing experiments taught us more about activation'), 'full post text captured');
        assert(item.text.includes('A lesson for next steps'), 'post text keeps the complete ending');
        assert(!item.text.includes('COMMENT TEXT'), 'post text excludes nested comments');
        assertEqual(
          JSON.stringify(item.links),
          JSON.stringify(['https://guides.example.org/pricing-playbook?ref=li', 'https://tools.example.net/library?ref=post']),
          'outbound links resolve LinkedIn safety redirects and keep direct destinations',
        );
        assert(!item.links.some((link) => link.includes('/safety/go/')), 'stored links do not keep LinkedIn redirect wrappers');
        assertEqual(item.manualTags.length, 0, 'inline save does not invent manual tags');
        assertEqual(item.hasScreenshot, true, 'has screenshot flag');
        assert(item.screenshot && item.screenshot.width > 300 && item.screenshot.height > 200, `screenshot metadata recorded (${JSON.stringify(item.screenshot)})`);
        assertEqual(saved.shots.length, 1, 'screenshot blob stored with the inline save');
        assertEqual(saved.shots[0].id, item.id, 'screenshot belongs to the saved post');
        assert(saved.shots[0].blobSize > 2000, 'screenshot blob has data');
        assertEqual(JSON.stringify(item.categories), JSON.stringify(['Learning', 'Action/Task']), 'local rules assign categories on inline capture');
        globalThis.__mayaId = item.id;

        // Successful inline save shows a transient top-right notice naming the author.
        await pollUntil(async () => (await noticeText()) === 'Post by "Maya Chen" was captured', 'capture notice names Maya Chen');
        assertEqual(await noticeKind(), 'captured', 'capture notice uses the captured style');

        // The open side panel live-refreshes and shows a low-res screenshot thumbnail.
        await sidepanel.waitFor("document.querySelectorAll('.sp-recent-row').length === 1", 'side panel shows the first recent save');
        await pollUntil(
          () =>
            sidepanel.evaluate(`(() => {
              const row = document.querySelector('.sp-recent-row');
              const img = row?.querySelector('img[data-thumbnail]');
              return Boolean(
                row &&
                /Maya Chen/.test(row.textContent ?? '') &&
                /Pricing experiments taught us more about activation/.test(row.textContent ?? '') &&
                img &&
                img.complete &&
                img.naturalWidth > 0 &&
                img.naturalHeight > 0 &&
                img.src.startsWith('data:image/jpeg;base64,') &&
                img.naturalWidth <= 112
              );
            })()`),
          'recent save row shows a low-res post screenshot thumbnail, author, excerpt and save time',
        );
        await sidepanel.screenshot('e2e-sp-recent-one.png');
      });

      await step('Capture confirmation notice auto-dismisses; duplicate saves report already saved', async () => {
        await linkedinPage.bringToFront();
        await pollUntil(async () => (await noticeText()) === '', 'capture notice auto-dismisses after a few seconds', { timeout: 6000 });

        // A second post element pointing at the same activity URN resolves as a duplicate.
        await linkedinPage.evaluate(() => {
          const duplicate = document.createElement('article');
          duplicate.id = 'duplicate-maya';
          duplicate.className = 'feed-shared-update-v2';
          duplicate.setAttribute('data-urn', 'urn:li:activity:7410000000000000001');
          duplicate.innerHTML = `
            <div class="update-components-actor">
              <a class="update-components-actor__meta" href="https://www.linkedin.com/in/maya-chen/">
                <span class="update-components-actor__name">Maya Chen</span>
                <span class="update-components-actor__description">Head of Product at Northstar Labs</span>
              </a>
              <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000001/" aria-label="Open control menu for post by Maya Chen">…</button>
            </div>
            <div data-testid="expandable-text-box" class="update-components-text">Pricing experiments taught us more about activation than any roadmap review. We tested three packaging tiers with new teams and learned that the value metric matters more than the price point. A lesson for next steps: try this checklist. <a href="https://www.linkedin.com/safety/go/?url=https%3A%2F%2Fguides.example.org%2Fpricing-playbook%3Fref%3Dli&amp;urlhash=abc">Read the pricing playbook</a> and <a href="https://tools.example.net/library?ref=post">open the toolkit</a>. #SaaS #Pricing</div>`;
          document.querySelector('main')?.append(duplicate);
        });
        const duplicateCard = linkedinPage.locator('#duplicate-maya');
        await pollUntil(() => duplicateCard.evaluate((el) => Boolean(el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button'))), 'duplicate post copy gets its own inline button');
        await duplicateCard.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        await pollUntil(
          () => duplicateCard.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('[role="status"]')?.textContent?.startsWith('Already saved')),
          'duplicate inline save reports already saved',
        );
        await pollUntil(async () => (await noticeText()) === 'Post by "Maya Chen" was already saved', 'duplicate notice names the author and says already saved');
        const duplicateNoticeShownAt = Date.now();
        assertEqual(await noticeKind(), 'already-saved', 'duplicate notice uses the neutral already-saved style');
        assertEqual((await readDb(dashboard)).items.length, 1, 'duplicate notice does not create a second item');
        // The notice stays visible for ~2s, then fades for ~0.25s before its text clears.
        await sleep(1400);
        assertEqual(await noticeText(), 'Post by "Maya Chen" was already saved', 'capture notice is still visible after 1.4s');
        await pollUntil(async () => (await noticeText()) === '', 'capture notice clears after the 2s visible + 0.25s fade window', { timeout: 4000, interval: 50 });
        const noticeVisibleMs = Date.now() - duplicateNoticeShownAt;
        assert(noticeVisibleMs >= 1950 && noticeVisibleMs <= 3200, `capture notice uses the short 2s + 0.25s timing (${noticeVisibleMs}ms)`);
        await linkedinPage.evaluate(() => document.getElementById('duplicate-maya')?.remove());
      });

      await step('Clicking a recent-save row opens that post in the dashboard drawer', async () => {
        const [openedByRecent] = await Promise.all([
          context.waitForEvent('page'),
          sidepanel.evaluate("document.querySelector('.sp-recent-row')?.click()"),
        ]);
        watchPage(openedByRecent, 'recent-open');
        await openedByRecent.waitForSelector('.dash');
        await openedByRecent.waitForSelector('.drawer', { timeout: 10_000 });
        await openedByRecent.waitForFunction(() => !document.querySelector('.app-loading'));
        const drawerText = await openedByRecent.locator('.drawer').innerText();
        assert(/Maya Chen/.test(drawerText), 'recent-save click opens the dashboard drawer for that post');
        assert(/Pricing experiments taught us more about activation/.test(drawerText), 'dashboard drawer shows the saved post text');
        await openedByRecent.close();
        await linkedinPage.bringToFront();
      });

      await step('Dashboard drawer exposes post text and links, then saves notes, task, reminder and manual tags', async () => {
        await dashboard.bringToFront();
        await dashboard.waitForSelector('.card');
        await dashboard.waitForFunction(() => document.querySelectorAll('.card').length === 1);
        await dashboard.locator('.card', { hasText: 'Maya Chen' }).locator('.card-open').click();
        await dashboard.waitForSelector('.drawer');
        const drawerBefore = await dashboard.locator('.drawer').innerText();
        for (const expected of [
          'Post text',
          'Pricing experiments taught us more about activation',
          'Links in this post',
          'https://guides.example.org/pricing-playbook?ref=li',
          'https://tools.example.net/library?ref=post',
        ]) {
          assert(drawerBefore.includes(expected), `drawer shows "${expected}"`);
        }
        assert(!drawerBefore.includes('/safety/go/'), 'drawer links are resolved destinations');

        await dashboard.locator('#drawer-note').fill('Compare this packaging test with our Q3 pricing review. Follow up with the growth squad.');
        await dashboard.locator('#drawer-comment').fill('The value metric point is the real insight — worth sharing with the team.');
        await dashboard.locator('.drawer [aria-label="Task title"]').fill('Draft pricing follow-up');
        await dashboard.locator('.drawer-reminder-chips .chip', { hasText: 'Tomorrow, 9 AM' }).click();
        await dashboard.waitForSelector('.drawer-reminder-hint');
        await dashboard.locator('.tag-add-input').fill('Pricing Review, My Research');
        await dashboard.locator('.tag-add-input').press('Enter');
        await pollUntil(
          async () => {
            const item = (await readDb(dashboard)).items.find((entry) => entry.id === globalThis.__mayaId);
            return item?.manualTags.includes('Pricing Review') && item.manualTags.includes('My Research');
          },
          'manual tags persist from the drawer',
          { timeout: 5000 },
        );
        await dashboard.waitForSelector('.drawer-savebar');
        await dashboard.locator('.drawer-savebar button', { hasText: 'Save changes' }).click();
        await dashboard.waitForSelector('.drawer-savebar', { state: 'detached' });
        await pollUntil(
          async () => {
            const item = (await readDb(dashboard)).items.find((entry) => entry.id === globalThis.__mayaId);
            return item && item.note.includes('Compare this packaging test') && item.comment.includes('value metric point') && item.task?.title === 'Draft pricing follow-up' && item.task.done === false && item.reminderAt > Date.now() && item.reminderNotifiedAt === null;
          },
          'drawer notes, task and reminder persist',
          { timeout: 5000 },
        );
        await dashboard.keyboard.press('Escape');
        await dashboard.waitForSelector('.drawer', { state: 'detached' });
      });

      await step('Full-screenshot OCR is skipped automatically; manual re-run indexes the screenshot and adds OCR tags', async () => {
        const skipped = await pollUntil(
          async () => {
            const db = await readDb(dashboard);
            const item = db.items.find((entry) => entry.id === globalThis.__mayaId);
            if (!item) return null;
            return item.ocr.status === 'skipped' ? item : null;
          },
          'automatic OCR is skipped for the full post screenshot',
          { timeout: 10_000, interval: 250 },
        );
        assertEqual(skipped.ocr.status, 'skipped', 'full post screenshot leaves OCR skipped after save');
        const skippedDevops = skipped.autoTags.find((tag) => tag.label === 'DevOps');
        assert(!skippedDevops, 'no OCR-derived DevOps tag before a manual re-run');
        assert(skipped.autoTags.some((tag) => tag.label === 'Pricing' && tag.source === 'hashtag'), 'hashtag tags survive the skipped OCR state');
        await sleep(1000);
        const stillSkipped = (await readDb(dashboard)).items.find((entry) => entry.id === globalThis.__mayaId);
        assertEqual(stillSkipped.ocr.status, 'skipped', 'background processing does not start automatically for full screenshots');
        const beforeCard = await dashboard.locator('.card', { hasText: 'Maya Chen' }).innerText();
        assert(!/Text indexed|Reading text/.test(beforeCard), 'card does not claim automatic OCR indexing before re-run');

        // Manually request processing, the same path as the drawer Retry action.
        await dashboard.evaluate((itemId) => chrome.runtime.sendMessage({ type: 'RETRY_PROCESSING', id: itemId }), globalThis.__mayaId);
        const withOcr = await pollUntil(
          async () => {
            const db = await readDb(dashboard);
            const item = db.items.find((entry) => entry.id === globalThis.__mayaId);
            if (!item) return null;
            return item.ocr.status === 'done' || item.ocr.status === 'error' ? item : null;
          },
          'manual OCR processing to finish',
          { timeout: 90_000, interval: 500 },
        );
        assertEqual(withOcr.ocr.status, 'done', `OCR succeeded${withOcr.ocr.error ? ` (error: ${withOcr.ocr.error})` : ''}`);
        const normalized = withOcr.ocr.text.toUpperCase().replace(/[^A-Z0-9]+/g, ' ');
        console.log(`      OCR text: ${withOcr.ocr.text.replace(/\n/g, ' | ').slice(0, 140)}`);
        assert(normalized.includes('KUBERNETES'), 'OCR text includes KUBERNETES');
        assert(normalized.includes('DOCKER') || normalized.includes('TERRAFORM'), 'OCR text includes DOCKER or TERRAFORM');
        assert(typeof withOcr.ocr.confidence === 'number' && withOcr.ocr.confidence > 30, `OCR confidence is plausible (${withOcr.ocr.confidence})`);
        const devops = withOcr.autoTags.find((tag) => tag.label === 'DevOps');
        assert(devops && devops.source === 'ocr', 'DevOps auto tag comes from OCR');
        assert(withOcr.autoTags.some((tag) => tag.label === 'Pricing' && tag.source === 'hashtag'), 'hashtag tags survive OCR re-tagging');
        await dashboard.bringToFront();
        await dashboard.waitForFunction(() => document.querySelector('.card')?.innerText.includes('Text indexed'), null, { timeout: 10_000 });
        const cardText = await dashboard.locator('.card', { hasText: 'Maya Chen' }).innerText();
        assert(cardText.includes('Pricing experiments taught us more'), 'dashboard card still shows post text alongside the screenshot');
        assert(cardText.includes('Compare this packaging test'), 'dashboard card shows the saved note');
        assert(cardText.includes('Draft pricing follow-up'), 'dashboard card shows the task');
        assert(cardText.includes('Pricing Review') && cardText.includes('My Research'), 'dashboard card shows manual tags');
        assert(/Text indexed/.test(cardText), 'dashboard card reflects completed OCR live');
      });

      await step('Reminder alarm is scheduled in the service worker', async () => {
        const mayaId = globalThis.__mayaId;
        const alarms = await swCall('chrome.alarms.getAll()');
        const alarm = alarms.find((entry) => entry.name === `postvault.reminder.${mayaId}`);
        assert(alarm, 'reminder alarm exists');
        const db = await readDb(dashboard);
        const item = db.items.find((entry) => entry.id === mayaId);
        assert(Math.abs(alarm.scheduledTime - item.reminderAt) < 60_000, 'alarm time matches reminderAt');
      });

      await step('Dashboard drawer shows the saved screenshot, OCR tags, task, notes and resolved links', async () => {
        const opened = dashboard;
        await opened.bringToFront();
        await opened.locator('.card', { hasText: 'Maya Chen' }).locator('.card-open').click();
        await opened.waitForSelector('.drawer');
        await opened.waitForFunction(() => document.querySelector('.drawer .drawer-shot img')?.complete, null, { timeout: 10_000 });
        const drawerText = await opened.locator('.drawer').innerText();
        for (const expected of ['Maya Chen', 'Head of Product at Northstar Labs', 'Pricing Review', 'My Research', 'DevOps', 'Post text', 'https://guides.example.org/pricing-playbook?ref=li']) {
          assert(drawerText.includes(expected), `drawer shows "${expected}"`);
        }
        const noteValue = await opened.locator('#drawer-note').inputValue();
        assert(noteValue.includes('Compare this packaging test'), 'drawer note field holds the saved note');
        const commentValue = await opened.locator('#drawer-comment').inputValue();
        assert(commentValue.includes('value metric point'), 'drawer comment field holds the saved comment');
        const taskValue = await opened.locator('.drawer [aria-label="Task title"]').inputValue();
        assert(taskValue.includes('Draft pricing follow-up'), 'drawer task field holds the saved task');
        const imgInfo = await opened.locator('.drawer-shot img').evaluate((img) => ({ complete: img.complete, w: img.naturalWidth, h: img.naturalHeight, alt: img.alt }));
        assert(imgInfo.complete && imgInfo.w > 300 && imgInfo.h > 200, `drawer screenshot loads (${JSON.stringify(imgInfo)})`);
        assert(imgInfo.alt.includes('Maya Chen'), 'drawer screenshot has descriptive alt text');
        // Screenshot lightbox opens and closes with Escape.
        await opened.locator('.drawer-shot-btn').click();
        await opened.waitForSelector('.lightbox');
        await opened.keyboard.press('Escape');
        await opened.waitForSelector('.lightbox', { state: 'detached' });
        assert((await opened.locator('.drawer').count()) === 1, 'Escape closes lightbox before the drawer');
        await opened.keyboard.press('Escape');
        await opened.waitForSelector('.drawer', { state: 'detached' });
        await opened.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-drawer-closed.png') });

        globalThis.__openedDash = opened;
      });

      // ---------------------------------------------------------------------
      // Inline-save post 2 and check live dashboard refresh
      // ---------------------------------------------------------------------
      await step('Saving the second post inline captures it live in the dashboard', async () => {
        const dashboardItemPage = globalThis.__openedDash;
        await linkedinPage.bringToFront();
        const danielCard = await clickInlineSave('Daniel Okafor');
        let lastDanielStatus = '';
        try {
          await pollUntil(async () => {
            lastDanielStatus = await inlineStatus(danielCard);
            return lastDanielStatus.includes('Saved; missing: outbound links.');
          }, 'Daniel inline save reports success with its missing fields', { timeout: 15_000 });
        } catch (error) {
          throw new Error(`${error.message} (last status: ${JSON.stringify(lastDanielStatus)})`);
        }
        const danielStatus = await inlineStatus(danielCard);
        assert(!/Screenshot unavailable/i.test(danielStatus), `Daniel inline save captured a screenshot (${danielStatus})`);
        assert(!/post text|author/i.test(danielStatus), `Daniel capture keeps text and author (${danielStatus})`);

        const dbWithDaniel = await pollUntil(
          async () => {
            const db = await readDb(dashboard);
            if (db.items.length !== 2) return null;
            const daniel = db.items.find((item) => item.author.name === 'Daniel Okafor');
            return daniel && daniel.hasScreenshot ? db : null;
          },
          'second inline-saved item is stored with its screenshot',
          { timeout: 15_000, interval: 500 },
        );
        const daniel = dbWithDaniel.items.find((item) => item.author.name === 'Daniel Okafor');
        assert(daniel, 'Daniel item stored');
        assert(daniel.text.includes('We cut p95 latency by 40%'), 'Daniel post text captured');
        assertEqual(daniel.url, 'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000002/', 'Daniel post resolves its real source URL before saving');
        assertEqual(daniel.manualTags.length, 0, 'inline save has no manual tags');
        assertEqual(dbWithDaniel.shots.length, 2, 'two screenshot blobs stored');
        globalThis.__danielId = daniel.id;

        // Daniel's screenshot also skips automatic OCR until processing is requested.
        assertEqual(daniel.ocr.status, 'skipped', 'Daniel full post screenshot skips automatic OCR');
        await dashboard.evaluate((itemId) => chrome.runtime.sendMessage({ type: 'RETRY_PROCESSING', id: itemId }), globalThis.__danielId);
        const withDanielOcr = await pollUntil(
          async () => {
            const db = await readDb(dashboard);
            const item = db.items.find((entry) => entry.id === globalThis.__danielId);
            return item && (item.ocr.status === 'done' || item.ocr.status === 'error') ? item : null;
          },
          'Daniel manual OCR processing to finish',
          { timeout: 90_000, interval: 500 },
        );
        assertEqual(withDanielOcr.ocr.status, 'done', `Daniel OCR succeeded${withDanielOcr.ocr.error ? ` (error: ${withDanielOcr.ocr.error})` : ''}`);
        const danielFinal = (await readDb(dashboard)).items.find((entry) => entry.id === globalThis.__danielId);
        assert(danielFinal.autoTags.some((tag) => tag.label === 'Platform Engineering'), 'Daniel hashtag auto tagged');
        assertEqual(danielFinal.manualTags.length, 0, 'Daniel still has no manual tags');

        // The dashboard opened earlier should live-refresh to show both cards.
        await dashboardItemPage.waitForFunction(() => document.querySelectorAll('.card').length === 2, null, { timeout: 10_000 });
        await dashboardItemPage.bringToFront();
        await dashboardItemPage.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-library.png'), fullPage: false });
        // Persist the stored screenshots so visual regressions can be inspected after a run.
        const shotData = await dashboardItemPage.evaluate(
          () =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open('postvault');
              request.onerror = () => reject(request.error);
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('screenshots', 'readonly');
                const all = tx.objectStore('screenshots').getAll();
                tx.oncomplete = async () => {
                  const entries = [];
                  for (const shot of all.result) {
                    const blob = shot.blob;
                    const buffer = new Uint8Array(await blob.arrayBuffer());
                    let binary = '';
                    for (let i = 0; i < buffer.length; i += 0x8000) {
                      binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
                    }
                    entries.push({ id: shot.id, width: shot.width, height: shot.height, mime: blob.type, data: btoa(binary) });
                  }
                  db.close();
                  resolve(entries);
                };
              };
            }),
        );
        for (const entry of shotData) {
          const ext = entry.mime === 'image/png' ? 'png' : 'jpg';
          await writeFile(path.join(SHOTS_DIR, `e2e-stored-${entry.id}.${ext}`), Buffer.from(entry.data, 'base64'));
          console.log(`      stored screenshot ${entry.id}: ${entry.width}x${entry.height} ${entry.mime}`);
        }
      });

      // ---------------------------------------------------------------------
      // Dashboard: search, editing, views, settings
      // ---------------------------------------------------------------------
      await step('Dashboard search covers post text, notes, OCR text, tags and structured flags', async () => {
        const page = globalThis.__openedDash;
        const search = page.locator('.search-input');
        const cardCount = () => page.locator('.card').count();
        const fillAndWait = async (query, expectedCount) => {
          await search.fill(query);
          await pollUntil(async () => (await cardCount()) === expectedCount, `search "${query}" -> ${expectedCount} cards`, { timeout: 4000 }).catch(async () => {
            throw new Error(`search "${query}" expected ${expectedCount} cards, got ${await cardCount()}: ${(await page.locator('.card-grid').innerText().catch(() => '')).slice(0, 200)}`);
          });
        };

        await fillAndWait('pricing', 1);
        assert((await page.locator('.card').innerText()).includes('Maya Chen'), 'pricing matches Maya');
        await fillAndWait('kubernetes', 1);
        assert((await page.locator('.card').innerText()).includes('Maya Chen'), 'OCR text search matches Maya');
        await fillAndWait('edge worker', 1);
        assert((await page.locator('.card').innerText()).includes('Daniel Okafor'), 'post text search matches Daniel');
        await fillAndWait('q3 pricing review', 1);
        assert((await page.locator('.card').innerText()).includes('Maya Chen'), 'note search matches Maya');
        await fillAndWait('tag:devops', 1);
        assert((await page.locator('.card').innerText()).includes('Maya Chen'), 'OCR-generated tag filter matches Maya');
        await fillAndWait('tag:"platform engineering"', 1);
        assert((await page.locator('.card').innerText()).includes('Daniel Okafor'), 'quoted tag filter matches Daniel');
        await fillAndWait('has:screenshot', 2);
        await fillAndWait('is:open', 1);
        assert((await page.locator('.card').innerText()).includes('Maya Chen'), 'is:open matches the open task');
        await fillAndWait('is:done', 0);
        await fillAndWait('pricing -tier', 0);
        await fillAndWait('zzzz-no-such-post', 0);
        assert((await page.locator('.no-results').count()) > 0, 'empty state shown for no results');
        await fillAndWait('pricing', 1);
        await search.fill('');
        await pollUntil(async () => (await cardCount()) === 2, 'clearing search restores two cards');
        const cardText = await page.locator('.card', { hasText: 'Maya Chen' }).innerText();
        assert(cardText.includes('Pricing Review') && cardText.includes('My Research'), 'card shows saved manual tags');
        assert(/\+[1-9]/.test(cardText), 'card indicates additional tags overflow');
        await page.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-search-cleared.png') });
      });

      await step('Editing a note in the drawer persists and updates search', async () => {
        const page = globalThis.__openedDash;
        const mayaCard = page.locator('.card', { hasText: 'Maya Chen' });
        await mayaCard.locator('.card-open').click();
        await page.waitForSelector('.drawer');
        await page.locator('#drawer-note').fill('Compare this packaging test with our Q3 pricing review. Follow up with the growth squad. Updated in dashboard.');
        await page.waitForSelector('.drawer-savebar');
        await page.locator('.drawer-savebar button', { hasText: 'Save changes' }).click();
        await page.waitForSelector('.drawer-savebar', { state: 'detached' });
        await pollUntil(
          async () => {
            const db = await readDb(page);
            const item = db.items.find((entry) => entry.id === globalThis.__mayaId);
            return item?.note.endsWith('Updated in dashboard.');
          },
          'note edit persisted to IndexedDB',
          { timeout: 5000 },
        );
        // Add a manual tag from the drawer.
        await page.locator('.tag-add-input').fill('Board Prep');
        await page.locator('.tag-add-input').press('Enter');
        await pollUntil(
          async () => {
            const db = await readDb(page);
            const item = db.items.find((entry) => entry.id === globalThis.__mayaId);
            return item?.manualTags.includes('Board Prep');
          },
          'manual tag added from drawer',
          { timeout: 5000 },
        );
        await page.keyboard.press('Escape');
        await page.waitForSelector('.drawer', { state: 'detached' });
        await page.locator('.search-input').fill('Updated in dashboard');
        await pollUntil(async () => (await page.locator('.card').count()) === 1, 'edited note is searchable');
        await page.locator('.search-input').fill('');
        await pollUntil(async () => (await page.locator('.card').count()) === 2, 'search cleared again');

        // Test removing an OCR tag (dismiss) and restoring it.
        await page.locator('.card', { hasText: 'Maya Chen' }).locator('.card-open').click();
        await page.waitForSelector('.drawer');
        await page.locator('.drawer-tags [aria-label="Remove tag DevOps"]').click();
        await pollUntil(
          async () => {
            const db = await readDb(page);
            return db.items.find((entry) => entry.id === globalThis.__mayaId)?.dismissedTags.includes('devops');
          },
          'auto tag dismissed',
          { timeout: 5000 },
        );
        const addInput = page.locator('.tag-add-input');
        await addInput.fill('devops');
        await addInput.press('Enter');
        await pollUntil(
          async () => {
            const db = await readDb(page);
            const item = db.items.find((entry) => entry.id === globalThis.__mayaId);
            return item && !item.dismissedTags.includes('devops') && item.autoTags.some((tag) => tag.label === 'DevOps');
          },
          'auto tag restored by adding it again',
          { timeout: 5000 },
        );
        await page.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-drawer.png') });
        await page.keyboard.press('Escape');
        await page.waitForSelector('.drawer', { state: 'detached' });
      });

      await step('Manual categories persist through reload and reclassification and filter dashboard views', async () => {
        const page = globalThis.__openedDash;
        await page.locator('.card', { hasText: 'Maya Chen' }).locator('.card-open').click();
        await page.waitForSelector('.drawer');
        const learning = page.locator('.category-option', { hasText: 'Learning' }).locator('input');
        const action = page.locator('.category-option', { hasText: 'Action/Task' }).locator('input');
        const jobs = page.locator('.category-option', { hasText: 'Job Opportunity' }).locator('input');
        assert(await learning.isChecked(), 'Learning was automatically selected');
        assert(await action.isChecked(), 'Action/Task was automatically selected');
        assert(!(await jobs.isChecked()), 'Job Opportunity starts unassigned');
        await jobs.click();
        await pollUntil(async () => await jobs.isChecked(), 'Job Opportunity checkbox updates');
        await pollUntil(async () => {
          const item = (await readDb(page)).items.find((entry) => entry.id === globalThis.__mayaId);
          return item?.categoryOverrides?.include?.includes('Job Opportunity');
        }, 'manual job assignment persisted');
        await pollUntil(async () => !(await jobs.isDisabled()), 'category save finishes');
        const events = page.locator('.category-option', { hasText: 'Event' }).locator('input');
        assert(!(await events.isChecked()), 'Event starts unassigned');
        await events.click();
        await pollUntil(async () => {
          const item = (await readDb(page)).items.find((entry) => entry.id === globalThis.__mayaId);
          return item?.categoryOverrides?.include?.includes('Event');
        }, 'manual event assignment persisted');
        await pollUntil(async () => !(await events.isDisabled()), 'event category save finishes');
        await learning.click();
        await pollUntil(async () => {
          const item = (await readDb(page)).items.find((entry) => entry.id === globalThis.__mayaId);
          return item?.categoryOverrides?.exclude?.includes('Learning');
        }, 'automatic Learning removal persists');
        await pollUntil(async () => !(await learning.isChecked()), 'Learning checkbox reflects the owner removal');
        await page.locator('#drawer-note').fill('Reclassify after saved category changes.');
        await page.locator('.drawer-savebar button', { hasText: 'Save changes' }).click();
        await page.waitForSelector('.drawer-savebar', { state: 'detached' });
        await pollUntil(async () => {
          const item = (await readDb(page)).items.find((entry) => entry.id === globalThis.__mayaId);
          return item && JSON.stringify(item.categories) === JSON.stringify(['Action/Task', 'Job Opportunity', 'Event']) && item.categoryOverrides?.exclude?.includes('Learning');
        }, 'owner categories survive a fresh local classification pass');

        await page.reload();
        await page.waitForSelector('.dash');
        await page.waitForFunction(() => !document.querySelector('.app-loading'), null, { timeout: 10_000 });
        const reloaded = (await readDb(page)).items.find((entry) => entry.id === globalThis.__mayaId);
        assertEqual(JSON.stringify(reloaded.categories), JSON.stringify(['Action/Task', 'Job Opportunity', 'Event']), 'manual include/exclude survives dashboard reload');

        await page.locator('.sidebar-link', { hasText: 'Action/Task' }).click();
        await page.waitForSelector('.card');
        assertEqual(await page.locator('.card').count(), 1, 'Action/Task view includes the assigned post');
        assert((await page.locator('.card').innerText()).includes('Maya Chen'), 'Action/Task view opens the captured item');
        await page.locator('.sidebar-link', { hasText: 'Job Opportunity' }).click();
        await page.waitForSelector('.card');
        assertEqual(await page.locator('.card').count(), 1, 'Job Opportunity view includes the manually assigned post');
        await page.locator('.sidebar-link', { hasText: 'Event' }).click();
        await page.waitForSelector('.card');
        assertEqual(await page.locator('.card').count(), 1, 'Event view includes the manually assigned post');
        assert((await page.locator('.card').innerText()).includes('Maya Chen'), 'Event view opens the captured item');
        await page.locator('.sidebar-link', { hasText: 'Job Opportunity' }).click();
        await page.waitForSelector('.card');
        await page.locator('.card-open').click();
        await page.waitForSelector('.drawer');
        assert((await page.locator('.drawer').innerText()).includes('Maya Chen'), 'category result opens the saved record');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.drawer', { state: 'detached' });
        await page.locator('.sidebar-link', { hasText: 'Learning' }).click();
        assertEqual(await page.locator('.card').count(), 0, 'removed automatic Learning assignment stays out of that view');
        await page.locator('.sidebar-link', { hasText: 'Saved posts' }).click();
      });

      await step('/ focuses the search input and keyboard shortcuts work', async () => {
        const page = globalThis.__openedDash;
        await page.locator('.view-title').click();
        await page.keyboard.press('/');
        await pollUntil(() => page.evaluate(() => document.activeElement?.classList.contains('search-input')), '/ focuses search');
        await page.keyboard.press('Escape');
        await page.locator('.search-input').fill('');
      });

      await step('Tasks view lists and completes the task', async () => {
        const page = globalThis.__openedDash;
        await page.locator('.sidebar-link', { hasText: 'Tasks' }).click();
        await page.waitForSelector('.task-row');
        const row = page.locator('.task-row', { hasText: 'Draft pricing follow-up' });
        assertEqual(await row.count(), 1, 'task row exists');
        const checkbox = row.locator('[role="checkbox"]');
        assertEqual(await checkbox.getAttribute('aria-checked'), 'false', 'task starts unchecked');
        await checkbox.click();
        await pollUntil(
          async () => {
            const db = await readDb(page);
            const item = db.items.find((entry) => entry.id === globalThis.__mayaId);
            return item?.task?.done === true && typeof item.task.completedAt === 'number';
          },
          'task marked done in IndexedDB',
          { timeout: 5000 },
        );
        await page.waitForSelector('.task-row.is-done', { timeout: 5000 });
        const completedText = await page.locator('.task-row.is-done').innerText();
        assert(completedText.includes('Draft pricing follow-up'), 'completed group shows the task');
        // Undo for the later filter checks.
        await page.locator('.task-row.is-done [role="checkbox"]').click();
        await pollUntil(
          async () => {
            const db = await readDb(page);
            const item = db.items.find((entry) => entry.id === globalThis.__mayaId);
            return item?.task?.done === false && item.task.completedAt === null;
          },
          'task reopen persisted',
          { timeout: 5000 },
        );
        await page.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-tasks.png') });
      });

      await step('Reminders view snoozes a reminder and reschedules its alarm', async () => {
        const page = globalThis.__openedDash;
        await page.locator('.sidebar-link', { hasText: 'Reminders' }).click();
        await page.waitForSelector('.reminder-row');
        const before = (await readDb(page)).items.find((entry) => entry.id === globalThis.__mayaId).reminderAt;
        const rowText = await page.locator('.reminder-row').first().innerText();
        assert(rowText.includes('Draft pricing follow-up'), 'reminder row shows task title');
        assert(rowText.includes('Maya Chen'), 'reminder row shows author');
        await page.locator('.reminder-row').first().locator('button', { hasText: 'Snooze 1 day' }).click();
        const after = await pollUntil(
          async () => {
            const db = await readDb(page);
            const value = db.items.find((entry) => entry.id === globalThis.__mayaId)?.reminderAt;
            return value && value > before + 23 * 3_600_000 ? value : null;
          },
          'snoozed reminder persisted',
          { timeout: 5000 },
        );
        assert(Math.abs(after - (before + 24 * 3_600_000)) < 60_000, 'snooze moves reminder by 24 hours');
        await pollUntil(async () => (await page.locator('.toast').count()) > 0, 'snooze toast shown');
        await pollUntil(
          async () => {
            const alarms = await swCall('chrome.alarms.getAll()');
            const alarm = alarms.find((entry) => entry.name === `postvault.reminder.${globalThis.__mayaId}`);
            return alarm && Math.abs(alarm.scheduledTime - after) < 60_000;
          },
          'alarm rescheduled after snooze',
          { timeout: 5000, interval: 250 },
        );
        await page.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-reminders.png') });
      });

      await step('Tags view aggregates tags and filters the library', async () => {
        const page = globalThis.__openedDash;
        await page.locator('.sidebar-link', { hasText: 'Tags' }).click();
        await page.waitForSelector('.tag-card');
        const tags = await page.locator('.tag-card-name').allInnerTexts();
        const cleaned = tags.map((tag) => tag.replace(/^#\s*/, '').trim());
        for (const expected of ['DevOps', 'Pricing Review', 'Board Prep', 'Platform Engineering']) {
          assert(cleaned.some((tag) => tag.toLowerCase() === expected.toLowerCase()), `tag "${expected}" listed (${cleaned.join(', ')})`);
        }
        await page.locator('.tag-card', { hasText: 'DevOps' }).click();
        await page.waitForSelector('.card');
        assertEqual(await page.locator('.card').count(), 1, 'DevOps tag filters to one item');
        assert((await page.locator('.card').innerText()).includes('Maya Chen'), 'DevOps filtered card is Maya');
        const activeTag = await page.locator('.active-tag, .tag-filter, .filter-tag').first().innerText().catch(() => '');
        assert(activeTag === '' || activeTag.includes('DevOps'), 'active tag chip shows DevOps');
        await page.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-tags.png') });
      });

      await step('Settings modal shows accurate stats and closes with Escape', async () => {
        const page = globalThis.__openedDash;
        await page.locator('.sidebar-link', { hasText: 'Saved posts' }).click();
        if (await page.locator('.active-tag').count()) await page.locator('.active-tag').click();
        await page.locator('.sidebar-settings').click();
        await page.waitForSelector('.settings-card');
        const stats = await page.locator('.settings-stat').allInnerTexts();
        const flat = stats.join(' | ').replace(/\n/g, ' ');
        assert(/2\s+Items/.test(flat), `settings shows 2 items (${flat})`);
        assert(/2\s+Screenshots/.test(flat), `settings shows 2 screenshots (${flat})`);
        assert(/1\s+Active reminders/.test(flat), `settings shows 1 active reminder (${flat})`);
        assert(/2\s+OCR indexed/.test(flat), `settings shows 2 OCR indexed (${flat})`);
        assert((await page.locator('#ai-base-url').inputValue()).includes('api.openai.com'), 'AI base URL has default');
        const aboutText = await page.locator('.settings-about').innerText();
        assert(aboutText.includes(`PostVault ${PACKAGE_VERSION}`), `settings about shows PostVault ${PACKAGE_VERSION}`);
        await page.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-settings.png') });
        await page.keyboard.press('Escape');
        await page.waitForSelector('.settings-card', { state: 'detached' });
      });

      await step('Inline post actions save dynamic-feed content and report partial or empty captures', async () => {
        await linkedinPage.evaluate(() => {
          const post = document.createElement('article');
          post.className = 'feed-shared-update-v2';
          post.setAttribute('data-urn', 'urn:li:activity:7410000000000000003');
          post.innerHTML = `
            <div class="update-components-actor">
              <a class="update-components-actor__meta" href="https://www.linkedin.com/in/inline-author/">
                <span class="update-components-actor__name">Inline Capture Author</span>
                <span class="update-components-actor__description">Research lead</span>
              </a>
              <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000003/" aria-label="Open control menu for post by Inline Capture Author">…</button>
            </div>
            <div class="update-components-text">A complete post with its expanded details. <a href="https://guides.example.org/postvault">Read the guide</a> and <a href="https://tools.example.net/library?ref=post">open the toolkit</a>.</div>`;
          document.querySelector('main')?.append(post);
        });
        const fullPost = linkedinPage.locator('article[data-urn="urn:li:activity:7410000000000000003"]');
        await pollUntil(() => fullPost.evaluate((el) => Boolean(el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button'))), 'inline action appears on a dynamically added post');
        await fullPost.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        await pollUntil(
          () => fullPost.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('[role="status"]')?.textContent?.includes('Saved to your local library.')),
          'inline capture reports success with its source URL resolved',
        );
        await pollUntil(async () => (await readDb(dashboard)).items.length === 3, 'inline post is persisted locally');
        let db = await readDb(dashboard);
        const inlineItem = db.items.find((item) => item.author.name === 'Inline Capture Author' && item.text.includes('expanded details'));
        assert(inlineItem, 'inline post record exists');
        assertEqual(inlineItem.author.name, 'Inline Capture Author', 'inline capture stores available author');
        assert(inlineItem.text.includes('expanded details'), 'inline capture stores post text');
        assertEqual(inlineItem.url, 'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000003/', 'inline capture stores the real resolved source URL');
        assertEqual(JSON.stringify(inlineItem.links), JSON.stringify(['https://guides.example.org/postvault', 'https://tools.example.net/library?ref=post']), 'direct links persist while non-post links are excluded');
        await dashboard.waitForFunction(() => document.querySelectorAll('.card').length === 3);
        await dashboard.locator('.card', { hasText: 'Inline Capture Author' }).locator('.card-open').click();
        await dashboard.waitForSelector('.drawer-outbound-links a');
        assertEqual(await dashboard.locator('.drawer-outbound-links a').count(), 2, 'dashboard shows both outbound links');
        await dashboard.reload();
        await dashboard.waitForSelector('.dash');
        await dashboard.waitForFunction(() => document.querySelectorAll('.card').length === 3);
        await dashboard.locator('.card', { hasText: 'Inline Capture Author' }).locator('.card-open').click();
        await dashboard.waitForSelector('.drawer-outbound-links a');
        await dashboard.keyboard.press('Escape');
        await dashboard.waitForSelector('.drawer', { state: 'detached' });

        await linkedinPage.evaluate(() => {
          const partial = document.createElement('article');
          partial.className = 'feed-shared-update-v2';
          partial.setAttribute('data-urn', 'urn:li:activity:7410000000000000004');
          partial.innerHTML = '<button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000004/" aria-label="Open control menu for post">…</button>';
          document.querySelector('main')?.append(partial);
          const empty = document.createElement('article');
          empty.className = 'feed-shared-update-v2';
          empty.innerHTML = '<button type="button" class="post-menu" aria-label="Open control menu for post">…</button>';
          document.querySelector('main')?.append(empty);
        });
        const partialPost = linkedinPage.locator('article[data-urn="urn:li:activity:7410000000000000004"]');
        await pollUntil(() => partialPost.evaluate((el) => Boolean(el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button'))), 'partial capture action appears');
        await partialPost.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        await pollUntil(
          () => partialPost.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('[role="status"]')?.textContent?.includes('Saved; missing: post text, author, outbound links.')),
          'post with only a resolvable URL saves and reports its missing fields',
          { timeout: 9000 },
        );
        await pollUntil(async () => (await noticeKind()) === 'captured', 'partial capture shows the captured notice');
        const partialDb = await pollUntil(
          async () => {
            const db = await readDb(dashboard);
            return db.items.length === 4 ? db : null;
          },
          'URL-only capture persists the saved post',
          { timeout: 5000 },
        );
        const partialItem = partialDb.items.find((item) => item.url === 'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000004/');
        assert(partialItem, 'URL-only capture stores the resolved source URL');
        assertEqual(partialItem.postUrn, 'urn:li:activity:7410000000000000004', 'URL-only capture derives the activity URN');
        assertEqual(partialItem.text, '', 'URL-only capture stores an empty post text');
        assertEqual(partialItem.author?.name, 'LinkedIn', 'URL-only capture uses the neutral LinkedIn author fallback');
        // Remove the partial item so later count and recent-saves assertions stay focused.
        await dashboard.evaluate(
          (itemId) =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open('postvault');
              request.onerror = () => reject(request.error ?? new Error('IDB open failed'));
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('items', 'readwrite');
                tx.objectStore('items').delete(itemId);
                tx.oncomplete = () => {
                  db.close();
                  resolve();
                };
                tx.onerror = () => reject(tx.error ?? new Error('IDB delete failed'));
              };
            }),
          partialItem.id,
        );
        await pollUntil(async () => (await readDb(dashboard)).items.length === 3, 'partial item cleanup restores the item count');
        await linkedinPage.evaluate(() => document.querySelector('article[data-urn="urn:li:activity:7410000000000000004"]')?.remove());

        const emptyPost = linkedinPage.locator('article.feed-shared-update-v2').last();
        await pollUntil(() => emptyPost.evaluate((el) => Boolean(el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button'))), 'empty post capture action appears');
        await emptyPost.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        await pollUntil(
          () => emptyPost.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('[role="status"]')?.textContent?.includes('Nothing was saved.')),
          'empty capture shows failure feedback',
        );
        await pollUntil(async () => (await noticeKind()) === 'error', 'failed capture shows the error notice instead of a captured notice');
        assertEqual(await noticeText(), 'Could not save this post', 'failure notice does not falsely claim a capture');
        await sleep(250);
        assertEqual((await readDb(dashboard)).items.length, 3, 'empty capture does not create an item');

        // A post whose permalink cannot be resolved must still save its captured
        // content (the source URL is optional metadata, not a save precondition).
        await linkedinPage.evaluate(() => {
          const noUrl = document.createElement('article');
          noUrl.className = 'feed-shared-update-v2';
          noUrl.id = 'no-url-post';
          noUrl.innerHTML = `
            <div class="update-components-actor">
              <a class="update-components-actor__meta" href="https://www.linkedin.com/in/no-url-author/">
                <span class="update-components-actor__name">No URL Author</span>
              </a>
              <button type="button" class="post-menu" aria-label="Open control menu for post by No URL Author">…</button>
            </div>
            <div class="update-components-text">Post content still saves when its permalink cannot be resolved. <a href="https://example.org/no-url-resource">Resource</a></div>`;
          document.querySelector('main')?.append(noUrl);
        });
        const noUrlPost = linkedinPage.locator('#no-url-post');
        await pollUntil(
          () => noUrlPost.evaluate((el) => Boolean(el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button'))),
          'unresolvable-url post gets a save action',
        );
        await noUrlPost.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        await pollUntil(
          () =>
            noUrlPost.evaluate((el) =>
              el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('[role="status"]')?.textContent?.includes('Saved; missing: source URL.'),
            ),
          'unresolvable-url post saves and reports the missing source URL',
          { timeout: 9000 },
        );
        await pollUntil(async () => (await readDb(dashboard)).items.length === 4, 'post with unresolved URL is still persisted');
        let noUrlDb = await readDb(dashboard);
        const noUrlItem = noUrlDb.items.find((item) => item.text.includes('permalink cannot be resolved'));
        assert(noUrlItem, 'unresolvable-url post record exists');
        assertEqual(noUrlItem.url, '', 'unresolvable-url post stores no fabricated source URL');
        assertEqual(noUrlItem.author.name, 'No URL Author', 'unresolvable-url post keeps its author');

        // The owner can add the missing source URL later from the dashboard drawer.
        await dashboard.bringToFront();
        await dashboard.waitForFunction(() => document.querySelectorAll('.card').length === 4);
        await dashboard.locator('.card', { hasText: 'No URL Author' }).locator('.card-open').click();
        await dashboard.waitForSelector('#drawer-url');
        assertEqual(await dashboard.locator('#drawer-url').inputValue(), '', 'drawer starts with no source URL for a URL-less save');
        const manualUrl = 'https://www.linkedin.com/posts/no-url-author_manual-fix-activity-7410000000000000042-XyZ/';
        await dashboard.locator('#drawer-url').fill(manualUrl);
        await dashboard.waitForSelector('.drawer-savebar');
        await dashboard.locator('.drawer-savebar button', { hasText: 'Save changes' }).click();
        await dashboard.waitForSelector('.drawer-savebar', { state: 'detached' });
        await pollUntil(
          async () => {
            const item = (await readDb(dashboard)).items.find((entry) => entry.id === noUrlItem.id);
            return item?.url === manualUrl && item.postUrn === 'urn:li:activity:7410000000000000042';
          },
          'owner-added source URL persists and derives the activity URN',
          { timeout: 5000 },
        );
        await dashboard.keyboard.press('Escape');
        await dashboard.waitForSelector('.drawer', { state: 'detached' });

        await dashboard.evaluate(
          (itemId) =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open('postvault');
              request.onerror = () => reject(request.error ?? new Error('IDB open failed'));
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('items', 'readwrite');
                tx.objectStore('items').delete(itemId);
                tx.oncomplete = () => {
                  db.close();
                  resolve();
                };
                tx.onerror = () => reject(tx.error ?? new Error('IDB delete failed'));
              };
            }),
          noUrlItem.id,
        );
        await pollUntil(async () => (await readDb(dashboard)).items.length === 3, 'test cleanup restores the item count');
        await linkedinPage.evaluate(() => document.getElementById('no-url-post')?.remove());

      });

      await step('Live LinkedIn header/text-box extraction handles multiple posts and missing fields', async () => {
        await linkedinPage.evaluate(() => {
          const wrapper = document.createElement('div');
          wrapper.id = 'live-style-wrapper';
          wrapper.innerHTML = `
            <div class="live-post" data-live-post="1">
              <div class="dynamic-branch componentkey-abc123">
                <div data-sdui-anchor-id="feed-header-urn:li:activity:7541166864115298306-0"><a href="https://www.linkedin.com/in/diana-karyan/">Diana Karyan</a></div>
                <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7541166864115298306/" aria-label="Open control menu for post by Diana Karyan">…</button>
              </div>
              <div class="dynamic-body"><div><div><div data-testid="expandable-text-box">First line of Diana's post
1. Item one
2. Item two</div></div></div></div>
            </div>
            <div class="live-post" data-live-post="2">
              <div class="dynamic-branch">
                <div data-sdui-anchor-id="feed-header-urn:li:activity:7541166864115298307-0">Second Author</div>
                <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7541166864115298307/" aria-label="Open control menu for post by Second Author">…</button>
              </div>
              <div class="dynamic-body"><div><div data-testid="expandable-text-box">Second post long text that must stay with the second author.
It has multiple lines and belongs to activity 307 ...see more</div></div></div>
            </div>
            <div class="live-post" data-live-post="3">
              <div class="dynamic-branch">
                <div data-sdui-anchor-id="feed-header-urn:li:activity:7541166864115298308-0">No Text Author</div>
                <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7541166864115298308/" aria-label="Open control menu for post by No Text Author">…</button>
              </div>
              <div class="dynamic-body"><div>No expandable text box here</div></div>
            </div>
            <div class="live-post" data-live-post="4">
              <div class="dynamic-branch">
                <div data-sdui-anchor-id="feed-header-urn:li:activity:7541166864115298309-0"></div>
                <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7541166864115298309/" aria-label="Open control menu for post">…</button>
              </div>
              <div class="dynamic-body"><div data-testid="expandable-text-box">Text only post with no author in its header.</div></div>
            </div>
            <div class="live-post feed-shared-update-v2" data-live-post="5">
              <div class="update-components-actor">
                <a class="update-components-actor__meta" href="https://www.linkedin.com/in/permalink-author/">
                  <span class="update-components-actor__name">Permalink Author</span>
                </a>
                <button type="button" class="post-menu" aria-label="Open control menu for post by Permalink Author">…</button>
              </div>
              <div class="dynamic-body">
                <div><a href="https://www.linkedin.com/posts/permalink-author_live-permalink-activity-7541166864115298310-XyZ/?utm_source=share">View post</a></div>
                <div data-testid="expandable-text-box">Permalink-only live post with no header activity URN and a Join our webinar call to action.</div>
              </div>
            </div>`;
          document.querySelector('main')?.append(wrapper);
        });
        const livePosts = linkedinPage.locator('#live-style-wrapper .live-post');
        await pollUntil(async () => {
          const states = await livePosts.evaluateAll((els) => els.map((el) => Boolean(el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button'))));
          return states.length === 5 && states.every(Boolean);
        }, 'each live-style post gets its own save button');
        await pollUntil(async () => {
          // Each post owns exactly one action, and no action leaks into another post.
          const counts = await linkedinPage.evaluate(() => Array.from(document.querySelectorAll('#live-style-wrapper .live-post')).map((el) => el.querySelectorAll('[data-postvault-ui]').length));
          return counts.length === 5 && counts.every((count) => count === 1);
        }, 'live-style posts have no duplicate save actions');

        const secondLive = livePosts.nth(1);
        await secondLive.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        await pollUntil(async () => (await readDb(dashboard)).items.length === 4, 'live-style post is persisted locally');
        const db = await readDb(dashboard);
        const liveItem = db.items.find((item) => item.author.name === 'Second Author' && item.text.includes('Second post long text'));
        assert(liveItem, 'live-style post record exists');
        assertEqual(liveItem.author.name, 'Second Author', 'live-style extraction associates the header author');
        assert(liveItem.text.includes('Second post long text') && !liveItem.text.includes("Diana's post"), 'live-style extraction keeps text with its own post');
        assertEqual(liveItem.url, 'https://www.linkedin.com/feed/update/urn:li:activity:7541166864115298307/', 'live-style post resolves its real source URL');
        assertEqual(liveItem.postUrn ?? '', 'urn:li:activity:7541166864115298307', 'live-style post derives its activity URN');

        const permalinkLive = livePosts.nth(4);
        await permalinkLive.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        await pollUntil(async () => (await readDb(dashboard)).items.length === 5, 'permalink-only live post is persisted locally');
        const permalinkDb = await readDb(dashboard);
        const permalinkItem = permalinkDb.items.find((item) => item.author.name === 'Permalink Author');
        assert(permalinkItem, 'permalink-only live post record exists');
        assertEqual(permalinkItem.author.name, 'Permalink Author', 'permalink-only post keeps its author');
        assertEqual(permalinkItem.url, 'https://www.linkedin.com/posts/permalink-author_live-permalink-activity-7541166864115298310-XyZ/', 'permalink-only post resolves its card link as source URL');
        assertEqual(permalinkItem.postUrn ?? '', 'urn:li:activity:7541166864115298310', 'permalink-only post derives its activity URN');
        assert(
          Array.isArray(permalinkItem.categories) && permalinkItem.categories.includes('Event'),
          'live-style post with event wording is classified as Event',
        );
        await linkedinPage.evaluate(() => document.getElementById('live-style-wrapper')?.remove());
      });

      await step('Recent saves list caps at 10 newest posts and keeps newest-first order', async () => {
        await dashboard.bringToFront();
        await dashboard.evaluate(
          () =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open('postvault');
              request.onerror = () => reject(request.error ?? new Error('IDB open failed'));
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('items', 'readwrite');
                const store = tx.objectStore('items');
                const base = Date.now() + 60_000;
                for (let i = 1; i <= 7; i += 1) {
                  const savedAt = base - (7 - i) * 1000;
                  store.put({
                    id: `seeded-recent-${i}`,
                    kind: 'post',
                    source: 'linkedin',
                    url: `https://www.linkedin.com/feed/update/urn:li:activity:999000000000000000${i}/`,
                    postUrn: `urn:li:activity:999000000000000000${i}`,
                    author: { name: `Seeded Post ${i}` },
                    text: `Seeded recent save number ${i} for cap and ordering check.`,
                    savedAt,
                    createdAt: savedAt,
                    updatedAt: savedAt,
                    note: '',
                    comment: '',
                    manualTags: [],
                    autoTags: [],
                    aiTags: [],
                    dismissedTags: [],
                    hasScreenshot: false,
                    ocr: { status: 'skipped', text: '' },
                    ai: { status: 'idle' },
                  });
                }
                // Older item with hasScreenshot=true but no stored blob and an empty url:
                // exercises the missing-screenshot fallback and URN URL backfill.
                const missingShotAt = Date.now() - 86_400_000;
                store.put({
                  id: 'seeded-missing-shot',
                  kind: 'post',
                  source: 'linkedin',
                  url: '',
                  postUrn: 'urn:li:activity:9990000000000000099',
                  author: { name: 'Missing Shot Author' },
                  text: 'Seeded post with a missing screenshot blob and no stored URL.',
                  savedAt: missingShotAt,
                  createdAt: missingShotAt,
                  updatedAt: missingShotAt,
                  note: '',
                  comment: '',
                  manualTags: [],
                  autoTags: [],
                  aiTags: [],
                  dismissedTags: [],
                  hasScreenshot: true,
                  screenshot: { id: 'seeded-missing-shot', width: 800, height: 400, mime: 'image/jpeg', bytes: 1234, capturedAt: missingShotAt },
                  ocr: { status: 'skipped', text: '' },
                  ai: { status: 'idle' },
                });
                tx.oncomplete = () => {
                  db.close();
                  resolve();
                };
                tx.onerror = () => reject(tx.error ?? new Error('IDB write failed'));
              };
            }),
        );
        // Simulate the panel regaining focus so it reloads the enlarged local library.
        await sidepanel.evaluate("window.dispatchEvent(new Event('focus'))");
        const snapshot = await pollUntil(
          async () => {
            const state = await sidepanel.evaluate(`(() => {
              const rows = [...document.querySelectorAll('.sp-recent-row')];
              return {
                authors: rows.map((row) => row.querySelector('.sp-recent-author')?.textContent ?? ''),
                thumbs: rows.map((row) => row.querySelector('.sp-recent-thumb')?.getAttribute('data-has-screenshot') ?? ''),
                images: rows.map((row) => Boolean(row.querySelector('img[data-thumbnail]'))),
                excerpt: rows[0]?.querySelector('.sp-recent-excerpt')?.textContent ?? '',
                time: rows[0]?.querySelector('.sp-recent-time')?.textContent ?? '',
              };
            })()`);
            return state.authors.length === 10 && state.authors[0] === 'Seeded Post 7' ? state : null;
          },
          'recent saves list shows exactly the 10 newest posts',
          { timeout: 8000 },
        );
        assertEqual(
          snapshot.authors.join(','),
          [
            'Seeded Post 7',
            'Seeded Post 6',
            'Seeded Post 5',
            'Seeded Post 4',
            'Seeded Post 3',
            'Seeded Post 2',
            'Seeded Post 1',
            'Permalink Author',
            'Second Author',
            'Inline Capture Author',
          ].join(','),
          'the 10 newest posts, including older saved posts after the seeded batch, come first in order',
        );
        assert(!snapshot.authors.includes('Maya Chen') && !snapshot.authors.includes('Daniel Okafor'), 'older posts beyond the newest 10 are omitted');
        assert(snapshot.excerpt.includes('Seeded recent save number 7'), 'recent row shows the post excerpt');
        assert(snapshot.time.length > 0, 'recent row shows the relative save time');
        assert(snapshot.thumbs.slice(0, 7).every((value) => value === 'false') && snapshot.images.slice(0, 7).every((value) => value === false), 'rows without a screenshot show the indicator placeholder, not a broken image');
        await sidepanel.screenshot('e2e-sp-recent-cap.png');
      });

      await step('Dashboard shows a screenshot fallback and prominent original-post link when the blob or URL is missing', async () => {
        await dashboard.bringToFront();
        await dashboard.reload({ waitUntil: 'domcontentloaded' });
        await dashboard.waitForSelector('.dash');
        await dashboard.waitForFunction(() => !document.querySelector('.app-loading'), null, { timeout: 10_000 });
        await dashboard.locator('.search-input').fill('Missing Shot Author');
        const card = dashboard.locator('.card', { hasText: 'Missing Shot Author' });
        await card.waitFor();
        const missing = card.locator('.card-shot-missing');
        await missing.waitFor();
        assert((await missing.innerText()).includes('Screenshot unavailable'), 'card shows a screenshot fallback instead of an endless skeleton');
        assertEqual(await card.locator('.card-shot .skeleton').count(), 0, 'card does not keep a loading skeleton for a missing blob');
        const expectedUrl = 'https://www.linkedin.com/feed/update/urn:li:activity:9990000000000000099/';
        const original = card.locator('.card-original');
        assertEqual(await original.count(), 1, 'card exposes a visible Open original post button');
        assertEqual(await original.getAttribute('href'), expectedUrl, 'card original-post link is backfilled from the post URN');
        await card.locator('.card-open').click();
        await dashboard.waitForSelector('.drawer');
        await dashboard.locator('.drawer-shot-missing').waitFor();
        assert((await dashboard.locator('.drawer-shot-missing').innerText()).includes('Screenshot unavailable'), 'drawer shows a screenshot fallback with an Add image action');
        assertEqual(await dashboard.locator('.drawer-original').getAttribute('href'), expectedUrl, 'drawer exposes the backfilled Open original post button');
        assertEqual(await dashboard.locator('.drawer a.drawer-source-link').getAttribute('href'), expectedUrl, 'drawer source row links to the original post');
        await dashboard.keyboard.press('Escape');
        await dashboard.waitForSelector('.drawer', { state: 'detached' });
        await dashboard.locator('.search-input').fill('');
      });

      await step('Tall post capture stitches full height, hides the sticky bar, restores scroll and downscales', async () => {
        await linkedinPage.bringToFront();
        await linkedinPage.evaluate(() => {
          const post = document.createElement('article');
          post.id = 'tall-post';
          post.className = 'feed-shared-update-v2';
          post.setAttribute('data-urn', 'urn:li:activity:7410000000000000099');
          post.style.cssText =
            'display:block;width:980px;height:2300px;padding:24px;box-sizing:border-box;border:1px solid #d0d0d0;' +
            'background:linear-gradient(to bottom,#b91c1c 0,#b91c1c 300px,#ffffff 300px,#ffffff 2000px,#1d4ed8 2000px,#1d4ed8 100%);';
          post.innerHTML = `
            <div class="update-components-actor">
              <a class="update-components-actor__meta" href="https://www.linkedin.com/in/tall-post-author/">
                <span class="update-components-actor__name">Tall Post Author</span>
                <span class="update-components-actor__description">Long-form writer</span>
              </a>
              <button type="button" class="post-menu" data-copy-url="https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000099/" aria-label="Open control menu for post by Tall Post Author">…</button>
            </div>
            <div data-testid="expandable-text-box" class="update-components-text">A long post whose full height must be stitched into one screenshot.</div>`;
          document.querySelector('main')?.append(post);
        });
        const tall = linkedinPage.locator('#tall-post');
        await pollUntil(
          () => tall.evaluate((el) => Boolean(el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button'))),
          'tall post gets an inline save button',
        );
        await linkedinPage.evaluate(() => {
          window.__pvHeaderHidden = false;
          const header = document.querySelector('header');
          const observer = new MutationObserver(() => {
            if (header && getComputedStyle(header).visibility === 'hidden') window.__pvHeaderHidden = true;
          });
          observer.observe(header, { attributes: true, attributeFilter: ['style', 'class'] });
          window.__pvHeaderObserver = observer;
        });
        await tall.scrollIntoViewIfNeeded();
        await linkedinPage.evaluate(() => window.scrollBy(0, 140));
        const beforeScroll = await linkedinPage.evaluate(() => window.scrollY);
        await tall.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.click());
        const savingText = await tall.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('button')?.textContent ?? '');
        assertEqual(savingText, 'Saving…', 'inline button shows Saving… while the tall post is stitched');
        await pollUntil(
          () => tall.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('[role="status"]')?.textContent?.includes('Saved')),
          'tall post save reports success',
          { timeout: 25_000 },
        );
        const tallStatus = await tall.evaluate((el) => el.querySelector('[data-postvault-ui]')?.shadowRoot?.querySelector('[role="status"]')?.textContent ?? '');
        assert(!/Screenshot unavailable/i.test(tallStatus), `tall post save does not report a missing screenshot (${tallStatus})`);
        const headerState = await linkedinPage.evaluate(() => {
          window.__pvHeaderObserver?.disconnect();
          return {
            hiddenObserved: Boolean(window.__pvHeaderHidden),
            visibility: getComputedStyle(document.querySelector('header')).visibility,
          };
        });
        assert(headerState.hiddenObserved, 'sticky top bar was hidden during stitched capture');
        assertEqual(headerState.visibility, 'visible', 'sticky top bar is restored after capture');
        const afterScroll = await linkedinPage.evaluate(() => window.scrollY);
        assert(Math.abs(afterScroll - beforeScroll) <= 2, `original scroll position restored (${beforeScroll} -> ${afterScroll})`);

        const saved = await pollUntil(
          async () => {
            const db = await readDb(dashboard);
            return db.items.some((item) => item.author.name === 'Tall Post Author') ? db : null;
          },
          'tall post item persisted',
          { timeout: 10_000 },
        );
        const tallItem = saved.items.find((item) => item.author.name === 'Tall Post Author');
        assertEqual(tallItem.author.name, 'Tall Post Author', 'tall post author captured');
        assert(tallItem.hasScreenshot && tallItem.screenshot, 'tall post has a stitched screenshot');
        assertEqual(tallItem.screenshot.width, 800, 'stitched screenshot downscaled to 800px wide');
        const expectedHeight = Math.round((2300 * 800) / 980);
        assert(Math.abs(tallItem.screenshot.height - expectedHeight) <= 3, `stitched screenshot covers the full post height (${tallItem.screenshot.height} vs ${expectedHeight})`);
        assertEqual(tallItem.screenshot.mime, 'image/jpeg', 'stitched screenshot stored as JPEG');
        assert(tallItem.screenshot.bytes > 2000 && tallItem.screenshot.bytes < 800_000, `low-quality JPEG stays compact (${tallItem.screenshot.bytes} bytes)`);
        const colors = await dashboard.evaluate(
          (id) =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open('postvault');
              request.onerror = () => reject(request.error);
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('screenshots', 'readonly');
                const get = tx.objectStore('screenshots').get(id);
                tx.oncomplete = async () => {
                  try {
                    const blob = get.result?.blob;
                    const bitmap = await createImageBitmap(blob);
                    const canvas = document.createElement('canvas');
                    canvas.width = bitmap.width;
                    canvas.height = bitmap.height;
                    const context = canvas.getContext('2d');
                    context.drawImage(bitmap, 0, 0);
                    const read = (x, y) => {
                      const [r, g, b] = context.getImageData(x, y, 1, 1).data;
                      return { r, g, b };
                    };
                    const result = {
                      top: read(Math.round(bitmap.width / 2), 30),
                      bottom: read(Math.round(bitmap.width / 2), bitmap.height - 30),
                    };
                    bitmap.close();
                    db.close();
                    resolve(result);
                  } catch (error) {
                    reject(error);
                  }
                };
                tx.onerror = () => reject(tx.error ?? new Error('IDB screenshot read failed'));
              };
            }),
          tallItem.id,
        );
        assert(colors.top.r > colors.top.b + 40, `top of stitched image shows the post top (${JSON.stringify(colors.top)})`);
        assert(colors.bottom.b > colors.bottom.r + 40, `bottom of stitched image shows the post bottom (${JSON.stringify(colors.bottom)})`);
        globalThis.__tallId = tallItem.id;
        await linkedinPage.evaluate(() => document.getElementById('tall-post')?.remove());
      });

      await step('Dark mode toggles from the sidebar and side panel, persists, syncs and loads without a flash', async () => {
        await dashboard.bringToFront();
        if (await dashboard.locator('.drawer').count()) {
          await dashboard.keyboard.press('Escape');
          await dashboard.waitForSelector('.drawer', { state: 'detached' });
        }
        assertEqual(await dashboard.evaluate(() => document.documentElement.dataset.theme ?? 'light'), 'light', 'dashboard defaults to light');
        const lightBg = await dashboard.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assertEqual(
          await dashboard.evaluate(() => document.querySelector('.sidebar-footer [data-theme-toggle]')?.getAttribute('aria-label') ?? ''),
          'Switch to dark mode',
          'theme icon lives in the sidebar footer and is labelled for light mode',
        );
        assertEqual(
          await dashboard.evaluate(() => document.querySelectorAll('.sidebar-footer [data-theme-toggle]').length),
          1,
          'sidebar shows one small theme icon in its footer',
        );
        assertEqual(await linkedinPage.evaluate(() => document.documentElement.dataset.theme ?? ''), '', 'LinkedIn page is untouched by the theme setting');

        await dashboard.locator('.sidebar-footer [data-theme-toggle]').click();
        await pollUntil(() => dashboard.evaluate(() => document.documentElement.dataset.theme === 'dark'), 'dashboard switches to dark');
        const darkBg = await dashboard.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assert(darkBg !== lightBg, `dashboard palette changes in dark mode (${lightBg} -> ${darkBg})`);
        assert(await dashboard.evaluate(() => localStorage.getItem('postvault.theme') === 'dark'), 'theme mirror stored for no-flash loads');
        assertEqual(await swCall("chrome.storage.local.get('postvault.theme').then((value) => value['postvault.theme'])"), 'dark', 'shared storage records the dark theme');

        await sidepanel.waitFor("document.documentElement.dataset.theme === 'dark'", 'side panel syncs the dark theme live');
        await sidepanel.waitFor(
          "document.querySelector('.sp-top [data-theme-toggle]')?.getAttribute('aria-pressed') === 'true'",
          'side panel header toggle reflects the dark state',
        );
        await sidepanel.waitFor(
          "document.querySelector('.sp-top [data-theme-toggle]')?.getAttribute('aria-label') === 'Switch to light mode'",
          'side panel toggle label offers light mode',
        );
        await sidepanel.screenshot('e2e-sp-dark.png');

        await dashboard.reload({ waitUntil: 'domcontentloaded' });
        const reloadedTheme = await dashboard.evaluate(() => ({
          theme: document.documentElement.dataset.theme ?? 'light',
          colorScheme: getComputedStyle(document.documentElement).colorScheme,
        }));
        assertEqual(reloadedTheme.theme, 'dark', 'dark theme is applied during initial load without a light flash');
        assert(reloadedTheme.colorScheme === 'dark', 'dark color-scheme is set during initial load');
        await dashboard.waitForSelector('.dash');
        await dashboard.waitForFunction(() => !document.querySelector('.app-loading'), null, { timeout: 10_000 });
        await dashboard.waitForSelector('.card');
        await dashboard.screenshot({ path: path.join(SHOTS_DIR, 'e2e-dashboard-dark.png') });

        await sidepanel.evaluate("document.querySelector('.sp-top [data-theme-toggle]')?.click()");
        await sidepanel.waitFor("(document.documentElement.dataset.theme ?? 'light') === 'light'", 'side panel returns to light', 8000);
        await pollUntil(
          () => dashboard.evaluate(() => (document.documentElement.dataset.theme ?? 'light') === 'light'),
          'dashboard syncs back to light live',
        );
        assert(await dashboard.evaluate(() => (localStorage.getItem('postvault.theme') ?? 'light') === 'light'), 'theme mirror updated to light');
        assertEqual(await swCall("chrome.storage.local.get('postvault.theme').then((value) => value['postvault.theme'])"), 'light', 'shared storage records the light theme');
        assertEqual(await dashboard.evaluate(() => getComputedStyle(document.body).backgroundColor), lightBg, 'dashboard returns to its light palette');
        await sidepanel.waitFor(
          "document.querySelector('.sp-top [data-theme-toggle]')?.getAttribute('aria-label') === 'Switch to dark mode'",
          'side panel toggle label returns to dark-mode offer',
        );
      });

      await step('Side panel remains connected without errors', async () => {
        await linkedinPage.bringToFront();
        await sidepanel.waitFor("document.body.innerText.includes('Connected to LinkedIn.')", 'sidepanel still connected');
        const finalText = await sidepanel.text();
        assert(!/Visible on this page|Rescan this page|Saved to your vault/i.test(finalText), 'sidepanel shows only the compact connected launcher');
        await sidepanel.screenshot('e2e-sp-final.png');
      });

      await step('Fallback selected-text save works without LinkedIn selectors and records URL only on post pages', async () => {
        const feedResult = await dashboard.evaluate(async () => {
          return chrome.runtime.sendMessage({
            type: 'SAVE_SELECTION_FALLBACK',
            text: 'Selected fallback insight from feed with no selectors.',
            pageUrl: 'https://www.linkedin.com/feed/?trk=home',
          });
        });
        assert(feedResult?.ok === true && Boolean(feedResult?.id), `feed selection fallback saves (${JSON.stringify(feedResult)})`);
        assert(feedResult.missingFields?.includes('source URL'), 'feed selection fallback marks source URL missing');
        const feedItem = await swCall(`(async () => {
          const db = await new Promise((res, rej) => { const r = indexedDB.open('postvault'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
          return await new Promise((res, rej) => { const r = db.transaction('items').objectStore('items').get(${JSON.stringify(feedResult.id)}); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        })()`);
        assertEqual(feedItem?.text, 'Selected fallback insight from feed with no selectors.', 'feed selection text stored');
        assertEqual(feedItem?.url, '', 'feed page address is not stored as source URL');

        const postResult = await dashboard.evaluate(async () => {
          return chrome.runtime.sendMessage({
            type: 'SAVE_SELECTION_FALLBACK',
            text: 'Selected fallback insight from direct post page.',
            pageUrl: 'https://www.linkedin.com/posts/fallback_note-activity-7499999999999999991-XyZ/?utm=1',
          });
        });
        assert(postResult?.ok === true && Boolean(postResult?.id), `post-page selection fallback saves (${JSON.stringify(postResult)})`);
        const postItem = await swCall(`(async () => {
          const db = await new Promise((res, rej) => { const r = indexedDB.open('postvault'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
          return await new Promise((res, rej) => { const r = db.transaction('items').objectStore('items').get(${JSON.stringify(postResult.id)}); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        })()`);
        assertEqual(postItem?.url, 'https://www.linkedin.com/posts/fallback_note-activity-7499999999999999991-XyZ/', 'post-page address is stored as canonical source URL');
        assertEqual(postItem?.postUrn, 'urn:li:activity:7499999999999999991', 'post-page URN derived');
      });

      await step('No page errors or unexpected external network requests occurred', async () => {
        assertEqual(pageErrors.length, 0, `no page errors (${pageErrors.join(' ; ')})`);
        assertEqual(networkRequests.length, 0, `no external network requests (${networkRequests.join(' ; ')})`);
      });
    };

    let failed = false;
    try {
      await run();
    } catch (error) {
      failed = true;
      console.error(`\n${error?.stack || error}\n`);
      // Capture whatever is available for debugging.
      try {
        if (dashboard && !dashboard.isClosed()) await dashboard.screenshot({ path: path.join(SHOTS_DIR, 'e2e-failure-dashboard.png') });
      } catch {
        // ignore
      }
      try {
        if (linkedinPage && !linkedinPage.isClosed()) await linkedinPage.screenshot({ path: path.join(SHOTS_DIR, 'e2e-failure-linkedin.png') });
      } catch {
        // ignore
      }
      try {
        if (sidepanelSession) {
          const shot = await raw.send('Page.captureScreenshot', { format: 'png' }, sidepanelSession);
          await writeFile(path.join(SHOTS_DIR, 'e2e-failure-sidepanel.png'), Buffer.from(shot.data, 'base64'));
        }
      } catch {
        // ignore
      }
      try {
        if (sidepanelSession) {
          const text = await evaluateIn(raw, sidepanelSession, 'document.body.innerText').catch(() => '');
          console.error('Side panel text at failure:\n' + String(text).slice(0, 1200));
        }
      } catch {
        // ignore
      }
      if (pageErrors.length) console.error('Page errors so far:\n  ' + pageErrors.join('\n  '));
      if (networkRequests.length) console.error('External requests so far:\n  ' + networkRequests.join('\n  '));
    }

    console.log(`\n${passed.length} steps passed${failed ? ' (with failures)' : ''}.`);
    if (failed) {
      if (chromeStderr) console.error('\nChrome stderr (tail):\n' + chromeStderr.slice(-1200));
      process.exitCode = 1;
    }
  } finally {
    try {
      await browser?.close();
    } catch {
      // ignore
    }
    try {
      raw?.ws?.close();
    } catch {
      // ignore
    }
    try {
      chrome.kill('SIGTERM');
    } catch {
      // ignore
    }
    await sleep(350);
    await rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
