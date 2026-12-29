---
ticket: 7
status: built
baseline_revision: 7ca12edaadd5888dd0361cbd1562c1f8621d2b56
---

# Story 7 Result — Enrich and show author profile

## Summary of Changes

- **Pure author helpers (`src/lib/author-profile.ts`, `tests/unit/author-profile.test.ts`)**: `canonicalProfileKey`, `isPersonProfileUrl`, `hasCompleteAuthorProfile`, `extractAuthorProfileFromHtml`, `mergeAuthorProfileData`, `applyAuthorProfileToItem` — canonical `/in/` key normalization, SSR profile HTML parsing (name, full headline, location/country, profile photo URL), non-destructive merge/apply.
- **Background enrichment (`src/background.ts`, `src/lib/author-profile.ts`)**:
  - Shared cache in `chrome.storage.local` key `postvault.authorProfileCache`, 7-day TTL, legacy `postvault.authorCountryCache` migration.
  - Serialized, throttled (`queueAuthorWork`, 2.5s minimum interval) `enrichAuthorProfileForItem` fetches one `/in/` profile per author with the owner's LinkedIn session, parses full headline/country/photo, resizes the photo to a 96px JPEG data URL (max 48KB), caches, and backfills all matching saved posts.
  - `CACHE_AUTHOR_PROFILE` message lets `src/profile-location.ts` passively cache rendered top-card data from visited `/in/` pages without extra requests.
  - **Save isolation fix:** `SAVE_POST_FROM_PAGE` saves first, then schedules enrichment on a detached `setTimeout(..., 0)` with `try/catch` and `.catch(() => undefined)`, so author work cannot delay, mutate, or fail the save response.
- **Capture (`src/content.ts`, `src/linkedin/save.ts`, `src/lib/types.ts`, `src/lib/items.ts`, `src/lib/backup.ts`)**: `findAuthorAvatarUrl` extracts the author's feed avatar URL; author identity is extracted before any post-menu interaction; `Author.avatarDataUrl` added; `country` and `avatarDataUrl` carried through item creation and backup sanitization.
- **Display (`src/dashboard/components/AuthorAvatar.tsx`, `LibraryView.tsx`, `DetailDrawer.tsx`, `src/sidepanel/App.tsx`, `src/styles/shared.css`)**: cached author photo with initials fallback, country flag beside author name, full headline under the name in dashboard cards and Detail Drawer, flag in side-panel Recent saves; `.avatar-photo` styling.
- **Profile page reader (`src/profile-location.ts`)**: passive `/in/` rendered DOM reader for top-card name, headline, location/country, and photo, improving candidate selection with `countryCodeFromLocation`.

## Rulings

- **Ruling:** Author enrichment is supplementary post-save work — it must be detached from the save transaction — why: owner explicitly required profile loading to be parallel and never break simple post saving — cost if wrong: none; saved post may show initials/no flag until a later lookup succeeds.
- **Ruling:** Cache by canonical `/in/` URL in `chrome.storage.local` with a 7-day TTL and a local JPEG data URL for the photo — why: avoids repeated lookups and expiring LinkedIn CDN URLs — cost if wrong: cache can be stale for up to 7 days and adds ~tens of KB per author to extension storage.

## Verification

- **Automated pass:**
  - `npm run typecheck`: passed (0 errors).
  - `npm test`: passed (19 files, 175 tests — including `tests/unit/author-profile.test.ts`, 5 tests).
  - `npm run build`: passed (`dist/`, includes `profile-snapshot.js`).
  - `npm run test:e2e:profile`: passed (16/16 checks, including side-panel profile rows).
  - `npm run test:e2e`: passed all 28 steps, including pre-screenshot URL resolution, skipped automatic full-screenshot OCR with manual re-run coverage, partial URL-only capture, and `Saved posts` navigation.
- **Live DOM probes (authenticated in-app browser):**
  - Raw `/in/judynam/` fetch returns SSR HTML containing name/headline/location/profile photo.
  - Rendered `/in/` DOM extraction yields `Judy Nam`, `VP of Marketing, Small Business @ LinkedIn`, `San Francisco Bay Area`, and profile-displayphoto URL.
- **Unverified (pending owner live Chrome check):**
  - Reload `dist/` in Chrome, refresh the LinkedIn tab, save a post, and confirm the save succeeds without waiting on profile enrichment; open the dashboard to confirm cached photo (or initials), flag, and full headline appear, including on backfilled existing posts by the same author.
