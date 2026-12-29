# PostVault — Project Aim & Architecture Brief

**Status:** Working product brief for version `0.1.20` on branch `feat/postvault-inline-capture` (baseline `678b703`, `0.1.19`). Built through `0.1.20`: inline per-post save with complete stitched screenshots and pre-screenshot source-URL resolution; save-first capture, right-click selected-text fallback, and the isolated LinkedIn adapter (`src/linkedin/adapter.ts` + `src/linkedin/save.ts`); author profile enrichment and display (local photo cache, full headline, country flag); profile PDF snapshots (capture, Profiles view, diff, side-panel Recent saves) with bidirectional saved-post/profile navigation (REQ-23); local deadline detection; Google Drive sync and JSON backup/restore; paginated low-memory dashboard; shared light/dark themes; compact side panel. Remaining work: owner live Chrome verification of profile PDF Stories 2 & 3, author enrichment, and the `0.1.19` bidirectional links; plus `postvault-fix-v2` Step 5 (sanitized real-markup fixtures). The profile PDF missing-elements report was reviewed by the owner, accepted as good enough, and closed without changes. See [CHANGELOG.md](CHANGELOG.md).
**Updated:** 2026-12-29
**Purpose:** Record PostVault's personal-use goal, expected behavior, current design, versioning convention, working rules, and remaining work. The architecture below distinguishes implemented behavior from requested work not yet built.

## 1. Aim

PostVault helps its owner save useful LinkedIn posts and profiles, then find value in them later instead of losing them in a busy feed or a pile of browser bookmarks. The primary flow is one click on the inline **Save to PostVault** button displayed on each individual post in the feed: save that post's available text, author, and direct outbound links, record its source link when a real one is found, and attach a complete low-resolution screenshot of the post. Saving never depends on resolving the source URL or on author profile enrichment; missing fields are supplementary metadata the owner can add later. The owner can add personal context or a follow-up, then find posts later by searching content, author, topic, image text, deadlines, or notes. The dashboard groups saved content into needs such as learning, action/task, job opportunity, and events.

The second flow saves a complete LinkedIn personal profile (`/in/<slug>/`) as a timestamped A4 PDF snapshot with structured Experience, Education, and Licenses & Certifications data, so the owner can track profile history and compare changes over time.

**Draft product promise:** “Save the ideas worth keeping. Find them again when they matter.” This is a proposed summary, not a tagline decision.

**Audience:** the owner is the end user. This is a private, personal-use Chrome extension; a public or commercial launch is out of scope.

## 2. Intended user experience

A user should be able to:

1. Click the inline **Save to PostVault** button displayed on each individual LinkedIn feed post; capture that post, not the whole feed or page. The action captures available author, text, links, and activity URN before any menu interaction, resolves the source URL inside the click gesture before the stitched screenshot (bounded to 1.8s; non-fatal on failure), and never lets a lookup failure discard the save.
2. Keep useful context: author name, cached profile photo or initials, full headline, and country flag when known; full readable post text; resolved outbound links; save date; a real source link when available or owner-added (never guessed or constructed); detected deadlines; and a complete low-resolution screenshot of the selected post (stitched from viewport segments when taller than the screen, capped at four viewport heights).
3. Add a missing or corrected source URL later in the dashboard drawer; the value must be a valid http(s) URL.
4. Save selected text from a LinkedIn page through a right-click fallback action when the inline button or LinkedIn selectors do not match; the page address becomes the source URL only on `/posts/` or `/feed/update/` pages.
5. Add a private note, personal takeaway, tags, a task, or a reminder, and see automatically detected deadlines highlighted and collected in a Deadlines view.
6. Return to a personal library and search or filter saved items; browse a paginated card grid that stays responsive with large libraries.
7. Rely on local deterministic tags and categories, with on-device OCR disabled automatically on the full post screenshot (the OCR pipeline and existing OCR storage remain; automatic OCR is intended only for actual image attachments if added later).
8. Back up the library to JSON and restore it, including screenshots, and sync the database to `PostVault/` and screenshots to `PostVault/Screenshots/` in the owner's Google Drive while keeping IndexedDB as the fast local offline cache.
9. See a dashboard organized into Saved posts, Profiles, Deadlines, Tasks, Reminders, Tags, and the four local categories (Learning, Action/Task, Job Opportunity, Event).
10. Track an actionable post in an in-app task list while keeping the task connected to the saved post and its available content/source.
11. See up to 10 recently saved items (posts and profile PDF snapshots combined, newest-first) in the side panel; clicking a post opens the dashboard drawer, and clicking a profile snapshot opens it in the Profiles view.
12. See a top-right confirmation notice after inline capture or profile snapshot capture, naming the captured author or saved profile; errors and duplicates use distinct wording.
13. See the author's cached photo (or initials fallback), full headline, and country flag in dashboard cards/detail drawer, and the flag in side-panel Recent saves, with enrichment running in the background and never delaying or breaking a save.
14. From a LinkedIn `/in/` profile, click **Save Profile Snapshot** to capture a complete multi-page A4 PDF (main profile plus Experience, Education, and Licenses & Certifications) with LinkedIn chrome excluded, store it locally, and review/compare/download/delete snapshots in the dashboard Profiles view.

PostVault may suggest tags locally from hashtags, known topics, repeated words, and existing OCR text. The user can add or dismiss tags. Optional AI is off by default and creates a summary and tag suggestions only when the user enables and configures their own provider (BYOK); no separate consent prompt is required. Tasks and reminders are lightweight ways to act on a saved post; Chrome notifications are sufficient for reminders.

## 3. Expected outputs

### For the user

- A saved item in the PostVault library, linked back to its real LinkedIn source when available; the owner can add or change that URL later when missing.
- A complete low-resolution screenshot of the selected post when capture succeeds (stitched for tall posts); screenshot failure leaves the structured record usable and reports "Screenshot unavailable."
- Email-style local tags and deterministic categories, plus optional AI summary and tag suggestions only when AI is enabled and configured.
- Search results, tag views, deadline view, task/reminder views, and a portable backup file; Google Drive sync to `PostVault/` and `PostVault/Screenshots/` when configured.
- Saved profile PDF snapshots grouped by profile, with open/download/delete, name/headline search, matching saved-post counts and links, back-links from matching saved posts to the profile, and consecutive change summaries (Added / Changed / Removed or “No changes detected”).
- A country flag beside the author's name and cached photo/headline where known; omitted cleanly when unknown.

### Recent saves and capture feedback

- A compact **Recent saves** list in the side panel showing up to 10 recent items newest-first: saved posts (author, excerpt, relative save time, low-res screenshot thumbnail or placeholder) and saved profile snapshots (Profile PDF badge), live-refreshing after saves. Clicking a post opens the dashboard drawer; clicking a profile snapshot opens Profiles focused on that snapshot.
- A transient top-right capture notice on LinkedIn, for example `Post by "Maya Chen" was captured`, falling back to `Post captured`; duplicate saves show `Post by "<author>" was already saved` and failures show an error notice instead. The notice stays visible for 2 seconds and fades out over 0.25 seconds.
- A profile capture progress state plus a profile-named confirmation notice; failed or canceled profile captures restore the page, leave existing snapshots intact, and show an error when the tab is still open.

### For a dependable first release

- A buildable Chrome extension package that can be loaded in Chrome.
- A clear, friendly first-use path for installing it, saving a post or profile, and finding it again.
- Reliable local saving, editing, search, backup, restore, and Drive sync.
- Understandable errors when browser access, screenshot capture, capture permissions, profile capture, Drive sync, OCR, reminders, or AI cannot complete.
- Tests for core behavior and real-browser checks of the main save-to-find journey, plus owner live checks on current LinkedIn.
- User-facing privacy and data-handling explanations that match the actual implementation.
- A visible version number and changelog that track changes, fixes, and improvements.

## 4. Design principles

1. **Personal library first:** Saved posts and profile snapshots are the center; capture and AI support them.
2. **Local-first by default:** Core saving and organization do not require a PostVault account or server. Local IndexedDB is the fast source for the dashboard; Google Drive sync is optional and explicit.
3. **Be honest about network use:** Optional AI is not local; AI is off by default and runs only after the owner enables and configures a provider (BYOK). When enabled, it may send post text, user-provided context, and a screenshot if vision is enabled to that endpoint. Google Drive sync sends the library database and screenshots only when the owner triggers it. Author enrichment reads LinkedIn profile pages using the owner's existing session. No separate consent prompt is required.
4. **User remains in control:** Automatic and AI tags are suggestions. Let the owner edit or remove entries, add a missing source URL later, and explicitly delete snapshots.
5. **Graceful degradation:** If screenshots, OCR, notifications, URL lookup, author enrichment, or AI fail, keep the saved item usable and explain what happened. Saving a post never depends on resolving its source URL, author details, or profile enrichment; missing metadata never blocks saving.
6. **Portable data:** The owner can export and restore posts as JSON and sync to Google Drive; profile snapshots remain local in this release.
7. **Respect the source website:** Read only what is needed to save a post or profile; do not automate posting, liking, messaging, or other social actions. Do not construct or guess a URL.

### Working rules for feature changes

These rules apply to every coded change in this repository and must be followed by any implementation agent:

1. **List before coding:** Before changing code, list the existing files and functions that will be changed.
2. **Protect the save path:** Add features without changing the existing LinkedIn save path unless required. If the save path must change, stop and tell the owner why before changing it.
3. **Verify and hand off:** Afterwards, run existing tests and tell the owner exactly what to check on the live LinkedIn page.

Report every item as **automated pass**, **live pass**, or **unverified**, and mark a LinkedIn change Done only after its live check passes.

## 5. High-level architecture (current implementation)

PostVault is a Chrome Manifest V3 extension. Its current responsibilities are divided as follows:

| Part | Responsibility |
| --- | --- |
| LinkedIn page helper | `src/content.ts` detects eligible posts, attaches the inline **Save to PostVault** button in a shadow root, extracts available author/text/links/URN through `src/linkedin/adapter.ts`, resolves real source URLs inside the click gesture before screenshot capture, orchestrates the stitched full-post screenshot (scroll into view, temporarily hide sticky top bar, overlapping viewport segments, restore scroll), hides its own button during capture, handles dynamic feed posts, and shows capture notices. It also extracts author avatar and feed headline. |
| LinkedIn adapter/save split | `src/linkedin/adapter.ts` holds LinkedIn selectors and page-reading helpers; `src/linkedin/save.ts` is the selector-free save client accepting partial data. Failure-step logging names the step without logging post text. |
| Clipboard hook | `src/clipboard-hook.ts` runs in the MAIN world at `document_start`, wraps clipboard writes and legacy copy events, and posts a captured link only while a lookup is pending. It supports “Copy link to post” during pre-screenshot URL resolution and post-save fallback enrichment. |
| Background worker | `src/background.ts` validates and deduplicates post data (by real URL, activity URN, or matching author + post text when URL/URN are absent), serves visible-tab capture requests, stores item + screenshot atomically, queues processing, schedules reminders, attaches late URLs, enriches/caches author profiles, backfills matching posts, serves profile snapshot capture/storage handlers, and routes messages among page scripts, side panel, dashboard, offscreen OCR, and Drive helpers. |
| Author enrichment helpers | `src/lib/author-profile.ts` normalizes canonical `/in/` keys, parses SSR profile HTML, merges non-destructively, and applies cached data. `src/profile-location.ts` is a passive reader on `/in/` pages that caches rendered top-card name/headline/location/photo without extra network requests. `src/lib/country.ts` maps locations to ISO-2 country codes. |
| Profile snapshot helper | `src/profile-snapshot.ts` mounts the **Save Profile Snapshot** action on `/in/` routes: on other people's profiles inline right of the name and right of **More** (reattaching after re-renders), with the floating bottom-right button on own profiles (**Resources**) and as fallback. It pre-scrolls and captures the active profile column, triggers LinkedIn's own **Save to PDF** within the click gesture, hides/restores page chrome and scroll, and reports progress/errors/confirmation. `src/lib/profile-parser.ts` parses structured sections; `src/lib/profile-pdf.ts` merges visual A4 pages with LinkedIn's PDF via `pdf-lib`. |
| Side panel | Shows connection status, launcher for LinkedIn/dashboard, theme toggle, and a compact Recent saves list merging up to 10 newest saved posts and profile snapshots; live-refreshes. |
| Capture confirmation | Transient top-right shadow-DOM notice with neutral, duplicate, already-saved, and error variants, plus profile snapshot notices; 2s visible + 0.25s fade for post capture; never appears in screenshots. |
| Per-post screenshot capture | Implemented in the inline save action: scrolls the post into view, hides LinkedIn's sticky top bar, captures overlapping viewport segments, stitches on canvas capped at four viewport heights, downscales to max 800px wide JPEG (~0.68 quality), and restores scroll/chrome. Background validates the stitched image and keeps a visible-bounds crop fallback. Failure never discards text or links. |
| Dashboard | Sidebar views: **Saved posts**, **Profiles**, **Deadlines**, **Tasks**, **Reminders**, **Tags**, plus categories Learning, Action/Task, Job Opportunity, Event. Saved posts use a paginated grid (36 cards/page, smooth infinite scroll + Load more), viewport-lazy screenshot blobs, memoized cards, and deferred search. Detail drawer exposes full post text, editable source URL, links, screenshot fallback, notes/takeaway, tasks, tags, reminders, and AI/processing states. Profiles view groups snapshots by canonical profile URL newest-first with search, open/download, diff, delete, matching saved-post links, and highlighted latest snapshots when opened from a post back-link. Matching post cards and the Detail Drawer expose **View saved profile** links (REQ-23). |
| Local database | `src/lib/db.ts` uses IndexedDB (`DB_VERSION = 2`): `items`, `screenshots`, `profileSnapshots`, `profileSnapshotPdfs`. Atomic item + screenshot saves and atomic snapshot + PDF saves. JSON backup/restore and Drive sync operate on post items/screenshots and preserve local profile snapshot stores. Shared theme preference lives in `chrome.storage.local` with a synchronous localStorage mirror for no-flash loads. |
| Local processing | Deterministic topic/keyword tags, categories, and deadline extraction (`src/lib/deadlines.ts`) run locally. Automatic OCR on full post screenshots is disabled (`ocr.status = 'skipped'`); the on-device Tesseract OCR pipeline remains available in the background/offscreen page for future attachment-scoped use. |
| Optional AI connection | Calls a user-configured OpenAI-compatible chat-completions endpoint for summaries and tags; a network feature, not local processing. |
| Backup/restore and Google Drive | `src/lib/backup.ts` exports/imports items and screenshot metadata/blobs as JSON; `src/lib/gdrive.ts` syncs `postvault-db.json` to `PostVault/` and screenshots to `PostVault/Screenshots/`, restoring into local IndexedDB. Drive OAuth uses `prompt=select_account` so the owner chooses the account each time. |

Not built yet / remaining:

- Sanitized real-markup fixtures for one feed card and one post page, including no-URL and no-matching-button cases (`postvault-fix-v2` Step 5).
- Automatic OCR scoped to actual LinkedIn post image attachments only (automatic full-screenshot OCR is disabled; this narrower version is not built).
- Any future profile snapshot backup/Drive sync or retention cleanup (explicitly out of scope in the profile PDF epic; snapshots remain local until a follow-up).
- Owner live Chrome verification of profile PDF Stories 2 & 3 and author profile enrichment, and pending live checks noted on Trello cards.

### How LinkedIn feed posts are loaded and extracted

The content script runs on `https://*.linkedin.com/*` at `document_idle`. It does not scan only once: a `MutationObserver` watches the page for added nodes and attribute changes (`class`, `data-urn`, `data-id`, `data-sdui-anchor-id`, `id`, `href`), and a short debounce re-runs `syncInlineSaveActions()` so posts loaded later by scrolling or feed pagination receive their own button.

Verified current LinkedIn markup includes:

```html
<main data-testid="mainFeed">
  <div role="listitem">
    <h2>Feed post</h2>
    <span data-sdui-anchor-id="feed-header-urn:li:activity:7542137824561709056-0"></span>
    <button aria-label="Open control menu for post by Saquib Sam">…</button>
    <div data-testid="expandable-text-box">Post text…</div>
    <a href="https://www.linkedin.com/safety/go/?url=…">Outbound link</a>
  </div>
</main>
```

The extraction flow is:

1. Find post candidates through live semantic selectors (`[data-testid="mainFeed"] [role="listitem"]`, "Feed post" headings, post control-menu aria-labels, `[data-testid="expandable-text-box"]`) alongside feed-header anchors (`data-sdui-anchor-id` containing `urn:li:activity:`, `urn:li:share:`, or `urn:li:ugcPost:`) and legacy post selectors.
2. Read the activity ID from attributes with `/urn:li:(?:activity|share|ugcPost):\d+/`, including prefixed values such as `feed-header-urn:li:activity:...-0`.
3. Promote the post root carefully without crossing into another post's activity URN or comments, excluding comment containers so comment text is never saved as post text.
4. Read the author from post control-menu aria-labels (`Open control menu for post by …`, `Hide post by …`, `Save/Unsave post by …`), falling back to actor markup/header text; also capture available author profile URL (`/in/...`), visible headline, and avatar URL. Read post text from `[data-testid="expandable-text-box"]` (preserving line breaks and numbered lists, with trailing "see more" removed). Read outbound links and resolve `/safety/go/?url=…` wrappers to final destinations, storing only direct HTTP(S) links outside LinkedIn.
5. Skip duplicate containers and URNs, then inject one inline **Save to PostVault** button (inside a shadow root) in its own stable block row above the post. No dynamically generated `componentkey` or hashed CSS class is used for the primary lookup.

Legacy selectors and fallback text/author extraction remain for older markup. Missing text, author, source URL, or activity IDs degrade gracefully; the save path reports missing fields instead of inventing content. If none of post text, source URL, author, or outbound link is captured, no item is created (Story 1 REQ-08). Right-click **Save selection to PostVault** saves selected text as a fallback without relying on LinkedIn selectors; it records the page URL only on `/posts/` or `/feed/update/` pages.

### Simplified data flow

1. The owner clicks the inline **Save to PostVault** button displayed on one LinkedIn post in the feed.
2. The page helper extracts that post's available author, full text, resolved direct outbound links, URN, and bounds before any post-menu interaction. Inside the click gesture, it attempts to resolve the real source URL in order: page address on a main `/posts/` or `/feed/update/` page → real post link inside the card → card `...` menu “Copy link to post” captured via the MAIN-world clipboard hook (bounded to 1.8s; logged via `console.info` without post text, menu closed; non-fatal). It re-finds the live card if LinkedIn re-renders after the menu action.
3. It hides its own button and LinkedIn's sticky top bar, scrolls the post into view, and captures consecutive overlapping viewport segments with the background worker's `chrome.tabs.captureVisibleTab` responses, stitching them on canvas (downscaled to max 800px wide JPEG, capped at four viewport heights), restoring the sticky bar and original scroll position. If stitching cannot produce an image, a visible-bounds fallback crop is attempted.
4. The background worker rejects captures with no post text, source URL, author, or outbound link, preserves partial captures with missing-field feedback (for example `missing: source URL` or `missing: outbound links`), and deduplicates by real source URL, activity URN, or normalized author + post text only when both author and text are present. A post saved without a URL can have its source URL added later in the drawer.
5. If pre-screenshot resolution failed, a post-save URL enrichment fallback attaches a URL to the same saved record via `ATTACH_POST_URL` using the same lookup order (3s timeout, one lookup at a time, LinkedIn post links only); failure leaves `missing: source URL`.
6. The background worker validates the screenshot (or captures the visible-bounds fallback), stores the item and screenshot blob atomically in IndexedDB, and runs local deterministic tags/categories/deadline detection. Failed processing leaves the item usable.
7. After the save response is produced, author enrichment is scheduled fire-and-forget on a detached `setTimeout(..., 0)` with `try/catch` and `.catch(() => undefined)`. One throttled, serialized background lookup per canonical `/in/` author profile fetches the full headline, location/country, and photo using the owner's LinkedIn session; the photo is cached locally as a 96px JPEG data URL (max 48KB) in `chrome.storage.local` under `postvault.authorProfileCache` (7-day TTL, legacy country-cache migration), merged non-destructively, and backfilled onto all matching saved posts by that author. Incomplete results never erase existing data and enrichment can never delay, mutate, or fail the save.
8. If the owner enabled AI (off by default, BYOK), relevant content can be sent to the configured provider for a summary and tag suggestions. No separate consent prompt is required.
9. Auto-OCR on the full post screenshot is skipped (`ocr.status = 'skipped'`); local tags/categories/deadlines still process the saved content. Existing OCR text remains searchable if present.
10. The inline button reports saved, already-saved, missing-field, screenshot-unavailable, or failure status, and a transient top-right notice names the captured author (or says `Post captured`, already saved, or failed), staying visible for 2 seconds and fading over 0.25 seconds.
11. The owner opens the side-panel Recent saves list (up to 10 newest items combining posts and profile snapshots) and clicks a row to open the relevant post drawer or profile snapshot, searches/filters the paginated dashboard, edits an item (including adding/fixing a missing source URL), exports/restores a JSON backup, syncs to Google Drive, or toggles the shared light/dark theme.
12. On a LinkedIn `/in/<slug>/` profile, the owner clicks **Save Profile Snapshot** (on other people's profiles, rendered inline right of the person's name and right of **More**; on own profiles and as fallback, floating bottom-right). The helper pre-scrolls/hydrates the profile sections, hides page chrome, and triggers LinkedIn's **Resources/More → Save to PDF** inside the click gesture; the background intercepts the downloaded PDF, captures the visual profile column top-to-bottom, merges both with `pdf-lib`, parses structured Experience/Education/Licenses & Certifications entries, and stores metadata + PDF atomically. If Experience, Education, and Licenses & Certifications are unchanged versus the latest snapshot (including headline-only edits), option A dedup keeps the existing PDF and updates `lastCheckedAt` instead of storing a duplicate blob. Failure/cancel leaves no snapshot, cleans up listeners, and restores scroll/chrome.

## 6. Data and privacy expectations

- **No PostVault account/server is part of the current core design.** The current repository does not show a PostVault backend.
- Saved records, outbound links, notes, tags, category assignments, task/reminder details, OCR text, screenshots, and profile snapshots/PDFs stay in browser extension storage. Local IndexedDB is the fast offline library cache.
- Browser storage is tied to a browser/profile and can be lost when browser data or the extension is removed. Backups and optional Drive sync matter; explain this to users.
- **Google Drive sync is built (`0.1.15`) and opt-in.** When triggered, it writes the library database to the owner's Google Drive in `PostVault/` and screenshots as individual files in `PostVault/Screenshots/`, while IndexedDB remains the fast local offline cache. This is the owner's own cloud storage, not a PostVault service; OAuth uses `prompt=select_account` and the Drive redirect URI is shown in Settings. Profile snapshots are not included in post backup/restore or Drive sync.
- **Optional AI is off by default and uses the owner's own provider (BYOK).** The owner decided no separate consent prompt is required; enabling and configuring a provider is the opt-in. The AI prompt can include post text, note, comment/takeaway, OCR text, and an open task; it may include the screenshot when vision is on. The provider may handle this data under its own policies, so Settings states what leaves the browser.
- The AI API key is held in Chrome local extension storage. Review security implications before public release.
- **Author enrichment reads LinkedIn profile pages using the owner's current session.** It runs one throttled background lookup per canonical author `/in/` profile and caches name/headline/location country/photo data locally in `chrome.storage.local` (`postvault.authorProfileCache`, 7-day TTL; resized photo data URL). Passive `/in/` visits also read the rendered top-card fields without extra network requests. It does not log post text or perform social actions. Profile capture uses LinkedIn's own **Save to PDF** download plus active-tab capture of the profile column and stores results locally; no `chrome.debugger` permission is required.
- The extension declares LinkedIn access, `<all_urls>` host permission (needed for `chrome.tabs.captureVisibleTab` from the in-page button and profile capture), `downloads` (profile Save-to-PDF interception), `identity` (Google Drive OAuth), `contextMenus` (selection fallback), `sidePanel`, `storage`, `unlimitedStorage`, `alarms`, `notifications`, `offscreen`, `activeTab`, and `scripting`. Keep permission prompts and explanations narrow and understandable.
- Backup files and Google Drive files may contain personal notes and screenshots; treat them as private user data.

## 7. First-release scope boundaries

**In scope (built through `0.1.20` unless noted):** saving LinkedIn posts from the inline per-post button with pre-screenshot URL resolution, post-save fallback enrichment, and owner-added source URLs later; right-click selected-text fallback save; LinkedIn adapter isolation; complete stitched post screenshot capture with graceful fallback; compact side-panel Recent saves list (posts + profile snapshots, max 10) with low-res thumbnails and click-through; top-right confirmation notice and profile snapshot notices with 2s + 0.25s post-capture timing; shared persisted dark mode; local library, paginated dashboard, and search; notes, tags, deterministic categories including Event, and deadline detection/view; OCR pipeline (automatic full-screenshot OCR disabled; attachment-only automatic OCR still requested); tasks/reminders with Chrome notifications; optional AI off by default and BYOK with no separate consent prompt; JSON backup/restore; Google Drive sync/restore; author profile enrichment and display (photo, full headline, country flag); profile PDF snapshots with Profiles view, change summaries, delete/download/search, matching-post links, bidirectional post-to-profile links (REQ-23), inline other-profile save placement right of the name and right of **More** (REQ-24, temporary both-locations comparison), and side-panel inclusion; clear setup, permissions, privacy information, and error states; visible versioning and changelog. Items described as not built yet are not promised for this release.

**Not currently promised:** automatic OCR scoped to actual post image attachments (not built); sanitized real-markup fixtures (`postvault-fix-v2` Step 5, not built); profile snapshot backup/Drive sync or automatic retention cleanup; third-party cloud sync outside the owner's Google Drive; a PostVault account or hosted database; reliable capture of every LinkedIn content type (site changes may affect extraction); access to content the user cannot normally access; automated LinkedIn social actions; AI without an external provider; guaranteed reminders when Chrome is closed or browser notifications are unavailable; a side-panel scanner or editor.

Revisit these boundaries only if the product goal changes.

## 8. What is known today

- The repository contains a Chrome Manifest V3 extension with the LinkedIn page helper, clipboard hook, adapter/save split, passive profile reader, profile snapshot helper, side panel, dashboard, background worker, local data libraries, and offscreen OCR page.
- The per-post control is an inline **Save to PostVault** button that captures available post text, author (name/profile URL/headline/avatar), resolved outbound links, URN, and screenshot. Source URL is resolved inside the click gesture before the screenshot (bounded 1.8s) with a post-save fallback; if both fail, `missing: source URL` is reported and the record is still saved with owner-editable URL.
- Right-click **Save selection to PostVault** saves selected text on any LinkedIn page; it records the page as source URL only on `/posts/` or `/feed/update/` pages.
- The side panel is a compact connection/status launcher plus Recent saves list merging up to 10 newest saved posts and profile snapshots with author/excerpt/time/thumbnail or Profile PDF badge and click-through to the drawer or Profiles view.
- After a successful inline save, a top-right notice names the author (`Post by "Maya Chen" was captured`), falls back to `Post captured`, says `Post by "<author>" was already saved` for duplicates, or `Could not save this post` on failure; it stays visible for 2 seconds and fades over 0.25 seconds. Profile snapshot capture has its own progress and profile-named confirmation/error notices.
- IndexedDB (`DB_VERSION = 2`) stores post items, screenshot blobs, profile snapshot metadata, and profile snapshot PDF blobs separately, with atomic writes for posts and snapshots. JSON backup/restore and Google Drive sync target post items/screenshots only and preserve local profile snapshot stores. Author profile cache lives in `chrome.storage.local` with 7-day TTL and legacy country-cache migration.
- Dashboard sidebar views: **Saved posts**, **Profiles**, **Deadlines**, **Tasks**, **Reminders**, **Tags**, and categories **Learning**, **Action/Task**, **Job Opportunity**, **Event**. Saved posts support notes/takeaway, tags, tasks, reminders, owner-editable categories and source URL, full text, links, screenshot fallback, deadline badges, and top-of-card **Open original post** links. Cards show cached author photo/initials, country flag, and headline; the drawer shows photo/flag/full headline. Matching posts show **View saved profile** on the card and in the drawer, opening Profiles with the latest snapshot highlighted.
- The dashboard Profiles view groups snapshots by canonical `/in/` URL newest-first, searches by profile name/headline across snapshots, opens/downloads with `YYYY-MM-DD-HHmmss` filenames, deletes single snapshots with recomputed diffs, shows Added/Changed/Removed or “No changes detected” between consecutive snapshots (Experience/Education/Licenses & Certifications only), shows matching saved-post counts/links, and highlights a profile snapshot when navigated from a matching post.
- The dashboard and side panel default to light and share a persisted dark palette toggled from the sidebar footer or side-panel header; theme is mirrored before first paint to avoid flash. LinkedIn itself is not restyled, and capture notices keep their dark toast styling.
- Dashboard performance scales with large libraries via 36-card pagination with infinite scroll/Load more, viewport-scoped lazy screenshot loading, `React.memo` cards, and deferred search.
- **Requested backlog/not built yet:** `postvault-fix-v2` Step 5 (sanitized real-markup fixtures for one feed card and one post page); automatic OCR scoped only to actual post image attachments. Profile snapshot follow-ups (backup/Drive sync, retention) are out of scope until a new request.
- **Verification status (2026-12-29, `0.1.20`):** `npm run typecheck` passed; `npm test` passed 19 files / 176 tests; `npm run build` succeeded (`0.1.20`, includes `profile-snapshot.js`); `npm run test:e2e:profile` passed 18/18 checks (profile Stories 2–3, Option A dedup, failure recovery, reload persistence, side-panel profile rows, EmptyState cleanup, REQ-23 bidirectional post/profile links from card and drawer, and REQ-24 inline placement right of name and right of **More**, reattach after re-render, own-profile floating fallback, and both inline buttons triggering capture). Main post E2E (`npm run test:e2e`) passed all 28 steps on the mock fixture, including pre-screenshot real URL resolution, skipped automatic full-screenshot OCR with manual re-run coverage, partial URL-only capture, `Saved posts` navigation, and sidebar scrolling. Owner live Chrome checks remain pending for profile PDF Stories 2 & 3, author enrichment, the `0.1.19` bidirectional links, and the `0.1.20` inline save-button placements on other people's profiles; the owner reviewed the profile PDF missing-elements report, accepted the saved PDF output as good enough, and closed the Trello bug without changes. Live behavior on current LinkedIn is not assumed beyond earlier owner checks.
- **Recent fixes (through 2026-12-29):** author profile enrichment detached fire-and-forget after save; inline save extracts fields before post-menu interaction, resolves source URL pre-screenshot inside the click gesture, re-finds the live card after rerenders, and logs skipped lookup steps via `console.info`; deadline regex recognizes wording such as “Registration closes 25 January 2027”; sidebar label Library renamed to Saved posts; profile snapshot option A dedup updates `lastCheckedAt` on unchanged sections and excludes headline-only edits; automatic full-screenshot OCR disabled in `0.1.12`; unified `Saved posts`/Profiles/Deadlines/Tasks/Reminders/Tags navigation and paginated dashboard in `0.1.13`–`0.1.16`; Google Drive sync with account chooser in `0.1.15`; author country flag in `0.1.14`; dashboard sidebar scrolls on short viewports so navigation and Settings stay reachable.
- The project is on GitHub branch `feat/postvault-inline-capture`. Release history is recorded in `CHANGELOG.md`; `0.1.20` is the current working release (baseline commit `678b703`, `0.1.19`). BMad artifacts live under `_bmad-output/`; profile PDF epic stories and author story are in Review in Trello pending owner live checks, and the profile PDF missing-elements bug was accepted by the owner and moved to Done without changes.
- Versioning and change tracking are defined in [CHANGELOG.md](CHANGELOG.md). Current pre-stable version is `0.1.20`; Chrome displays the numeric manifest version. `package.json` is canonical, `src/manifest.json` and `package-lock.json` are synced, and tests enforce package/manifest/changelog sync.

## 9. Decisions

Settled decisions:

- **Save path and source URL:** capture fields and resolve a real source URL before the stitched screenshot inside the click gesture (1.8s bound, non-fatal); keep post-save URL enrichment as fallback; save even when URL/author details are missing and name missing fields; source URL is supplementary data, never guessed or constructed, and can be added later in the dashboard drawer.
- **Author enrichment isolation:** author profile lookup runs strictly parallel/fire-and-forget after the save response and can never delay, mutate, or fail a post save. Incomplete profile data never erases existing data. Passive `/in/` visits refresh the local cache.
- **Author cache/display:** cache canonical `/in/` profile data (full headline, location country, resized 96px JPEG photo data URL) locally in `chrome.storage.local` with 7-day TTL and legacy country migration; show cached photo (initials fallback), country flag, and full headline in cards/drawer (flag in side-panel rows).
- **Profile PDF approach:** active-tab full-page column visual capture + LinkedIn's built-in Save to PDF merged with `pdf-lib`; no `chrome.debugger`; capture starts inside the user gesture to avoid popup blocking; single-flight session guard and cleanup.
- **Profile snapshot dedup (Option A):** re-capture compares Experience, Education, and Licenses & Certifications only against the latest snapshot; unchanged sections keep the existing PDF and update `lastCheckedAt` (headline-only edits do not create a snapshot); changed sections create a new distinct snapshot; earlier snapshots are never overwritten except explicit delete.
- **Profile snapshot scope:** personal `/in/` profiles only; company pages excluded; snapshots/PDFs stay local and out of post JSON backup/Drive sync; side panel includes saved profile snapshots (REQ-22); dashboard empty-state “Try it with demo data” button removed; matching saved posts link back to the saved profile from cards and the Detail Drawer (REQ-23); other people's profiles show inline **Save Profile Snapshot** buttons right of the name and right of **More** (REQ-24, both kept temporarily for owner comparison), while own profiles and anchor-less pages keep the floating button.
- **AI:** off by default; optional BYOK summaries, tags, and vision only after the owner configures a provider; no separate consent prompt required.
- **Reminders/notifications:** Chrome notifications are sufficient.
- **OCR:** automatic OCR on full PostVault post screenshots is disabled; automatic OCR scoped only to actual post image attachments is requested but not built.
- **Google Drive storage:** sync the PostVault database to `PostVault/` and screenshots to `PostVault/Screenshots/`; local IndexedDB remains the fast offline cache; account chooser on every sync/restore.
- **Deadlines:** detect local date wording such as “Registration closes 25 January 2027” (optional subject + closes without requiring on/by), badge cards, and provide a sorted Deadlines view.
- **Feature-change working rules:** before coding, list files/functions to change; add features without changing the save path unless necessary and stop/tell the owner if it must change; run tests afterwards and tell the owner what to check live; report automated pass / live pass / unverified.

Settled for v1: one-click save from the inline **Save to PostVault** button on each feed post; save-first capture with source URL resolved before screenshot when possible; complete stitched post screenshot capture (capped at four viewport heights, low-resolution JPEG, sticky bar hidden, scroll restored) with graceful fallback; available post text, author, and resolved direct outbound links; side-panel scanner removed; recent-save row opens the dashboard drawer or profile snapshot; duplicate-save notice says `Post by "<author>" was already saved`; the recent list shows on every side-panel tab once saves exist; capture notice timing 2s visible + 0.25s fade; light default with shared persisted dark mode; personal use in Chrome; local deterministic categories including Event with owner-editable multiple assignments; `0.1.x` pre-stable version line with `1.0.0` only when the core workflow is declared stable.

## 10. Suggested next planning step

Remaining items:

1. **Owner live Chrome verification (Review):** reload `dist/` (version `0.1.20`), refresh a LinkedIn tab, save posts and verify profile enrichment/display and the **View saved profile** back-link from matching cards/drawer, check the two inline **Save Profile Snapshot** buttons on other people's profiles (right of name, right of **More**) and decide which location to keep, then save/compare/download/delete real `/in/` profile snapshots in Profiles and confirm side-panel rows. After live pass, mark the Trello cards Done and close the epic.
2. **`postvault-fix-v2` Step 5:** add sanitized real-markup fixtures for one feed card and one post page (including no-URL and no-matching-button cases) with owner-provided HTML.
3. **Automatic attachment-only OCR:** scope automatic OCR to actual LinkedIn post image attachments if requested; full-screenshot auto-OCR stays disabled.
4. **Profile snapshot follow-ups (only if requested):** extend backup/Drive sync to snapshots or add retention cleanup; currently out of scope.


## 11. Versioning and change tracking

- `package.json` is the version source of truth. The build script writes that numeric version into `dist/manifest.json`, `src/manifest.json` and `package-lock.json` are kept in sync, and unit tests enforce package/manifest/changelog sync.
- The dashboard Settings/about section and side panel display `chrome.runtime.getManifest().version`, so the UI reflects the extension build actually loaded in Chrome.
- Pre-stable releases stay in `0.1.x`; only verified batches advance the patch digit. Unbuilt or unverified work stays under `[Unreleased]` in `CHANGELOG.md` with no version number. When the core save-to-find workflow is declared stable, the project moves to `1.0.0` and standard semantic versioning.
- Every notable change, fix, removal, and improvement is recorded in `CHANGELOG.md` under Added, Changed, Fixed, or Removed before release.
