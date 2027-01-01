---
tracker_id: "IRdwvPOX"
type: epic
status: in-progress
title: "Save and organize LinkedIn posts for personal reuse"
okrs: ["OKR-1"]
invariants: ["INV-01", "INV-02", "INV-03"]
sources: ["PROJECT_AIM_AND_ARCHITECTURE.md", "CHANGELOG.md"]
companions: []
after: []
refined: true
risk: medium
remote: "https://trello.com/c/IRdwvPOX/2-save-and-organize-linkedin-posts-for-personal-reuse"
tracker_status: in-progress
---

# Save and organize LinkedIn posts for personal reuse

## Description

PostVault lets its owner save a LinkedIn post from an inline save action on the post in the feed, preserve the post and its outbound links locally, and find it later in useful dashboard categories. Saving is save-first: available author, text, links, and URN are extracted before post-menu interaction, a real source URL is resolved inside the click gesture before the stitched screenshot (bounded to 1.8s) with post-save enrichment as fallback, and a missing/timed-out source URL or author detail never blocks or loses the save. Source URL is best-effort supplementary metadata (never guessed or constructed), and the owner can add a missing URL later. The inline **Save to PostVault** button is the primary per-post action; the side panel is a compact connection/status launcher with a Recent saves list (posts and profile snapshots) and a top-right capture confirmation notice. Built through `0.1.21`: `0.1.1`–`0.1.6` add screenshots/stitching, recent saves, shared dark mode, Event category, URL fallback/backfill, owner-editable source URL, and save-first capture; `0.1.7`–`0.1.10` add right-click selected-text fallback, LinkedIn adapter isolation, and post-save URL enrichment; `0.1.12`–`0.1.17` disable full-screenshot auto-OCR, add deadlines, country flag, Google Drive sync, dashboard pagination, and the profile PDF sample spike; `0.1.18` adds author profile enrichment/display, pre-screenshot URL resolution/save hardening, `Saved posts` labeling, and profile PDF Stories 2–3; `0.1.19` adds REQ-23 bidirectional saved post ↔ saved profile navigation; `0.1.20` adds REQ-24 inline other-profile save buttons right of the name and right of **More**; `0.1.21` keeps only the **More**-row button after owner review; the profile PDF missing-elements report (`W85XBEDW`) was accepted by the owner as good enough and closed to Done without changes. `postvault-fix-v2` Steps 1–4 are built; Step 5 (sanitized real-markup fixtures) remains open. Owner live Chrome checks are pending for author enrichment, profile PDF Stories 2–3, the `0.1.19` back-link, and the `0.1.21` profile save-button placement.

## Outcome

The owner can save a LinkedIn post and its links from an inline action on the post itself, then find it in automatically assigned or owner-edited dashboard categories.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Owner completes a real LinkedIn save-to-category-and-find journey | Not verified against a current LinkedIn page | One real post is saved with its post and outbound links, automatically categorized, manually assigned to multiple categories, and found in the dashboard | Not set for personal use | Not set for personal use | Owner walkthrough in Chrome; inspect the saved record and dashboard category views | S1, S2 |

## Invariants

- **INV-01 — Local-first storage:** The extension shall store saved post content, outbound URLs, and category assignments in browser-managed local storage.
- **INV-02 — Explicit AI use:** IF the owner has not explicitly enabled and configured an AI provider, THEN the extension shall not send saved post content or outbound URLs to an external AI provider.
- **INV-03 — LinkedIn boundaries:** The extension shall not publish, like, message, or access posts the owner cannot access in the current LinkedIn session.

## Requirements

- **REQ-01 — Per-post save action:** WHEN the owner views a LinkedIn post available in the current page, the extension shall display an inline save action on that post in the feed.
- **REQ-02 — Full post text:** WHEN the owner activates the save action, the extension shall capture the full post text available on the page, including expanded text when LinkedIn makes it available.
- **REQ-03 — Source URL (best-effort):** WHEN the owner activates the save action, the extension shall record a real LinkedIn URL for that post when one is available and shall never construct or guess a URL.
- **REQ-04 — Author:** WHEN the owner activates the save action, the extension shall capture the post author's available name.
- **REQ-05 — Outbound links:** WHEN the owner activates the save action, the extension shall capture the direct HTTP(S) links contained in the post.
- **REQ-06 — Local library record:** WHEN post data is captured, the extension shall save the available post data and outbound links in local browser storage and make the item available in the dashboard.
- **REQ-07 — Partial capture feedback:** IF a requested field cannot be captured, THEN the extension shall preserve captured values, save the post when at least one of post text, source URL, author, or outbound link is available, and identify each missing field in the save feedback.
- **REQ-08 — Empty capture handling:** IF the extension captures no post text, source URL, author, or outbound link, THEN the extension shall not create an empty library item.
- **REQ-09 — Automatic categories:** WHEN the extension categorizes a saved post, it shall assign matching categories from Learning, Action/Task, Job Opportunity, and Event using local post content without requiring an external AI provider.
- **REQ-10 — Owner-managed categories:** WHEN the owner edits a saved post's categories, the extension shall let the owner add or remove any available category and assign multiple categories to one post.
- **REQ-11 — Preserve owner assignments:** WHEN automatic categorization runs after the owner has edited a post's categories, the extension shall preserve the owner's category assignments.
- **REQ-12 — Dashboard category views:** WHEN the owner selects a category in the dashboard, the extension shall show every saved post assigned to that category and let the owner open the post record.
- **REQ-13 (OKR-1) — End-to-end verification:** WHEN the owner completes the save-to-category journey on a real LinkedIn post, the acceptance record shall show whether post capture, outbound-link capture, automatic categorization, owner category edits, and dashboard retrieval passed.
- **REQ-14 — Post-scoped screenshot:** WHEN the owner activates the existing per-post save action, the extension shall capture a screenshot cropped to that post's visible bounds, not the whole feed or page.
- **REQ-15 — Local screenshot association:** WHEN the screenshot crop succeeds, the extension shall store the image under the same saved item's ID in the local screenshot store and make it viewable in the item's dashboard details.
- **REQ-16 — Screenshot fallback:** IF screenshot capture or cropping fails, THEN the extension shall keep the structured post record and report that the screenshot was not captured.
- **REQ-17 — Recent saves list:** WHEN saved posts or saved profile snapshots exist and the owner opens the side panel, the extension shall show a compact list of up to 10 recently saved items in newest-first order: saved posts with author, short post excerpt, save time, a low-resolution screenshot thumbnail when available (indicator fallback otherwise), and click-through to the dashboard drawer, plus saved profile snapshots clearly marked as Profile PDF and click-through to that snapshot in the dashboard Profiles view.
- **REQ-18 — Capture confirmation notice:** WHEN the owner saves a post from the inline save action and the save succeeds, the extension shall display a transient floating notice at the top-right of the LinkedIn page identifying the saved post's author (for example, `Post by "Maya Chen" was captured`), falling back to a neutral captured message when the author is unavailable.
- **REQ-19 — Complete post screenshot:** WHEN the owner saves a post taller than the viewport, the extension shall scroll the post into view, temporarily hide LinkedIn's sticky top bar, capture consecutive overlapping viewport segments capped at four viewport heights, stitch them top-to-bottom into one low-resolution JPEG (about 800px wide, quality ~0.68), restore the original scroll position and page chrome, and keep the structured record plus any captured segments if a later segment fails.
- **REQ-20 — Compact capture notice timing:** WHEN the inline capture confirmation notice is shown, the extension shall keep it visible for 2 seconds and then fade it out over 0.25 seconds.
- **REQ-21 — Shared dark mode:** The PostVault dashboard and side panel shall default to light and let the owner toggle a small sun/moon icon in the dashboard sidebar footer (with a matching icon in the side-panel header) to switch both interfaces to a dark palette; the theme shall persist in `chrome.storage.local`, sync across open dashboard/side-panel pages, apply before first paint without a flash, and leave LinkedIn and the capture notice unchanged.
- **REQ-22 — Save-first resilience:** WHEN the owner activates the inline save action, the extension shall capture the available author, text, links, and URN before any post-menu interaction and resolve the real source URL (when available) with a bounded max-1.8s timeout inside the click gesture before the stitched screenshot; a missing, timed-out, or failed source-URL lookup or author detail shall never block, discard, or fail the save, and the saved record shall report any missing fields (`missing: source URL`, etc.).
- **REQ-23 — Owner-added source URL:** WHEN a saved post has no source URL, the extension shall let the owner add or change a valid http(s) source URL later in the dashboard drawer.
- **REQ-24 — URL-less duplicate detection:** IF two saved posts have no source URL and no post URN, THEN duplicate detection shall treat them as duplicates only when both author and post text match.
- **REQ-25 — Fallback selected-text save:** WHEN the owner activates the extension's right-click action with text selected on a LinkedIn page, the extension shall save the selected text and the page address without requiring any LinkedIn post selector to match.
- **REQ-26 — Fallback URL eligibility:** WHEN the right-click action records a page address as source URL, the extension shall record it only on a LinkedIn `/posts/` or `/feed/update/` page and shall leave source URL empty on other pages.
- **REQ-27 — LinkedIn adapter isolation:** The extension shall keep all LinkedIn selectors and page-reading logic in one adapter module, and the save function shall accept partial data without importing LinkedIn selectors.
- **REQ-28 — Failure-step logging:** IF a LinkedIn capture or URL-lookup step fails, THEN the extension shall log which step or lookup method failed without logging post text; if LinkedIn does not use `navigator.clipboard.writeText`, implementation shall stop and report it instead of guessing.
- **REQ-29 — Post URL resolution and enrichment:** WHEN a post is saved, the extension shall resolve a real URL by trying in order: (1) page address (`location.origin + location.pathname` when the path starts with `/posts/` or `/feed/update/` and the clicked post is the page's main post), (2) a real `/posts/...` or `/feed/update/...` link inside the post card (ignoring company page links and, on reshares, the embedded original's link), and (3) opening that card's `...` menu, waiting for and clicking `"Copy link to post"` (kept in one named constant for language changes), caught by a page-world script at `document_start` that wraps `navigator.clipboard.writeText` and passes the text to the extension before calling the original while a lookup is pending. Resolution runs inside the click gesture before the screenshot with a 1.8s bound; if it still fails, a post-save enrichment attempt attaches the URL to that same saved record using the same order (3s timeout), and the extension shall accept only `https://www.linkedin.com/` post links, run one lookup at a time, log skipped steps via `console.info` without post text, and close the menu.
- **REQ-30 — URL resolution failure:** IF source-URL lookup fails or times out before or after the save, THEN the extension shall keep the saved record with source URL marked missing and shall never block or lose the save.
- **REQ-31 — Real-markup fixtures:** The capture test suite shall include sanitized real LinkedIn markup fixtures of one feed card and one post page, including a post with no URL and a post with no matching save button.

- **REQ-32 — Author identity capture:** WHEN the owner activates the inline save action, the extension shall capture the author's available name, profile URL (`/in/...`), visible headline, and avatar image URL from the post card, and store available author fields with the saved post.
- **REQ-33 — Cached author profile enrichment:** WHEN a saved post has a personal LinkedIn author profile URL, the extension shall run one throttled, serialized best-effort background lookup per canonical author profile using the owner's LinkedIn session to fetch the full `/in/` headline, location-based country flag, and profile photo; it shall cache the merged author data locally in `chrome.storage.local` (`postvault.authorProfileCache`, 7-day TTL, legacy `authorCountryCache` country values migrated), store the photo as a locally resized JPEG data URL (96px, max 48KB), and backfill all matching saved posts by that author.
- **REQ-34 — Passive profile-page cache:** WHEN the owner visits a LinkedIn personal profile page (`/in/<slug>/`), the extension shall passively read the rendered top-card name, headline, location/country, and profile photo URL without making extra network requests and send them to be cached and backfilled.
- **REQ-35 — Author enrichment isolation:** The extension shall run author profile enrichment strictly fire-and-forget after the save response is produced, so enrichment failures, slow profile fetches, image failures, or storage errors never delay, block, mutate, or fail the post save; existing saved data shall not be erased when newer profile data is incomplete.
- **REQ-36 — Author profile display:** WHEN an author has cached data, the dashboard cards and Detail Drawer shall show the cached author photo (initials avatar fallback when absent), the country flag beside the author name, and the full headline under the name in cards and the drawer; side-panel Recent saves shall show the country flag beside the author name, and the avatar image data URL shall survive JSON backup/restore sanitization.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1 — Save a post from LinkedIn** | Save a post from its on-page action first with available text, author, and outbound links; record a real source URL only when found or owner-added; add right-click fallback, adapter isolation, post-save URL enrichment, and sanitized real-markup fixtures. | REQ-01, REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-08, REQ-22, REQ-23, REQ-24, REQ-25, REQ-26, REQ-27, REQ-28, REQ-29, REQ-30, REQ-31 | INV-01, INV-03 | OKR-1 |
| **S2 — Categorize and find posts** | Automatically categorize saved posts, let the owner manage multiple assignments, and browse those categories in the dashboard. | REQ-09, REQ-10, REQ-11, REQ-12, REQ-13 | INV-01, INV-02 | OKR-1 |
| **S3 — Capture the selected post screenshot** | Capture a crop of the selected post from the same inline save action and attach it to the local item without losing structured data on image failure. | REQ-14, REQ-15, REQ-16 | INV-01, INV-03 | — |
| **S5 — See recent saves and capture confirmation** | Show up to 10 recent saves in a compact side-panel list with author, excerpt, save time, and a low-res screenshot thumbnail where available that opens the dashboard drawer, and show a transient top-right author confirmation notice after an inline save. | REQ-17, REQ-18 | INV-01 | — |
| **S6 — Complete screenshots, notice timing, and dark mode** | Stitch tall posts into one low-resolution screenshot, shorten the capture notice to 2s visible + 0.25s fade, and add a shared persisted light/dark theme toggle for the dashboard and side panel. | REQ-19, REQ-20, REQ-21 | INV-01 | — |
| **S7 — Enrich and show author profile** | Capture author identity, cache enriched photo/full headline/country once per author from background and passive `/in/` visits without blocking saves, and show photo, flag, and headline across cards, drawer, and recent saves. | REQ-32–REQ-36 | INV-01, INV-03 | — |

## Done when

- In Chrome on a current LinkedIn page, the owner saves a post from its inline save action in the feed and finds its full text, author, source URL, and available outbound URLs in PostVault (OKR-1; INV-01, INV-03).
- An inline Save to PostVault button appears on each LinkedIn feed post visible in the current page, including posts added after load, and clicking one saves that post rather than another post (REQ-01; INV-01, INV-03).
- The extension automatically assigns matching Learning, Action/Task, Job Opportunity, or Event categories without an external AI provider (OKR-1; INV-02).
- The owner can place one post in multiple categories, change those assignments, reload the app, and still find the post in each selected category (OKR-1; INV-01).
- The same inline save action attaches a screenshot crop of the selected post's visible bounds when capture succeeds; a screenshot failure never discards the saved text or links (REQ-14–REQ-16; INV-01).
- A post taller than the viewport is captured as a complete stitched screenshot capped at four viewport heights, low-resolution JPEG, with sticky bar hidden and scroll restored; a failed segment keeps structured data and partial capture (REQ-19; INV-01).
- The capture confirmation notice stays visible for 2 seconds and fades out over 0.25 seconds (REQ-20).
- The dashboard and side panel default to light and share a persisted dark mode toggled by small icons in the sidebar footer and side-panel header, syncing live and applying before first paint without a flash (REQ-21; INV-01).
- The side panel lists up to 10 recent saves in a compact newest-first list with a low-res screenshot thumbnail where available that opens the saved item in the dashboard drawer, and a successful inline save shows a transient top-right confirmation notice naming the author (REQ-17, REQ-18; INV-01).
- A feed post saved while URL lookup fails or is unavailable still appears in PostVault with its available text, author, links, and screenshot and reports `missing: source URL`; the owner can add a source URL later in the drawer (REQ-03, REQ-07, REQ-22, REQ-23; INV-01).
- A URL-less post save does not collide with a different URL-less post; a right-click save works from a page where no LinkedIn selector matches; LinkedIn page reading is isolated behind an adapter; and pre-screenshot URL resolution/post-save enrichment either attaches a real URL or leaves the record saved with the URL marked missing (REQ-24–REQ-30; INV-01, INV-03).
- Capture tests include sanitized real feed-card and post-page markup fixtures; each `postvault-fix-v2` item is reported as **automated pass**, **live pass**, or **unverified**, and a LinkedIn change is marked Done only after its live check passes (REQ-31).
- Saved posts show the author's cached photo (or initials fallback), country flag, and full headline in the dashboard cards/drawer and the flag in side-panel Recent saves; author enrichment runs in parallel after save and cannot delay or fail saving (REQ-32–REQ-36; INV-01, INV-03).
- Inline save resolves the real source URL before the stitched screenshot within a bounded 1.8s gesture-safe lookup, extracts post fields before any menu interaction, and still saves with `missing: source URL` on lookup failure (REQ-22, REQ-29, REQ-30).
- Existing automated tests pass, and the real-page walkthrough verifies the save-to-dashboard journey.

## Boundaries

- Non-goal: A PostVault account, PostVault-hosted cloud service, or public/commercial launch; optional owner-configured Google Drive sync is built separately.
- Non-goal: Posting, liking, messaging, or reading LinkedIn content outside the owner's current session.
- Non-goal: Capturing a screenshot of the whole webpage or neighboring posts; the screenshot is limited to the selected post (capped at four viewport heights for tall posts).
- Non-goal: Restyling LinkedIn itself or the capture notice with dark mode; the dark palette applies only to the PostVault dashboard and side panel.
- Non-goal: A floating save icon or second per-post save control; the inline Save to PostVault button remains the per-post action, with a right-click selected-text fallback allowed for `postvault-fix-v2` Step 2.
- Non-goal: Changing the existing LinkedIn save path for features outside `postvault-fix-v2`; if a requested feature appears to require changing it, implementation must stop and tell the owner why.
- Non-goal: User-created or renamed categories in v1; the fixed categories are Learning, Action/Task, Job Opportunity, and Event.
- Non-goal: Automatically creating an app task or reminder from the Action/Task category; it is a category label only in v1.
- Touch point: Existing local library, search, tags, and item details — consumed by this epic; owner: this epic.
- Touch point: Existing optional AI enrichment — remains opt-in and is not required for category assignment; owner: this epic.

## References

- brief — PROJECT_AIM_AND_ARCHITECTURE.md, sections 1–8
- architecture — src/content.ts (LinkedIn post detection, per-post action, outbound-link resolution, and visible bounds)
- architecture — src/background.ts (visible-tab capture serving the stitcher and cropped fallback via captureVisibleTab and OffscreenCanvas, persistence, dedupe, OCR queue)
- architecture — src/content.ts (full-post stitch orchestration), src/lib/screenshot.ts (stitch planning helpers), src/lib/theme.ts and src/ui/useTheme.ts (shared theme state)
- architecture — src/lib/utils.ts (LinkedIn safety redirect resolution and canonical post URLs)
- architecture — src/lib/types.ts and src/lib/db.ts (saved item model and local persistence)
- architecture — src/dashboard/App.tsx and src/dashboard/components/LibraryView.tsx (current library views)
- architecture — src/dashboard/useScreenshot.ts and src/dashboard/components/DetailDrawer.tsx (stored screenshot display)
- architecture — src/sidepanel/App.tsx (minimal status panel, Recent saves list, and shared theme toggle)
- change tracking — CHANGELOG.md and PROJECT_AIM_AND_ARCHITECTURE.md

## Notes

- Decision: 2026-12-24 — The owner is the end user; this is a personal-use Chrome extension, not a public launch.
- Decision: 2026-12-24 — The owner wants automatic categorization plus manual category assignment and editing; one post may belong to multiple categories. Initial categories are Learning, Action/Task, and Job Opportunity; Event was added in `0.1.4` (2026-12-27).
- Decision: 2026-12-24 — The owner accepts a floating button or similar per-post save action; exact visual treatment is flexible.
- Decision: 2026-12-24 — Reuse the same per-post save action for screenshot capture; do not add another button or click. Attempt a crop of the selected post's visible bounds and keep the structured save if screenshot capture fails.
- Decision: 2026-12-24 — No separate UX design artifact is needed for Story 3; it reuses the already-approved per-post action and existing dashboard screenshot viewer.
- Source conflict (resolved 2026-12-24): The content script originally did not modify the page while REQ-01 required a per-post action; the decision below supersedes that boundary.
- Decision: 2026-12-24 — The owner's per-post save request supersedes the current implementation boundary; the extension remains read-only apart from its save action and shall not perform LinkedIn social actions.
- Decision: 2026-12-24 — At the owner's request to reach v1 without questions, keep exactly the three named categories, use local categorization rules, and treat Action/Task as a category without automatic task creation. These v1 choices can be revised after the first version.
- Decision: 2026-12-24 — The per-post save action is a floating save icon displayed on each LinkedIn feed post; clicking it captures that post. This supersedes the earlier flexible "floating button or similar" wording.
- Decision: 2026-12-24 — Add follow-up Story 4 after Story 1 to replace the built inline Save to PostVault button with the floating icon; Story 1's built plan remains unchanged.
- Decision: 2026-12-24 — Story 3 waits for Story 4 because screenshot capture reuses the same per-post save icon.
- Decision: 2026-12-24 — No separate UX design artifact is needed for Story 4; the owner specified the floating icon on each feed post and it reuses the existing save behavior.
- Decision: 2026-12-24 — No separate UX design artifacts were required for Stories 1 and 2 in v1; the owner asked to build v1 without further questions using the existing dashboard and side-panel patterns.
- Decision: 2026-12-24 — Story 1's inline-button live walkthrough is superseded by the floating-icon walkthrough in Story 4; Story 1's built result remains unchanged with OKR-1 not verified.
- Decision: 2026-12-24 — The owner reversed the floating-icon direction and chose the built inline Save to PostVault button per feed post; Story 4 is dropped, REQ-01 is restored to the inline action, and Story 3 waits on Story 1 again.
- Decision: 2026-12-25 — REQ-01 remains the inline Save to PostVault button; the side-panel scanner, editor, rescan control, and page-link save fallback were removed. The side panel is now a compact connection/status launcher.
- Decision: 2026-12-25 — Story 3 reuses the inline button for a post-scoped screenshot crop via the background worker; screenshot failure preserves the structured record. Implemented and covered by unit/E2E checks; the owner reported the inline-save fix worked in authenticated Chrome after reloading.
- Decision: 2026-12-25 — Versioning convention: pre-stable releases stay in `0.1.x` and advance only the patch digit for verified batches; unbuilt/unverified work stays under `[Unreleased]` with no version; `1.0.0` marks the owner-declared stable core workflow, followed by standard SemVer. See CHANGELOG.md.
- Decision: 2026-12-25 — Current implemented batch was version `0.1.1`; the owner requested a compact Recent saves list (max 10) in the side panel and a top-right capture confirmation notice, tracked as REQ-17, REQ-18, and Story 5.
- Decision: 2026-12-25 — Owner said "good. let's proceed" and accepted the recommended defaults for Story 5: a row opens the saved post in the dashboard drawer (`dashboard.html?item=<id>`); duplicate saves show `Post by "<author>" was already saved`; the list shows on every side-panel tab whenever saved posts exist; the notice appears only after a successful save and auto-dismisses after about 3 seconds.
- Built: 2026-12-25 — Story 5 implemented and verified in version `0.1.2`; see story-show-recent-saves-and-confirmation-result.md.
- Decision: 2026-12-25 — The owner wants a screenshot of the post visible in both the side-panel Recent saves list and the dashboard, and accepts a low-resolution image: each recent-save row shows a small low-res thumbnail of the saved post's screenshot when one exists, falling back to a screenshot indicator/placeholder when no screenshot was captured. The dashboard already shows the post screenshot (card preview and full view in the detail drawer) from the built Story 3/2 work.
- Decision: 2026-12-25 — Accepted defaults for Story 5 (owner "good. let's proceed"): row opens the dashboard drawer, duplicate notice says `Post by "<author>" was already saved`, list shows on all side-panel tabs when saves exist, notice auto-dismisses after ~3s and shows only on success.
- Decision: 2026-12-25 — Owner requested the 0.1.3 batch: complete stitched post screenshots at low quality (tall posts may take ~1–2s), dark-mode toggle, and shorter capture-notice timing. Owner confirmed 2 seconds visible + 0.25s fade for the notice.
- Decision: 2026-12-25 — 0.1.3 dark mode defaults to light, puts a small sun/moon icon in the dashboard sidebar footer and a matching icon in the side-panel header, stores one shared theme in `chrome.storage.local` with a synchronous localStorage mirror for no-flash loads, syncs open pages live, and leaves LinkedIn and the capture notice unchanged.
- Built: 2026-12-25 — Story 6 implemented and verified in version `0.1.3`; see story-complete-screenshots-notice-timing-dark-mode-result.md.
- Decision: 2026-12-27 — `postvault-fix-v2` supersedes `postvault-linkedin-fix.md` where they conflict: saving a post never depends on resolving its source URL; source URL is supplementary capture metadata; URL lookup runs after the save as enrichment (Step 4); never construct or guess a URL.
- Decision: 2026-12-27 — The five `postvault-fix-v2` steps run in order, one at a time, stopping after each for the owner's live check; report each item as **automated pass**, **live pass**, or **unverified**, and mark a LinkedIn change Done only after its live check passes.
- Source conflict (2026-12-27): `postvault-fix-v2` Step 1 names a missing date and a no-text-and-no-URL error threshold, while Story 1 REQ-08 rejects a record when no post text, source URL, author, or outbound link is captured and Story 1 has no post-date requirement. Story 1 acceptance criteria win.
- Decision: 2026-12-27 — Resolved in favor of Story 1 acceptance criteria: REQ-08 stays unchanged, no post-date field is added, and no missing-date feedback is tracked; reported the conflict to the owner.
- Decision: 2026-12-27 — Owner decisions: automatic OCR runs only on actual LinkedIn post image attachments, not the full PostVault post screenshot; optional AI is off by default with BYOK summaries/tags/vision and no separate consent prompt; Chrome notifications are sufficient for reminders; author country flag appears in dashboard cards and the detail drawer from a local IndexedDB `authorProfileUrl → country` cache populated by a throttled one-time profile lookup using the owner's LinkedIn session and is omitted when unknown; Google Drive sync stores the database in `PostVault/` and screenshots as individual files in `PostVault/Screenshots/`, while IndexedDB remains the fast offline cache.
- Decision: 2026-12-27 — Working rules for every coded feature change: before coding, list the existing files and functions that will change; add the feature without changing the save path; if the save path must change, stop and tell the owner why; afterwards run the existing tests and tell the owner what to check on the live page.
- Backlog note (2026-12-27): The author-country-flag, attachment-only OCR, Google Drive sync, and dashboard shortcut-link requests are tracked as Trello backlog cards and are not yet formal repo story files; the formal Requirements above cover the current capture epic and the `postvault-fix-v2` save work.
- Decision: 2026-12-29 — Author profile work is tracked on Trello cards `l5hPM7lT` (Enrich & cache post author profile) and `QDkLuzyM` (Show author photo, headline, and country flag in Post Details & Cards); requirements REQ-32–REQ-36 and Story S7 formalize them in this epic.
- Built: 2026-12-29 — Version `0.1.18` implements author profile enrichment/display (`src/lib/author-profile.ts`, `src/background.ts`, `src/profile-location.ts`, `src/dashboard/components/AuthorAvatar.tsx`, `LibraryView.tsx`, `DetailDrawer.tsx`, `src/sidepanel/App.tsx`), pre-screenshot URL resolution/save hardening, `Saved posts` sidebar label, deadline regex fix, and profile PDF Stories 2–3. Automated pass: typecheck, 19 unit files/175 tests, profile E2E 16/16, main post E2E, build. Owner live Chrome check pending; both author cards and profile story cards are in Review.
- Built: 2026-12-29 — Version `0.1.19` adds REQ-23 bidirectional saved post ↔ saved profile links (dashboard cards and Detail Drawer → Profiles latest snapshot highlight), with unit and profile E2E coverage. Automated pass: typecheck, 19 unit files/176 tests, profile E2E 16/16, main post E2E 28/28, build at `0.1.19`. Owner live check reported profile PDF snapshot missing some elements; owner later accepted the saved PDF as good enough and the Trello bug (`W85XBEDW`) was moved to Done without changes.
- Built: 2026-12-29 — Version `0.1.20` adds REQ-24 inline **Save Profile Snapshot** placement on other people's profiles (right of the name and right of **More**, reattaching after re-renders), keeping the floating button on own profiles (Resources) and as fallback; both inline locations were temporary for owner comparison.
- Built: 2026-12-29 — Version `0.1.21` removes the temporary name-row button and keeps only the inline **Save Profile Snapshot** button right of **More** on other people's profiles (REQ-24), retaining the floating button on own profiles (Resources) and anchor-less pages. Automated pass: typecheck, 19 unit files/177 tests, profile E2E 18/18, main post E2E 28/28, build at `0.1.21`; owner live Chrome verification remains pending in Review.
- Built: 2026-12-29 — `postvault-fix-v2` Steps 2–4 are built (`0.1.7` right-click fallback, `0.1.9` adapter isolation, `0.1.10` post-save URL enrichment, refined in `0.1.18` with pre-screenshot gesture-safe resolution and detached author enrichment). Step 5 (sanitized real-markup fixtures) remains pending.
