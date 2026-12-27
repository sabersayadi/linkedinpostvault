---
title: "Capture a screenshot of the selected LinkedIn post"
ticket: "3"
status: built
interactive: false
baseline_revision: "9b0b154 plus uncommitted 0.1.1 working tree"
---

# Build result — Capture a screenshot of the selected LinkedIn post

Implemented Story 3 on the same inline **Save to PostVault** button. The content script reports the post's visible bounds, hides its own control during capture, and sends the structured post fields. The background worker captures the active tab with `chrome.tabs.captureVisibleTab`, crops to the reported bounds with `createImageBitmap` + `OffscreenCanvas`, stores the item and screenshot blob atomically, and queues local OCR. A screenshot failure leaves text, author, source URL, links, and categories saved and reports that the screenshot was unavailable.

## Verification & AC Proof

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
| --- | --- | --- | --- |
| REQ-14 — Post-scoped screenshot | `src/content.ts` capture geometry; `src/background.ts` `captureCroppedScreenshot` | `npm run test:e2e` | PASS in the two-post fixture: stored crops match each post's own bounds (for example 620x458 and 620x181), not the full feed. |
| REQ-15 — Local screenshot association | `src/background.ts` inline save path; `src/lib/db.ts` `saveItemWithScreenshot`; `src/dashboard/components/DetailDrawer.tsx` | `npm run test:e2e` | PASS — screenshot metadata and blob are stored under the saved item's ID and render in the dashboard drawer and lightbox. |
| REQ-16 — Screenshot fallback | `src/background.ts` catch path; `src/content.ts` status handling | `npm run test:e2e` | PASS — screenshot failure still persists structured fields and reports `Screenshot unavailable.` |
| INV-01 — Local-first storage | `src/lib/db.ts`; `tests/e2e.mjs` IndexedDB checks | `npm test`; `npm run test:e2e` | PASS — item and image are stored locally; E2E observed no unexpected external requests. |
| INV-03 — LinkedIn boundaries | `src/content.ts`; `src/manifest.json` host permissions | `npm run test:e2e` | PASS in the mock feed — no LinkedIn social action is performed. Live-session boundary confirmed by the owner's report that the inline fix worked after reload. |

## Verification Runs

- `npm run typecheck` — passed.
- `npm test -- --run` — 7 files, 105 tests passed.
- `npm run build` — passed; `dist/manifest.json` version synced to `0.1.1`.
- `npm run test:e2e` — all 21 steps passed, including cropped screenshot storage for two posts, OCR queueing, dashboard screenshot display/lightbox, and graceful failures.

## NOT VERIFIED

- A broad matrix of real LinkedIn post layouts and unusual media cards beyond the owner-confirmed inline save and representative live-style fixtures.
