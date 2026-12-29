---
title: "Categorize and find saved posts"
ticket: "2"
status: built
interactive: false
review: "medium"
baseline_revision: "NO_VCS"
---

# Build result — Categorize and find saved posts

> **Later note (2026-12-25):** This file records the earlier Story 2 snapshot. Current test counts are 105 unit tests and 21 E2E steps, and the side-panel scanner/save flow was removed. Line references and test counts below are historical.

Implemented Story 2 using the Story 1 `SavedItem` text, URL, and outbound-link fields. New items receive deterministic local categories. Stored include/exclude overrides preserve owner choices when the category rules run again. The dashboard exposes the three v1 category views and the detail drawer lets the owner edit assignments. Existing ticket and epic files remain unchanged; ticket status was not updated.

## Verification & AC Proof

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
| --- | --- | --- | --- |
| REQ-09 — Automatic categories | `src/lib/categories.ts:4-26`; `src/lib/items.ts:100-136` | `npm test`; `npm run test:e2e` | PASS — representative Learning, Action/Task, Job Opportunity, and job-link metadata cases classify locally; capture E2E assigned Learning and Action/Task on save. AI remained idle and the browser run made no unexpected external requests. |
| REQ-10 — Owner-managed categories | `src/lib/categories.ts:50-67`; `src/dashboard/components/DetailDrawer.tsx:225-240,497-519` | `npm test`; `npm run test:e2e` | PASS — owner added Job Opportunity, removed Learning, and kept the post in multiple categories. Only the three fixed v1 categories are offered. |
| REQ-11 — Preserve owner assignments | `src/lib/categories.ts:29-47,50-67`; `src/lib/items.ts:139-145`; `src/lib/db.ts:57-63,90-104` | `npm test`; `npm run test:e2e` | PASS — owner include/exclude overrides persisted through a fresh classification pass, IndexedDB reload, and dashboard reload. |
| REQ-12 — Dashboard category views | `src/dashboard/App.tsx:218-231,424-429`; `src/dashboard/components/Sidebar.tsx:20-24,59-79`; `src/dashboard/components/LibraryView.tsx:26-30,70-85` | `npm run test:e2e` | PASS — Action/Task and Job Opportunity views each showed the assigned item; Learning excluded the removed assignment; a category result opened the saved record. |
| REQ-13 (OKR-1) — End-to-end verification | `tests/e2e.mjs:877-929,1042-1080` | `npm run test:e2e` | PASS in mock LinkedIn fixture for capture, outbound-link persistence, automatic categories, manual edits, and dashboard retrieval across the full run. NOT VERIFIED against an authenticated, current LinkedIn session; owner Chrome walkthrough is still required. |
| INV-01 — Local-first storage | `src/lib/db.ts:57-63,90-104`; `src/lib/categories.ts:10-26` | `npm test`; `npm run test:e2e` | PASS — categories and overrides persist in IndexedDB; legacy records are normalized on library reads; no category service or external request is used. |
| INV-02 — Explicit AI use | `src/lib/categories.ts:10-26`; `tests/e2e.mjs:616,1120-1123` | `npm test`; `npm run test:e2e` | PASS — the category classifier is deterministic local code; saved item AI status remained idle and the E2E network check found no unexpected external requests. |
| Existing tags, tasks, and reminders remain available | `src/lib/items.ts:139-145`; existing dashboard task/reminder/tag views | `npm run test:e2e` | PASS — existing tag editing/search, task completion, reminder snoozing/rescheduling, and tags view all passed in the unchanged end-to-end flow. Action/Task did not create an app task or reminder. |
| RV-01 — Backup screenshot consistency | `src/lib/backup.ts:41`; `tests/unit/backup.test.ts:144-171` | `npx vitest run tests/unit/backup.test.ts`; `npm test` | PASS — forced screenshot-read failure omitted the image and cleared `hasScreenshot`/`screenshot` in exported and restored items; note, tags, and category assignments remained intact. |
| OKR-1 — Owner completes a real LinkedIn save-to-category-and-find journey | `tests/e2e.mjs:877-929,1042-1080` | Owner-run Chrome walkthrough | NOT VERIFIED — automated fixture coverage passed; a real current LinkedIn session was not available. |

## Verification Runs

- `npx vitest run tests/unit/backup.test.ts` — initially failed at the exported `hasScreenshot` assertion, reproducing RV-01; after the fix, exit 0 with 1 file and 13 tests passed.
- `npm test` — exit 0; 6 test files passed, 100 tests passed.
- `npm run typecheck` — exit 0.
- `node --check tests/e2e.mjs` — exit 0.
- `npm run build` — exit 0; extension built in `dist/`.
- `npm run test:e2e` — exit 0; all 20 steps passed, including automatic categories, manual add/remove, multi-category persistence after reclassification/reload, category views, saved-record opening, existing tag/task/reminder behavior, Story 1 inline capture/link persistence, and no page errors or unexpected external network requests.

## Rulings

- Ruling: Keep exactly Learning, Action/Task, and Job Opportunity in v1 — the parent epic fixes these names and excludes custom categories — cost if wrong: owners cannot create a specialized category until a later change.
- Ruling: Use deterministic local post-text and link-metadata rules; do not call optional AI — this satisfies local-first classification without enabling a provider — cost if wrong: heuristic matches can have false positives or miss nuanced posts.
- Ruling: Persist owner additions and removals as include/exclude overrides — a later classification pass must not restore a removed category or drop a manual one — cost if wrong: a future rule improvement will not override a prior owner choice until the owner changes it.
- Ruling: Action/Task is a category label only — the parent epic explicitly defers task/reminder creation — cost if wrong: owners must create an app task separately when they want a follow-up.
- Ruling: Keep unreadable screenshots out of backups and clear only their screenshot-presence metadata — this prevents imports from claiming a missing image while preserving notes, tags, and category fields — cost if wrong: an unreadable image is not recoverable from that backup and the item appears without a screenshot.

## Review

Selected level: medium. The parent completed an independent integrated review. It confirmed RV-01: an unreadable screenshot could be skipped while the exported item retained screenshot metadata, producing a broken placeholder after restore. The fix clears screenshot metadata for images absent from the backup; a focused regression test and the fresh full suite pass. The reviewer also identified a separate due-today/overdue stat mismatch in TasksView; it is outside this first-version scope and was left unchanged. There is no pre-change VCS diff because the repository has no initial commit (`baseline_revision: NO_VCS`).

## NOT VERIFIED

- Authenticated, live LinkedIn behavior and the owner-run Chrome walkthrough (OKR-1 / REQ-13).
- Category-rule precision across a broad set of real posts; tests cover representative rule matches, not a production corpus.

## Later update — version `0.1.4` (2026-12-27)

- Added the fourth deterministic local category **Event** (events, webinars, conferences, meetups, summits, workshops, RSVP, live sessions) alongside Learning, Action/Task, and Job Opportunity; available in the detail drawer and dashboard sidebar. The earlier v1 three-category ruling is superseded by this addition; custom/renamed categories remain out of scope.
