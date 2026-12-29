---
title: "See recent saves and capture confirmation"
ticket: "5"
status: built
interactive: false
baseline_revision: "9b0b154 plus uncommitted 0.1.1/0.1.2 working tree"
---

# Build result — See recent saves and capture confirmation

Implemented Story 5 on top of the built inline capture flow. The side panel now reads the local IndexedDB library and shows up to 10 recent saves newest-first, each row with author, short excerpt, relative save time, and a low-resolution screenshot thumbnail (small JPEG data URL) when the post has a screenshot, falling back to a placeholder icon when it does not. Clicking a row opens `dashboard.html?item=<id>` with the dashboard drawer open. The page helper shows a transient top-right shadow-DOM notice after an inline save: `Post by "<author>" was captured` or neutral `Post captured`, `Post by "<author>" was already saved` for duplicates, and an error notice on failure; it auto-dismisses after about 3 seconds and never appears in the cropped post screenshot.

## Verification & AC Proof

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
| --- | --- | --- | --- |
| REQ-17 — Recent saves list | `src/sidepanel/App.tsx` `RecentSaves`; `src/lib/recent.ts`; `src/lib/thumbnails.ts` | `npm test -- --run`; `npm run test:e2e` | PASS — 4 unit tests cover cap, ordering, excerpts and author fallback; E2E asserts empty state, live refresh with Maya Chen thumbnail (`data:image/jpeg` ≤112px), click-through to the dashboard drawer, and 12 seeded items capping at the 10 newest in order with placeholder icons for missing screenshots. |
| REQ-18 — Capture confirmation notice | `src/content.ts` `showCaptureNotice` / `hideCaptureNotice` | `npm run test:e2e` | PASS — E2E asserts `Post by "Maya Chen" was captured`, duplicate `Post by "Maya Chen" was already saved`, neutral `Post captured` when no author is available, error notice (`Could not save this post`) on failure with no false captured notice, and auto-dismiss. |
| INV-01 — Local-first storage | `src/lib/db.ts`; thumbnail generation reads local screenshot blobs | `npm test`; `npm run test:e2e` | PASS — everything reads/writes local IndexedDB; E2E observed no unexpected external requests. |

## Verification Runs

- `npm run typecheck` — passed.
- `npm test -- --run` — 8 files, 109 tests passed (including `tests/unit/recent.test.ts` and version sync).
- `npm run build` — passed; `dist/manifest.json` version synced to `0.1.2`.
- `npm run test:e2e` — all 24 steps passed (real Chrome, real extension, side panel via CDP).

## NOT VERIFIED

- Owner-run real LinkedIn walkthrough of the side-panel recent list and top-right notice wording/timing in the authenticated Chrome session.

## Later update — version `0.1.18` (2026-12-29)

- Recent saves now merges saved posts and saved profile PDF snapshots newest-first (cap 10), marks profile rows with a `Profile PDF` badge, opens profile rows in the dashboard Profiles view, and live-refreshes on profile snapshot changes (REQ-22). Verified by `tests/e2e-profile.mjs` (16/16 including REQ-22 side-panel rows) and combined recent-save unit tests.
