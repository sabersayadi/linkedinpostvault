---
ticket: 3
status: built
baseline_revision: 7ca12edaadd5888dd0361cbd1562c1f8621d2b56
---

# Story 3 Result — Browse profile snapshots and see what changed (+ REQ-22, REQ-23 & EmptyState cleanup)

## Summary of Changes

- **Epic updated (`_bmad-output/epic-linkedin-profile-pdf-snapshots/epic-linkedin-profile-pdf-snapshots.md`)**: Added **REQ-22** (side-panel Recent saves includes saved profile snapshots) and recorded the 2026-12-29 owner decision to remove "Try it with demo data" from the dashboard empty state.
- **`0.1.19` update — bidirectional navigation (REQ-23):** Owner review noted a profile linked to its matching posts but the post did not link back to the saved profile. Added `findMatchingProfileForPost` (same canonical URL / normalized exact-name rules as REQ-21), **View saved profile** links on matching post cards and in the Detail Drawer, and `profiles` navigation that highlights/scrolls to the profile's latest snapshot and closes the drawer when used from the drawer. Unmatched posts show no saved-profile link. `src/lib/profile-snapshots.ts`, `LibraryView.tsx`, `DetailDrawer.tsx`, `ProfilesView.tsx`, `App.tsx`, `dashboard.css`, `tests/unit/profile-snapshots.test.ts`, and `tests/e2e-profile.mjs` were updated.
- **Removed "Try it with demo data" (`src/dashboard/components/EmptyState.tsx`, `src/dashboard/App.tsx`)**: Cleaned up the demo CTA from the dashboard empty state.
- **Pure Story 3 & REQ-22 helpers (`src/lib/profile-snapshots.ts`, `tests/unit/profile-snapshots.test.ts`)**:
  - `groupProfileSnapshots` (REQ-13), `searchProfileGroups` (REQ-17), `diffProfileSnapshots` (REQ-15), `buildProfilePdfFilename` (REQ-20), `findMatchingPostsForProfile` (REQ-21), `selectRecentSaves` (REQ-22).
- **Dashboard Profiles tab (`src/dashboard/components/ProfilesView.tsx`, `src/dashboard/components/Sidebar.tsx`, `src/dashboard/App.tsx`, `src/dashboard/dashboard.css`, `src/ui/Icon.tsx`)**:
  - Left-sidebar **Profiles** tab with saved-profile count (accessible even when Posts library is empty).
  - Grouped newest-first profile cards, name/headline search across snapshots, Open PDF, Download PDF with safe `YYYY-MM-DD-HHmmss` filename, dynamic consecutive diff (`Added` / `Changed` / `Removed` or `No changes detected`), Delete snapshot with instant diff recomputation, and `N saved posts` link jumping to the **Saved posts** library filtered by author. Post cards and the Detail Drawer link back to the matching profile via **View saved profile**, highlighting the latest snapshot (REQ-23).
- **Side-panel Recent saves (`src/sidepanel/App.tsx`, `src/sidepanel/sidepanel.css`)**:
  - Merges saved posts and saved profile snapshots newest-first (profile rows carry a `Profile PDF` badge and open `dashboard.html?view=profiles&snapshot=<id>` on click), live-refreshing on `PROFILE_SNAPSHOTS_UPDATED`.

## Verification

- **Automated pass (`0.1.19` re-run):**
  - `npm run typecheck`: passed (0 errors).
  - `npm test`: passed (19 files, 176/176 tests; includes the new post-to-profile matcher test).
  - `npm run build`: passed (`dist/` built at `0.1.19`).
  - `npm run test:e2e:profile`: passed (16/16 checks, covering Story 2 + Story 3 + REQ-21/REQ-23 bidirectional links from card and Detail Drawer + EmptyState removal + REQ-22 side panel).
  - `npm run test:e2e`: passed all 28 steps after updating expectations for pre-screenshot URL resolution.
- **Unverified (pending owner live Chrome check):**
  - Reload `dist/` in Chrome, save a real `/in/` profile, verify it appears in the side panel's Recent saves and in the dashboard's **Profiles** tab, open/download its PDF, save a second time, inspect the change summary, and delete one snapshot; verify the **View saved profile** back-link from a matching saved post card and drawer highlights the latest profile snapshot.
- **Known issue closed 2026-12-29 (owner accepted, no changes):** owner live check reported a profile PDF snapshot missing some profile elements for an unknown reason while the append/merge function appears to work properly; the owner later accepted the saved PDF as good enough and moved Trello bug `W85XBEDW` to Done without changes.
