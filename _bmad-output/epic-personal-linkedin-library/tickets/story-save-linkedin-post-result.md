---
title: "Save a LinkedIn post from its on-post action"
ticket: "1"
status: built
interactive: false
review: "medium"
baseline_revision: "NO_VCS"
---

# Build result — Save a LinkedIn post from its on-post action

> **Later note (2026-12-25):** This file records the earlier Story 1 snapshot. The side-panel save flow mentioned below was subsequently removed; the inline **Save to PostVault** button is now the primary per-post action and also captures a post-scoped screenshot (Story 3). Current test counts are 105 unit tests and 21 E2E steps. Line references and test counts below are historical.

Implemented Story 1 only. The existing side-panel save flow remains available. The inline capture stores post details and direct links in local IndexedDB; it does not enqueue the optional external AI pipeline. Partial captures preserve available values and report missing fields next to the action. Captures with no text, source URL, author, or outbound link are rejected.

## Verification & AC Proof

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
| --- | --- | --- | --- |
| REQ-01 | `src/content.ts:431-539`; dynamic action sync observes new feed cards | `npm run test:e2e` (step 17) | `PASS` — action appeared on a post added after initial page load and saved it. |
| REQ-02 | `src/content.ts:212-231,464-475` | `npm run test:e2e` (step 17) | `PASS` — saved record retained the full visible fixture text, including its expanded-details text. A live LinkedIn expand interaction is `NOT VERIFIED`. |
| REQ-03 | `src/content.ts:234-249`; `src/background.ts:421-425` | `npm run test:e2e` (step 17) | `PASS` — saved the canonical activity permalink. Missing URL remains empty and is reported rather than substituting the feed URL. |
| REQ-04 | `src/content.ts:152-210`; `src/background.ts:427-429` | `npm run test:e2e` (step 17) | `PASS` — saved the available author name and excluded the actor-profile link from outbound links. |
| REQ-05 | `src/content.ts:251-283`; `src/lib/items.ts:41-73,99-115` | `npm test`; `npm run test:e2e` (step 17) | `PASS` — persisted two direct HTTP(S) links; unit coverage rejects non-HTTP(S), duplicates, and the post's own permalink. No destinations are crawled. |
| REQ-06 | `src/background.ts:432-450`; `src/lib/db.ts:68-75`; `src/dashboard/components/DetailDrawer.tsx:423-450` | `npm run test:e2e` (step 17) | `PASS` — record and links persisted in IndexedDB, appeared in the dashboard, and remained available after dashboard reload. |
| REQ-07 | `src/lib/items.ts:23-39`; `src/background.ts:439-442`; `src/content.ts:494-500` | `npm run test:e2e` (step 17) | `PASS` — partial capture kept its source URL and displayed missing post text, author, and outbound links beside the action. |
| REQ-08 | `src/background.ts:439-442` | `npm run test:e2e` (step 17) | `PASS` — zero-data capture showed failure feedback and created no record. |
| INV-01 | `src/background.ts:432-450`; `src/lib/db.ts:68-75` | `npm run test:e2e` (steps 17, 19) | `PASS` — inline capture writes to local IndexedDB; E2E observed no unexpected external requests. |
| INV-03 | `src/manifest.json:41-50`; `src/background.ts:412-415`; `src/content.ts:460-475` | `npm run test:e2e` (steps 17, 19) | `PASS` in the mock feed — capture is limited to the current LinkedIn DOM and performs no LinkedIn social action. Real-session boundaries are `NOT VERIFIED`. |
| OKR-1 | Real LinkedIn-to-dashboard walkthrough | `npm run test:e2e` (mock LinkedIn fixture only) | `NOT VERIFIED` — owner-run walkthrough in authenticated Chrome on current LinkedIn is still required. |

## Verification Runs

- `npm test` — exit 0; 6 test files passed, 96 tests passed.
- `npm run typecheck` — exit 0.
- `npm run build` — exit 0; extension built in `dist/`.
- `node --check tests/e2e.mjs` — exit 0.
- `npm run test:e2e` — exit 0; all 19 steps passed, including existing side-panel save behavior, dynamic inline capture, partial/empty feedback, IndexedDB persistence, dashboard reload, and no page errors or unexpected external requests.

## Ruling

- When the post permalink is unavailable, store an empty source URL and report it as missing instead of substituting the current feed URL. This avoids presenting a feed link as a post permalink; the saved item then has no LinkedIn open target.

## Review

Selected level: medium. The parent completed an independent integrated review. It found and fixed the screenshot-backup consistency issue in Story 2; it also recorded a separate task due-date stat mismatch outside this first-version scope. There is no pre-change VCS diff because the repository has no initial commit (`baseline_revision: NO_VCS`).

## Later verification — version `0.1.6` / `postvault-fix-v2` Step 1 (2026-12-27)

> This section updates the Story 1 receipt for the v2 work. The earlier snapshot above remains historical.

| ID | Result | Evidence / status |
| --- | --- | --- |
| REQ-03, REQ-07 | Automated pass | Save-first capture and `missing: source URL` feedback verified by E2E; source URL is never constructed. |
| REQ-22 | Automated pass (`0.1.18`; earlier live pass `0.1.6`) | Click captures available fields before menu interaction, resolves any real URL inside the gesture before the screenshot (bounded 1.8s), and still saves with `missing: source URL` on failure. E2E step 04 now asserts complete save + resolved URL; owner confirmed earlier save-first build live in `0.1.6`, live check of the new pre-screenshot timing pending. |
| REQ-23 | Automated pass | Drawer `#drawer-url` edits and persists a valid http(s) source URL; invalid input is rejected; unit tests cover normalization. |
| REQ-24 | Automated pass | Unit tests prove two URL-less posts with different author/text do not collide; same author + text matches. |
| REQ-25, REQ-26 | Automated pass (`0.1.7`) | Build `0.1.7` adds `Save selection to PostVault` right-click menu (`contextMenus` permission) and `eligibleFallbackPageUrl` (`/posts/` and `/feed/update/` only); unit + E2E pass. |
| REQ-27, REQ-28 | Automated pass; **live pass** (`0.1.9`) | Build `0.1.9` (`2b7261e`) isolates LinkedIn selectors/page reading in `src/linkedin/adapter.ts`, moves selector-free save client to `src/linkedin/save.ts`, fixes direct `/posts/...` pages, and logs failing step names without post text. Verified live in Chrome. |
| REQ-29, REQ-30 | Automated pass (`0.1.18`; earlier live pass `0.1.10`) | Build `0.1.10` (`f223dd2`) restored post-save URL enrichment and clickable drawer Source URL (verified live on feed and direct `/posts/...` page). Build `0.1.18` moves resolution inside the click gesture before the stitched screenshot (1.8s bound, re-find live card, `console.info` on skipped steps) with post-save enrichment as fallback; main E2E expects real resolved URLs and typed `missing` only when truly absent. Owner live check pending. |
| REQ-31 | Unverified / not built | Sanitized real-markup fixtures are `postvault-fix-v2` Step 5 and require owner-provided HTML. |

## NOT VERIFIED

- Authenticated, live LinkedIn DOM behavior and the owner-run Chrome walkthrough (OKR-1).
- `postvault-fix-v2` Step 5: sanitized real-markup fixtures are not built and require owner-provided HTML.
- Owner live Chrome check of the `0.1.18` pre-screenshot URL resolution timing and detached author enrichment; earlier Steps 1–4 live checks/automated passes are recorded above.
- LinkedIn's current expanded-post UI variants beyond the representative visible-text fixture.
