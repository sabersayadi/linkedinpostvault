---
status: built
interactive: false
review: medium
baseline_revision: NO_VCS
integration_branch: feat/postvault-inline-capture
---

# Build run — Personal LinkedIn library

## Items

| Story | Status | Result |
| --- | --- | --- |
| Save a LinkedIn post from its on-post action | built; owner reported live inline capture fixed | story-save-linkedin-post-result.md |
| Categorize and find saved posts | built; live walkthrough pending | story-categorize-saved-posts-result.md |
| Capture a screenshot of the selected LinkedIn post | built; verified by unit/E2E and owner-reported live fix | story-capture-selected-post-screenshot-result.md |
| See recent saves and capture confirmation | built in `0.1.2`; verified by unit/E2E | story-show-recent-saves-and-confirmation-result.md |
| Complete post screenshots, notice timing, and dark mode | built in `0.1.3`; verified by unit/E2E | story-complete-screenshots-notice-timing-dark-mode-result.md |

## Progress

- Stories 1–3 and Story 5 are built. Story 5 adds the compact side-panel Recent saves list (max 10, newest-first, low-res screenshot thumbnails, click-through to the dashboard drawer) and the transient top-right author-named capture confirmation notice. Story 6 extends screenshots to full stitched tall posts capped at four viewport heights, shortens notice timing to 2s visible + 0.25s fade, and adds shared persisted dark mode for the dashboard and side panel.
- Version `0.1.1` added screenshot capture, live extraction fixes, resolved redirect links, scanner removal, and visible version/changelog tracking.
- Version `0.1.2` moves the `[Unreleased]` Recent saves list and capture notice features into a verified release.
- Version `0.1.3` adds complete stitched screenshots with sticky-bar hiding and scroll restoration, 2s + 0.25s notice timing, and the shared persisted light/dark theme toggle (sidebar footer and side-panel header icons) with no-flash init and live sync.

## Later changes (2026-12-25)

- Removed the side-panel "Visible on this page" scanner, quick editor, rescan control, and page-link save fallback; the side panel is now a minimal connection/status launcher.
- Added Story 3 screenshot capture from the same inline button, `/safety/go/` redirect resolution, live LinkedIn selector/author extraction with comment exclusion, dedupe, OCR queueing, and full post-text display in the drawer.
- Added Story 5 Recent saves list with low-res screenshot thumbnails in the side panel and the top-right capture confirmation notice naming the author (with neutral, duplicate, and error variants, auto-dismissing after about 3s).
- Verification now includes 117 unit tests and 26 E2E steps. Versioning convention and `CHANGELOG.md`; package/build/manifest/UI version synced at `0.1.3`.

## Later releases (2026-12-27 – 2026-12-29, through `0.1.19`)

- `0.1.4`–`0.1.6`: Event category, Open original post links + URN URL backfill, save-first inline capture, owner-editable Source URL, URL-less duplicate detection.
- `0.1.7`–`0.1.10`: right-click selected-text fallback, LinkedIn adapter/save isolation, post-save URL enrichment + clipboard hook, and direct `/posts/...` fixes.
- `0.1.11`–`0.1.17`: Open original post moved to top of cards, automatic full-screenshot OCR disabled, local deadline detection + Deadlines view, author country flag, Google Drive sync with account chooser, paginated lazy dashboard, profile PDF sample spike.
- `0.1.18`: author profile enrichment/display (photo, full headline, country flag) with fire-and-forget isolation (Story S7); pre-screenshot gesture-safe URL resolution + save hardening; `Saved posts` label; deadline regex fix; profile PDF Stories 2–3 (separate epic). Automated pass: typecheck, 19 unit files/175 tests, profile E2E 16/16, main post E2E, build. Owner live Chrome checks pending for author enrichment and profile PDF Stories 2–3.
- `0.1.19`: profile Story 3 REQ-23 — bidirectional saved post ↔ saved profile navigation (**View saved profile** on matching post cards and Detail Drawer; opens Profiles with the latest snapshot highlighted). Automated pass: typecheck, 19 unit files/176 tests, profile E2E 16/16, main post E2E 28/28, build at `0.1.19`. Owner live check reported a profile PDF snapshot missing some elements (cause unknown; append/merge appears functional), logged as Trello bug `W85XBEDW` for later.
- Still not built: `postvault-fix-v2` Step 5 sanitized real-markup fixtures; automatic OCR scoped to actual post image attachments; profile PDF missing-elements bug fix.

## Rulings

- V1 uses local keyword/rule-based category suggestions over captured post text and link metadata; external AI is not called.
- V1 ships the three named categories only; custom categories are deferred.
- Action/Task is a category label only; assigning it does not create an app task or reminder.
- Capture direct HTTP(S) links in the post container, exclude the post's own permalink, and do not crawl destinations.
- Partial captures retain available values and report missing fields beside the post action; zero-data captures do not create an empty record.
- Recent-save row click opens the dashboard drawer; duplicate saves show `Post by "<author>" was already saved`; the list shows on every side-panel tab when saves exist; the capture notice stays visible for 2 seconds and fades over 0.25 seconds (shortened in 0.1.3 from ~3s).

## Verification & AC Proof

| Parent criterion | Evidence | Result |
| --- | --- | --- |
| REQ-01–REQ-08 — Per-post action, complete available capture, local persistence, partial/empty feedback | [Story 1 result](tickets/story-save-linkedin-post-result.md), REQ rows | Automated E2E and unit checks pass against the mock LinkedIn feed; authenticated live LinkedIn behavior is NOT VERIFIED. |
| REQ-09–REQ-12 — Local automatic categories, manual multi-assignment, persistence, dashboard views | [Story 2 result](tickets/story-categorize-saved-posts-result.md), REQ rows | Unit and E2E checks pass. |
| REQ-13 / OKR-1 — End-to-end save-to-category-and-find on a real post | Story results | Automated fixture passes; owner reported inline capture fixed in authenticated Chrome; full OKR walkthrough record still pending. |
| REQ-14–REQ-16 — Post-scoped screenshot, local association, graceful fallback | [Story 3 result](tickets/story-capture-selected-post-screenshot-result.md), REQ rows | PASS — unit/E2E checks and owner-reported inline fix; crop geometry/failure covered. |
| REQ-17–REQ-18 — Recent saves list and capture confirmation notice | [Story 5 result](tickets/story-show-recent-saves-and-confirmation-result.md), REQ rows | PASS — E2E checks live refresh, low-res thumbnail, drawer click-through, cap/order, author notice, duplicate wording, neutral fallback, failure notice and auto-dismiss; 0.1.3 adds timed 2s + 0.25s notice checks. |
| REQ-19–REQ-21 — Complete stitched screenshots, notice timing, shared dark mode | [Story 6 result](tickets/story-complete-screenshots-notice-timing-dark-mode-result.md), REQ rows | PASS — E2E tall-post 980×2300 capture produced an 800px-wide JPEG at full height with top/bottom pixels verified, sticky bar observed hidden then restored, scroll restored, button showed `Saving…`; notice timing measured in the 2s + 0.25s window; theme toggled from dashboard and side panel, persisted, synced live, and applied before DOMContentLoaded with no flash. |
| INV-01 — Local-first storage | Story 1–3, 5 results | Pass; saved records, screenshots, thumbnails, and categories use IndexedDB and mock E2E observed no unexpected requests. |
| INV-02 — Explicit AI use | Story 2 result | Pass; categories are deterministic local rules and AI remains idle. |
| INV-03 — LinkedIn boundaries | Story 1–3 results | Pass in the mock feed; owner reported live inline capture working. |
| Done when — Existing checks and save-to-dashboard flow | Fresh integration checks below | Pass; full live LinkedIn walkthrough remains pending. |

## Integration Verification

- `npm test -- --run` — 10 files, 117 tests passed (including version/manifest sync checks, recent-save helpers, stitched-screenshot planning, and theme state tests).
- `npm run typecheck` — passed.
- `npm run build` — passed; `dist/manifest.json` version `0.1.3`.
- `node --check tests/e2e.mjs` — passed.
- `npm run test:e2e` — all 26 steps passed (including tall-post stitch and dark-mode steps).
- `tickets.py trace` — clean after Story 5/REQ-17–REQ-18 updates.

## Review

- Independent medium review completed. The confirmed P2 backup issue was fixed: exports now clear screenshot metadata when image bytes are absent, with a regression test and fresh suite passing.
- Separate P3: a task due today can count as overdue after 5 PM while still grouped as Today. It is unrelated to the requested first version and remains unchanged.
- Reviewer could not compare against a pre-change diff because this repository has no initial commit (`baseline_revision: NO_VCS`). No commit was created.

## NOT VERIFIED

- Authenticated live LinkedIn behavior and the owner-run Chrome walkthrough for the 0.1.2 Recent saves list/confirmation notice and the 0.1.3 stitched tall-post screenshots, notice timing, and dark mode toggle.
- Category-rule precision across a broad set of real posts; tests cover representative fixtures.
