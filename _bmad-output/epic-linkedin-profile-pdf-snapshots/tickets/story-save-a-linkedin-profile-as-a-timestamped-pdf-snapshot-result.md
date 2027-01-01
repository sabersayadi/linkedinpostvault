---
ticket: 2
status: built
baseline_revision: 7ca12edaadd5888dd0361cbd1562c1f8621d2b56
---

# Story 2 Result — Save a LinkedIn profile as a timestamped PDF snapshot

## Summary of Changes

- **`src/lib/types.ts`**: Added `ProfileExperienceEntry`, `ProfileEducationEntry`, `ProfileCertificationEntry`, `ProfileSnapshotSections`, `ProfileSnapshot`, and `ProfileSnapshotPdfRecord`.
- **`src/lib/profile-parser.ts`**: Pure DOM parsers (`extractProfileIdentity`, `parseProfileSections`) extracting profile display name, headline, and structured entries for Experience (including nested company roles), Education, and Licenses & Certifications; absent sections return `[]`.
- **`src/lib/profile-pdf.ts`**: Added `buildCombinedProfilePdfWithMeta` returning `{ bytes, pageCount }` alongside `buildCombinedProfilePdf`.
- **`src/lib/db.ts`**: Upgraded IndexedDB schema to `DB_VERSION = 2` with `profileSnapshots` (indexed by `profileUrl` and `capturedAt`) and `profileSnapshotPdfs` stores; added atomic `saveProfileSnapshotWithPdf` and read/list/delete helpers, plus `updateProfileSnapshotLastChecked` for Option A unchanged re-saves. `clearAllData()` and post backup/restore remain scoped to `items` and `screenshots` (INV-03).
- **`src/background.ts`**: Replaced Spike 1 sample handlers with production profile snapshot handlers (`ARM_PROFILE_PDF_DOWNLOAD`, `SAVE_PROFILE_SNAPSHOT`, `CANCEL_PROFILE_PDF_CAPTURE`, `GET_PROFILE_SNAPSHOTS`, `GET_PROFILE_SNAPSHOT_PDF`) with single-flight concurrency guard, tab close/navigation abort listeners, `pdf-lib` merge, and atomic IndexedDB write. Existing post save path (`SAVE_POST_FROM_PAGE`) untouched (INV-04). Added Option A dedup: compare parsed Experience, Education, and Licenses & Certifications with the latest snapshot for the profile; when unchanged (including headline-only edits), keep the existing PDF and update `lastCheckedAt` instead of storing a duplicate blob.
- **`src/profile-snapshot.ts`** (replacing `src/profile-pdf-sample.ts`), **`src/manifest.json`**, **`scripts/build.mjs`**: **Save Profile Snapshot** action on `/in/<slug>/` routes (hidden on `/company/` and non-`/in/` routes), bounded pre-scroll with stall/timeout abort (REQ-08), full-page column capture excluding right rail and fixed chrome (REQ-07), interactive-first `"Save to PDF"` menu lookup, scroll/chrome restore in `finally` (REQ-12), and top-right confirmation/error notices (REQ-11, REQ-19). Added in `0.1.20` and finalized in `0.1.21` (REQ-24): other people's profiles render one inline **Save Profile Snapshot** button immediately right of **More**, reattaching after LinkedIn re-renders; the temporary name-row button was removed after owner review. Own profiles (**Resources**) and anchor-less pages keep the floating bottom-right button; the inline button runs the same capture flow and reports status/notices.
- **Tests**: Added `tests/unit/profile-parser.test.ts`, `tests/unit/profile-storage.test.ts` (including Option A `lastCheckedAt` behavior), and `tests/e2e-profile.mjs` (`npm run test:e2e:profile`).

## Rulings

- **Ruling:** Followed Spike 1's owner-approved capture approach (active-tab full-page column visual capture + LinkedIn's built-in "Save to PDF" merged via `pdf-lib`, no `chrome.debugger`) rather than `chrome.debugger` `Page.printToPDF` — why: Spike 1 live testing showed background tabs throttle LinkedIn lazy rendering and `chrome.debugger` triggers Chrome's debugging banner — cost if wrong: none; directly implements the owner-approved Spike 1 decision.

## Verification

- **Automated pass (`0.1.21`):**
  - `npm run typecheck`: passed (0 errors).
  - `npm test`: passed (19 files, 177/177 tests — including `profile-pdf.test.ts`, `profile-parser.test.ts` with 2026 LinkedIn SDUI + decorative `aria-hidden` + bulleted-description coverage, `profile-storage.test.ts` with v1→v2 IndexedDB upgrade, atomic rollback, `deleteProfileSnapshot`, Option A `lastCheckedAt`, empty-id rejection, and all existing post/author unit tests).
  - `npm run build`: passed (`dist/` built at `0.1.21` cleanly with `profile-snapshot.js` and no stale `profile-pdf-sample` references).
  - `npm run test:e2e:profile`: passed (18/18 checks, including bundle guard, SPA `pushState` mount/unmount, REQ-02 positive/negative, REQ-24 own-profile floating fallback and single other-profile inline button right of **More** with no name-row button and reattach after re-render, REQ-19 confirmation notice, REQ-12 scroll & chrome restored, Option A unchanged re-save from the More-button link keeping the existing PDF and showing the unchanged notice, REQ-03 save after Experience change creating snapshot #2, REQ-04/05/06/09 atomic storage with multi-page PDF and structured sections including nested roles, REQ-08 stalled-scroll abort, REQ-11 pre- and post-arm HTTP 500 failure recovery, invalid filter guard, REQ-18 reload persistence, EmptyState cleanup, Story 3 dashboard flows, and REQ-22 side-panel profile rows).
  - `npm run test:e2e`: passed (28/28 steps on the mock post fixture).
- **Live DOM pass (authenticated in-app browser on `https://www.linkedin.com/in/judynam/`):**
  - Verified live 2026 LinkedIn SDUI extraction: `Judy Nam` / `VP of Marketing, Small Business @ LinkedIn`, 7 Experience roles (including 3 nested roles under `Indeed.com`), 2 Education entries (`UCLA`, `The Wharton School`), absent Certifications omitted cleanly, and `More` → `Save to PDF` (`DIV[role=menuitem]`) trigger found.
- **Known issue closed 2026-12-29 (owner accepted, no changes):** owner live Chrome check reported a saved profile PDF snapshot missing some profile elements for an unknown reason while the append/merge function appears to work properly. The owner later reviewed the output, accepted the saved PDF as good enough, and moved Trello bug `W85XBEDW` to Done without further investigation or code changes.
- **Unverified (pending owner live Chrome extension check):**
  - Full extension click-to-IndexedDB save on `https://www.linkedin.com/in/sabers/` and `https://www.linkedin.com/in/judynam/` in the owner's Chrome profile with `dist/` loaded.
