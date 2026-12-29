---
id: 7
type: story
title: "Enrich and show author profile"
parent: epic-personal-linkedin-library
covers: [REQ-32, REQ-33, REQ-34, REQ-35, REQ-36]
okrs: []
invariants: [INV-01, INV-03]
context: [src/lib/author-profile.ts, src/background.ts, src/content.ts, src/profile-location.ts, src/lib/types.ts, src/lib/items.ts, src/lib/backup.ts, src/dashboard/components/AuthorAvatar.tsx, src/dashboard/components/LibraryView.tsx, src/dashboard/components/DetailDrawer.tsx, src/sidepanel/App.tsx, tests/unit/author-profile.test.ts]
after: [1]
refined: true
hitl: true
risk: medium
tracker_ids: ["l5hPM7lT", "QDkLuzyM"]
remote: "https://trello.com/c/l5hPM7lT/31-enrich-cache-post-author-profile-photo-full-headline-country"
remote_secondary: "https://trello.com/c/QDkLuzyM/32-show-author-photo-headline-and-country-flag-in-post-details-cards"
tracker_status: review
---

# Enrich and show author profile

## Description

Saved posts capture the author's profile URL, visible headline, and avatar from the post card, then enrich that author asynchronously from LinkedIn's `/in/` profile (headline, location-based country, photo) and cache the result locally so future saves and existing posts by that author show a photo, country flag, and full headline without ever blocking or failing the post save. Passive visits to `/in/` profile pages also refresh the local cache.

## Requirements

- **REQ-32 — Author identity capture:** Capture the author's available name, profile URL, visible headline, and avatar URL from the post card and store them with the saved post.
- **REQ-33 — Cached author profile enrichment:** One throttled, serialized background lookup per canonical `/in/` profile using the owner's LinkedIn session; cache merged headline/country/photo in `postvault.authorProfileCache` (7-day TTL, legacy country migration), store the photo as a resized 96px JPEG data URL, and backfill existing posts by that author.
- **REQ-34 — Passive profile-page cache:** Visiting a LinkedIn `/in/<slug>/` page passively caches the visible top-card name, headline, location/country, and photo without extra network requests.
- **REQ-35 — Author enrichment isolation:** Enrichment runs strictly fire-and-forget after the save response and can never delay, block, mutate, or fail a post save; incomplete data never erases existing data.
- **REQ-36 — Author profile display:** Cached photo (initials fallback), country flag beside the name, and full headline under the name in dashboard cards/Detail Drawer; flag in side-panel Recent saves; avatar data URL preserved through backup sanitization.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-32 | Save a post with author profile URL and avatar URL | Author name, profile URL, headline, avatar URL captured before post-menu interaction | Unit helper tests; E2E saved-item assertions |
| REQ-33 | Save a post for an uncached author; re-save for cached author; legacy country cache present | One background lookup caches full headline/country/JPEG data URL and backfills matching saved posts; cached author skips network within TTL; legacy country migrated | `tests/unit/author-profile.test.ts`; background code inspection; owner live check |
| REQ-34 | Visit an authenticated `/in/` profile page | Rendered top-card data is sent to `CACHE_AUTHOR_PROFILE` and cached/backfilled | Live DOM probe; unit extraction tests |
| REQ-35 | Author enrichment fails or is slow | Save response returns first; post remains saved unchanged | Code inspection of detached `setTimeout` + `try/catch`; E2E save still succeeds |
| REQ-36 | Dashboard cards/drawer and side-panel Recent saves | Photo or initials shown; flag beside name; full headline under name in cards/drawer; avatar preserved in sanitized backup | Unit tests; profile/main E2E; owner live check |
| INV-01, INV-03 | Cache and display flows | Author cache is local `chrome.storage.local` + local data URL; no external upload; no LinkedIn social action | Code inspection; unit tests |

## Notes

- Built in `0.1.18`; automated verification passed, owner live Chrome check pending (Review).
- Trello cards: `l5hPM7lT` (Enrich & cache post author profile) and `QDkLuzyM` (Show author photo, headline, and country flag in Post Details & Cards).
