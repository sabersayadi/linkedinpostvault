---
title: "Complete post screenshots, notice timing, and dark mode"
ticket: "6"
status: built
interactive: false
baseline_revision: "9b0b154 plus uncommitted 0.1.1/0.1.2/0.1.3 working tree"
---

# Build result — Complete post screenshots, notice timing, and dark mode

Implemented the 0.1.3 batch on top of the inline capture and Story 5 flows.

- **Complete stitched screenshots:** `src/content.ts` now orchestrates the post screenshot. The inline button switches to `Saving…`, hides its own control, scrolls the post top into view below LinkedIn's sticky top bar, hides top fixed/sticky bars temporarily, and captures consecutive viewport segments through a new `CAPTURE_VISIBLE_TAB` background message (Chrome rate-limit spaced, background retries quota errors). Segments overlap via scroll anchors and are drawn as contiguous slices onto a canvas, capped at four viewport heights (`src/lib/screenshot.ts`), then downscaled to at most 800px wide and encoded as JPEG quality 0.68. Scroll position, sticky bars, and button visibility are restored in `finally`. If a segment fails or the page clamps, the segments already captured are still sent; if nothing can be stitched, the existing background visible-bounds crop remains the fallback. The background accepts the stitched JPEG through `SAVE_POST_FROM_PAGE`, validates/decodes it, stores it atomically with the item, and queues OCR.
- **Notice timing:** `src/content.ts` keeps the capture notice visible for 2000ms and fades it out over 250ms (base transition 0.25s, faster 0.12s entrance). Shadow notice colors and placement are unchanged.
- **Dark mode:** added shared theme tokens and a `:root[data-theme="dark"]` palette in `src/styles/shared.css`; tokenized hard-coded light colors in `src/dashboard/dashboard.css` and `src/sidepanel/sidepanel.css`; added `src/lib/theme.ts` and `src/ui/useTheme.ts` backed by `chrome.storage.local` with a localStorage mirror; added `src/static/theme-init.js` loaded in the `<head>` of both HTML pages for no-flash first paint; added sun/moon icons in `src/ui/Icon.tsx`, a small icon in the dashboard sidebar footer, and a matching icon in the side-panel header. LinkedIn pages are untouched and the capture notice remains a dark toast.

## Verification & AC Proof

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
| --- | --- | --- | --- |
| REQ-19 — Tall post stitch | `src/content.ts` `captureFullPostScreenshot`, `src/lib/screenshot.ts`; `src/background.ts` `CAPTURE_VISIBLE_TAB` / stitched payload handling | `npm test -- --run`; `npm run test:e2e` | PASS — 3 unit tests cover four-viewport cap, overlap offsets, and 800px JPEG sizing. E2E saves a 980×2300 post: button shows `Saving…`, stitched screenshot is 800px wide JPEG with expected full height and compact bytes, decoded top pixels are red and bottom pixels blue (both ends included). |
| REQ-19 — Sticky bar and scroll restore | `src/content.ts` `findStickyTopBars`, `hideStickyTopBars`, `scrollCaptureBy` and `finally` restoration | `npm run test:e2e` | PASS — E2E observes the sticky header visibility hidden during capture, visible afterward, and scroll position restored within 2px. |
| REQ-19 — Graceful fallback | `src/content.ts` partial segment return + background `captureCroppedScreenshot` fallback; validation in `parseCaptureImage` | code path + typecheck/build | Implemented; partial segments are sent if a later segment fails, background falls back to visible-bounds crop when no usable stitched image arrives, and structured data still saves if screenshot capture fails. |
| REQ-20 — Notice timing | `src/content.ts` `NOTICE_VISIBLE_MS = 2000`, `NOTICE_FADE_MS = 250`, notice transition | `npm run test:e2e` | PASS — duplicate notice still visible at 1.4s and clears within the measured 1.95–3.2s window (~2.25s expected with polling). |
| REQ-21 — Toggle, persistence, sync | `src/lib/theme.ts`, `src/ui/useTheme.ts`, `Sidebar.tsx`, `sidepanel/App.tsx`, `theme-init.js`, HTML pages | `npm test -- --run`; `npm run test:e2e` | PASS — 5 theme unit tests cover defaults, labels, DOM apply/read, mirror, and chrome.storage.local; E2E asserts default light, sidebar-footer/header icons (no labelled row needed), dark palette switch, shared storage/mirror values, side-panel live sync, and toggle back with dashboard live sync. |
| REQ-21 — No flash | `src/static/theme-init.js` loaded before stylesheet in both HTML heads | `npm run test:e2e` | PASS — after reload with dark stored, `data-theme="dark"` and dark color-scheme are present at DOMContentLoaded. LinkedIn has no theme attribute. |
| INV-01 — Local-first storage | `chrome.storage.local`, localStorage mirror, IndexedDB unchanged | `npm test -- --run`; `npm run test:e2e` | PASS — no unexpected external network requests or page errors; existing storage/data model preserved. |

## Verification Runs

- `npm run typecheck` — passed.
- `npm test -- --run` — 10 files, 117 tests passed (including `tests/unit/screenshot.test.ts`, `tests/unit/theme.test.ts`, and version sync).
- `npm run build` — passed; `dist/manifest.json` version synced to `0.1.3`.
- `npm run test:e2e` — all 26 steps passed (real Chrome, real extension, side panel via CDP), including the tall-post stitch and dark-mode steps.

## Review

- Visual check of dark-mode E2E screenshots (`/tmp/opencode/shots/e2e-dashboard-dark.png`, `e2e-sp-dark.png`) showed readable dark dashboard/sidebar/side-panel palettes and the sun toggle icon in both locations.
- An earlier E2E run caught and fixed an MV3 CSP violation from an inline theme script; the theme init is now a classic external `theme-init.js`.

## NOT VERIFIED

- Owner-run real LinkedIn walkthrough of version 0.1.3 in the authenticated Chrome session (tall real posts, notice timing, and theme toggle).
