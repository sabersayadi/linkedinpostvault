# Changelog

All notable changes to PostVault are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow the
project's pre-stable convention below.

## Versioning convention

- **Pre-stable (`0.1.x`):** While the core save-to-find workflow is still being
  stabilized and verified in Chrome, releases stay in the `0.1` line. Each
  verified batch moves only the patch digit (`0.1.0` → `0.1.1` → `0.1.2`).
  Do not assign `0.2.0`, `0.3.0`, or `1.0.0` to unstable or unverified work.
- **Unreleased work:** Anything not yet built and verified stays under
  `[Unreleased]` with no version number.
- **Stable release:** When the owner declares the core workflow stable, the
  version becomes `1.0.0`. Standard semantic versioning then applies: patch for
  fixes, minor for backwards-compatible features, major for breaking changes.
- **Sources of truth:** `package.json` is the canonical version. The build
  writes that version into `dist/manifest.json`; `src/manifest.json` must match,
  and unit tests enforce the sync. Chrome manifest versions are numeric only.
- **Per change:** Record user-visible features, fixes, removals, and notable
  improvements under `[Unreleased]` first. Move them into a dated version after
  typecheck, unit tests, E2E, and build pass. Releases whose owner live Chrome
  checks are still pending stay in Review and must keep that status explicit;
  do not report them as live-verified.

## [Unreleased]

_No unreleased changes yet._

## [0.1.21] - 2026-12-29

### Changed

- **Profile save action placement (REQ-24):** after comparing both inline locations, the owner chose to keep only the **Save Profile Snapshot** button immediately to the right of the **More** button on other people's profiles. The button to the right of the person's name was removed. Own profiles (**Resources**) and profiles without a **More** button keep the floating bottom-right button.

## [0.1.20] - 2026-12-29

### Changed

- **Profile save action placement (REQ-24):** on other people's LinkedIn profiles, **Save Profile Snapshot** now appears inline in two places — immediately to the right of the person's name and immediately to the right of the **More** button — and reattaches if LinkedIn re-renders the page. Own profiles (with a **Resources** button) and profiles without those anchors keep the existing floating bottom-right button. Both inline locations are temporary for owner comparison; one will be removed after live review.

## [0.1.19] - 2026-12-29

### Added

- **Bidirectional saved post ↔ profile navigation (REQ-23):** when a saved post matches a saved profile snapshot (using the same canonical author profile URL or normalized exact author name rules as REQ-21), its dashboard card and Detail Drawer now show a **View saved profile** link. Clicking it opens the dashboard **Profiles** view and highlights that profile's latest snapshot; the Detail Drawer closes as it navigates. Saved posts without a matching profile snapshot show no saved-profile link.

### Changed

- REQ-21 now refers to the **Saved posts** view for matching posts from a profile; the profile-side link and the new post-side link work in both directions.

## [0.1.18] - 2026-12-29

### Added

- **Profile PDF snapshots (Stories 2 & 3, REQ-02–REQ-22):** a floating **Save Profile Snapshot** action on LinkedIn `/in/<slug>/` profiles captures the active profile column top-to-bottom (excluding the top bar, right rail, footer, and PostVault controls), merges those visual A4 pages with LinkedIn's own **Save to PDF** selectable-text export via `pdf-lib`, and stores the PDF plus structured Experience (including nested roles), Education, and Licenses & Certifications entries atomically in local IndexedDB. Each save shows progress and a profile-named confirmation; failed or canceled captures leave no snapshot and restore the page. Re-saving a profile with unchanged Experience, Education, and Licenses & Certifications keeps the existing PDF and updates `lastCheckedAt` instead of storing a duplicate blob (headline-only edits do not create a new snapshot).
- **Profiles dashboard view:** snapshots are grouped by canonical profile URL newest-first, searchable by profile name or headline, openable and downloadable with safe `YYYY-MM-DD-HHmmss` filenames, deletable one at a time with recomputed diffs, and comparable across consecutive snapshots with Added / Changed / Removed entries or “No changes detected”. Each profile shows its matching saved-post count and links to the Posts view filtered by that author; the side-panel Recent saves list now includes saved profile snapshots alongside posts. Removed the **Try it with demo data** button from the dashboard empty state.
- **Author profile enrichment + display:** saved posts capture the author's profile URL, feed headline, and avatar URL. One throttled background lookup per canonical `/in/` author profile fetches the full headline, location-based country flag, and profile photo, caches a resized JPEG data URL locally in `postvault.authorProfileCache` (with legacy country-cache migration and backfill of existing posts by that author). Passive visits to `/in/` profile pages also cache the top-card name, headline, location/country, and photo. Dashboard cards, the Detail Drawer, and side-panel Recent saves show the cached photo (initials fallback), country flag beside the name, and full headline under the name in cards and the drawer. Author enrichment is strictly fire-and-forget after the save response and can never delay, mutate, or fail a post save.

### Changed

- Sidebar label **Library** renamed to **Saved posts**; the dashboard now has a **Profiles** view with a saved-profile count.

### Fixed

- **Save reliability and source URL timing:** the inline save extracts author, text, links, and URN before touching LinkedIn's post menu, resolves the real permalink inside the click gesture before the stitched screenshot (bounded to 1.8s, non-fatal on timeout/failure), re-finds the live card if LinkedIn re-renders after the menu action, and keeps post-save URL enrichment as a fallback. This restores the source URL on cards when “Copy link to post” previously ran after the screenshot gesture had lost user activation.
- Deadline detection now recognizes wording such as **“Registration closes 25 January 2027”** (optional subject + `closes` without requiring `on`/`by`).
- Reduced extension-console noise by logging skipped URL resolution via `console.info` instead of `console.warn`.
- The dashboard sidebar now scrolls on short viewports so all navigation items, the tip, Settings, and the theme toggle stay reachable.

## [0.1.17] - 2026-12-28

### Added

- Spike 1 (`epic-linkedin-profile-pdf-snapshots`, `EHVzQZIS`): live-verified personal LinkedIn `/in/` profile PDF capture (`src/profile-pdf-sample.ts`, `src/lib/profile-pdf.ts`, `src/background.ts`). Triggers LinkedIn's built-in **Resources / More → Save to PDF** inside the user click gesture (avoiding popup blocking), captures the full-page profile column top-to-bottom on the active tab (excluding the right rail, global top bar, footer, and PostVault post buttons), merges the A4 visual pages + LinkedIn's selectable-text PDF with `pdf-lib`, and downloads `profile-snapshot-sample.pdf`. Live-verified on both own profile (`/in/sabers/`, 10 pages) and another member's profile (`/in/antonbosredon/`, 7 pages); owner signed off on the sample.
- Added `samples/` to `.gitignore` and declared the `downloads` permission in `src/manifest.json` (`debugger` permission not required).

## [0.1.16] - 2026-12-28

### Changed

- Dashboard performance & low-memory scaling: paginated card grid (36 cards per page with smooth infinite scroll + Load more button), lazy viewport-scoped screenshot blob loading (`IntersectionObserver`), `React.memo` on cards, and deferred non-blocking search (`useDeferredValue`) so typing stays responsive at scale.

## [0.1.15] - 2026-12-28

### Added

- Google Drive sync (`src/lib/gdrive.ts` + Settings UI): backs up `postvault-db.json` to `PostVault/` and individual screenshots to `PostVault/Screenshots/` in Google Drive, and restores them into local IndexedDB. Uses `prompt=select_account` so you can choose which Google account to use on every sync/restore. Declares the `identity` permission in `src/manifest.json`.

## [0.1.14] - 2026-12-28

### Added

- Author country flag (`src/lib/country.ts`): shows the author's country flag beside their name on dashboard cards and in the detail drawer using a local `authorProfileUrl → country` cache populated by a throttled one-time background profile lookup; omits the flag cleanly when unknown.

## [0.1.13] - 2026-12-28

### Added

- Local deadline detection (`src/lib/deadlines.ts`), highlighted **Deadline** badge on dashboard cards, and a **Deadlines** view in the dashboard sidebar sorted by upcoming deadline.

## [0.1.12] - 2026-12-28

### Changed

- Stopped running automatic on-device OCR on the full PostVault post screenshot and removed the drawer OCR panel; `attachScreenshot` sets `ocr.status = 'skipped'` and inline captures no longer auto-queue full-screenshot OCR. The on-device OCR pipeline and stored OCR text remain available for future attachment-scoped OCR.

## [0.1.11] - 2026-12-28

### Changed

- Moved the **Open original post** shortcut link to the top of each dashboard card (above the screenshot and text) for immediate access without scrolling.

## [0.1.10] - 2026-12-28

### Added

- Post-save URL enrichment (`postvault-fix-v2` Step 4): after saving a post immediately, PostVault resolves the real LinkedIn URL in order (page address → card link → "Copy link to post" via the `document_start` clipboard hook, 3s timeout, menu closed) and attaches it to that same saved record via `ATTACH_POST_URL`. Failure or timeout leaves the saved record intact with `missing: source URL` and logs the failing step without post text.

## [0.1.9] - 2026-12-28

### Changed

- Isolated LinkedIn selectors and page-reading helpers into `src/linkedin/adapter.ts` and moved the selector-free save client into `src/linkedin/save.ts` (`postvault-fix-v2` Step 3), with step-failure logging that never logs post text.

## [0.1.8] - 2026-12-28

### Fixed

- **Button layout distortion on live LinkedIn:** restored `root.prepend(host)` so the inline **Save to PostVault** button sits in its own stable block row above the post instead of inside LinkedIn's horizontal flex header where status text shifted and distorted the page.
- **Screenshot capture regression on live LinkedIn:** `findPostCardForMenuButton` now stops at `[role="listitem"]` and skips `display: contents` / `0×0` wrapper elements so `captureStitchedPostScreenshot` receives the real post card bounds, and restored the `32ms` paint delay before capture.

## [0.1.7] - 2026-12-27

### Added

- Right-click fallback save (`postvault-fix-v2` Step 2): selecting text on any
  LinkedIn page and clicking **Save selection to PostVault** saves the selected
  text without relying on any LinkedIn selector. The page address is recorded as
  source URL only on `/posts/` or `/feed/update/` pages and left empty on feed
  or other pages. Declares the `contextMenus` permission in `src/manifest.json`.

## [0.1.6] - 2026-12-27

### Changed

- LinkedIn saving now captures and saves the post immediately on click
  (`postvault-fix-v2` Step 1). URL lookup is disabled until it is restored as
  a post-save enrichment in Step 4; a post saved without a URL reports
  `missing: source URL` and never stores a constructed URL.
- The dashboard drawer now has an editable **Source URL** field so the owner
  can add a missing URL later. Input must be a valid http(s) URL; a LinkedIn
  post URL also derives the activity URN used for duplicate detection and the
  original-post link.
- Duplicate detection for posts without a URL only matches when both author
  and post text match, so two different URL-less posts save separately.

## [0.1.5] - 2026-12-27

### Fixed

- Saving a post no longer fails when its LinkedIn permalink cannot be resolved:
  the source URL is optional metadata for later review, so the post text,
  author, outbound links and screenshot are still saved and `source URL` is
  reported as missing (Story 1 REQ-07) instead of discarding the capture.
- The clipboard hook now also captures `navigator.clipboard.write` and legacy
  `copy` events used by LinkedIn's "Copy link to post" menu action, and inline
  save errors are caught so the Save button cannot remain stuck on "Saving…".
- The inline save button anchors on the LinkedIn post control menu button and
  resolves the permalink via page address → card link → "Copy link to post" on
  both feed cards and direct `/posts/...` pages. If no real URL is found the
  post is still saved without a fabricated URL.

## [0.1.4] - 2026-12-27

### Added

- **Event** category alongside Learning, Action/Task and Job Opportunity.
  Posts mentioning events, webinars, conferences, meetups, summits, workshops,
  RSVP or live sessions (or linking to those topics) are classified locally,
  and the category is available in the detail drawer and dashboard sidebar.
- Prominent **Open original post** links on dashboard cards, in the detail
  drawer header, and in the card/drawer link strip. Older saved items that only
  stored an activity URN have their source URL backfilled automatically.

### Fixed

- Live inline captures now store a canonical source URL and activity URN by
  reading `/posts/<slug>-activity-<digits>` permalinks, clipboard payloads and
  nested post content, instead of showing `Source URL unavailable`.
- Live inline screenshots no longer fail silently due to missing visible-tab
  capture permission; the extension now declares `<all_urls>` host permission
  so `chrome.tabs.captureVisibleTab` works from the in-page save button.
- Dashboard cards and the detail drawer now show a clear **Screenshot
  unavailable** fallback (with an Add image action in the drawer) when an item
  claims a screenshot but its stored blob is missing, instead of an endless
  loading skeleton.

## [0.1.3] - 2026-12-25

### Added

- Complete post screenshots: the inline **Save to PostVault** action now scrolls
  the post into view, temporarily hides LinkedIn's sticky top bar, and stitches
  consecutive overlapping viewport segments top-to-bottom when a post is taller
  than the viewport (capped at four viewport heights). The stitched image is
  saved at low resolution (max 800px wide JPEG, quality ~0.68), the original
  scroll position and sticky bar are restored, and a failed later segment keeps
  the structured post record plus the segments already captured. The button
  shows `Saving…` while the segments are captured.
- Dark mode for the dashboard and side panel, defaulting to light. A small
  sun/moon icon in the dashboard sidebar footer toggles the palette, and a
  matching icon in the side-panel header shares the same saved theme. The theme
  persists in `chrome.storage.local`, syncs live between open dashboard and
  side-panel pages, and is applied before first paint so there is no flash of
  the wrong theme on load. LinkedIn itself and the capture notice are unchanged.

### Changed

- Capture confirmation notice timing is now 2 seconds visible followed by a
  0.25-second fade (previously about 3 seconds), per owner confirmation.

## [0.1.2] - 2026-12-25

### Added

- Compact **Recent saves** list in the side panel: up to 10 newest-first
  saved posts with author, short excerpt, relative save time, and a small
  low-resolution screenshot thumbnail when the post has a screenshot
  (indicator placeholder otherwise). The list live-refreshes after saves and
  shows on any side-panel tab once saves exist.
- Clicking a recent-save row opens that post in the dashboard drawer.
- Transient top-right capture confirmation notice on LinkedIn after a
  successful inline save, naming the author (for example,
  `Post by "Maya Chen" was captured`), with neutral fallback wording when
  no author is available. Duplicate saves say the post was already saved;
  failed saves show an error notice instead. The notice auto-dismisses after
  a few seconds and never appears inside the cropped post screenshot.

## [0.1.1] - 2026-12-25

### Added

- Per-post screenshot capture from the same inline **Save to PostVault** button:
  the background worker captures the visible tab, crops to the post's reported
  bounds, stores the image with the saved item, and queues on-device OCR.
- Live LinkedIn feed extraction for current `[role="listitem"]` cards,
  "Feed post" headings, and author labels exposed through post control-menu
  aria-labels.
- Outbound link resolution for LinkedIn `/safety/go/?url=...` redirect wrappers,
  storing direct destination URLs instead of redirect URLs.
- Full saved post text in the dashboard detail drawer alongside screenshots.
- Deduplication of inline captures by canonical source URL, activity URN, then
  normalized author and text.
- Version display in the dashboard Settings/about section and side panel, with a
  numeric version synced from `package.json` into the built manifest.
- This changelog and the versioning convention behind it.

### Changed

- The side panel is now a compact LinkedIn connection/status launcher with links
  to the feed and dashboard; it no longer contains a scanner list or editor.
- Inline capture excludes nested comments, preserves complete post text, and
  reports missing fields beside the post action while retaining partial data.
- Inline captures enqueue the local OCR processing pipeline when a screenshot is
  stored.
- Automated coverage expanded to 105 unit tests (including version/manifest
  sync checks) and 21 E2E steps.

### Fixed

- **Inline button did not appear on live LinkedIn:** detection now handles
  current feed markup and dynamically loaded posts.
- **Post text and links were missing or incomplete:** extraction now uses live
  text boxes, author labels, comment exclusions, and canonical post URLs.
- **Redirect URLs were stored as links:** LinkedIn safety redirects resolve to
  their final destinations.
- **Dashboard cards hid post text when a screenshot existed:** stored post text
  remains visible and full text is available in the detail drawer.
- **Screenshot failures could lose structured content:** capture failures report
  "Screenshot unavailable" while the post record remains saved.
- **Unwanted side-panel scanner/editor behavior:** the non-functional scanner
  UI and page-link fallback were removed.

### Removed

- Side-panel "Visible on this page" scanner, selection hero, scanner rescan
  control, quick editor, and "Save this page as a link instead" fallback.

## [0.1.0] - 2026-12-24

### Added

- Initial personal-use Chrome extension for saving LinkedIn posts into a local
  library.
- Inline per-post save action and structured capture of post text, author,
  source URL, and direct outbound links.
- Local dashboard with search, notes, tasks, reminders, tags, and three
  auto-assigned categories (Learning, Action/Task, Job Opportunity) with
  owner-editable multi-assignment.
- On-device OCR with Tesseract.js, local tag suggestions, optional
  user-configured AI enrichment, and backup/restore.
