# PostVault — Project Aim & Architecture Brief

**Status:** Working product brief for version `0.1.14` (commit `7b6d6bc` on `feat/postvault-inline-capture`). Inline per-post save with complete stitched screenshots, save-first capture + post-save URL enrichment (including `https://lnkd.in/p/...` and direct `/posts/...` pages), right-click selected-text fallback, LinkedIn adapter isolation (`src/linkedin/adapter.ts` + `src/linkedin/save.ts`), top-of-card **Open original post** shortcut, clickable drawer **Source URL**, local **Deadlines** detection and sidebar view, **Author country flag** (passive `/in/*` profile location reader + local cache), automatic full-screenshot OCR disabled, minimal side panel with Recent saves, shortened capture notice, Event category, and shared light/dark themes are implemented and live-verified in Chrome. Remaining work: `postvault-fix-v2` Step 5 (sanitized real-markup fixtures) and Google Drive storage (`tJ8RYE5u`); see [CHANGELOG.md](CHANGELOG.md).  
**Updated:** 2026-12-28  
**Purpose:** Record PostVault's personal-use goal, expected behavior, current design, versioning convention, working rules, and remaining work. The architecture below distinguishes implemented behavior from requested work not yet built.

## 1. Aim

PostVault helps its owner save useful LinkedIn posts and find value in them later, instead of losing them in a busy feed or a pile of browser bookmarks. The primary flow is one click on the inline **Save to PostVault** button displayed on each individual post in the feed: save that post's available text, author, and direct outbound links, record its source link when a real one is found, and attach a complete low-resolution screenshot of the post. Saving must never depend on resolving the source URL; a missing source link is supplementary metadata the owner can add later. The owner can add personal context or a follow-up, then find the post later by searching its content, author, topic, image text, or notes. The dashboard groups saved content into needs such as learning, action/task, and job opportunity.

**Draft product promise:** “Save the ideas worth keeping. Find them again when they matter.” This is a proposed summary, not a tagline decision.

**Audience:** the owner is the end user. This is a private, personal-use Chrome extension; a public or commercial launch is out of scope.

## 2. Intended user experience

A user should be able to:

1. Click the inline **Save to PostVault** button displayed on each individual LinkedIn feed post; capture that post, not the whole feed or page. Saving starts immediately from the values available on the page and does not wait for source-URL lookup.
2. Keep useful context: author name and country flag when known, full readable post text, resolved outbound links, save date, the source link when a real one is available (never guessed or constructed), and a complete low-resolution screenshot of the selected post (stitched from viewport segments when the post is taller than the screen, capped at four viewport heights). The screenshot supplements the searchable text; it does not replace it.
3. Add a missing source URL later in the dashboard drawer; the owner-entered value must be a valid http(s) URL.
4. Save selected text from a LinkedIn page through a right-click fallback action when the inline button or LinkedIn selectors do not match; the page address becomes the source URL only on `/posts/` or `/feed/update/` pages (planned, `postvault-fix-v2` Step 2).
5. Add a private note, personal takeaway, tags, a task, or a reminder.
6. Return to a personal library and search or filter saved items.
7. Find items using text recognized from actual image attachments in the post when local OCR succeeds; automatic OCR does not run on the full PostVault post screenshot (requested change, not built).
8. Back up the library and restore it later, including screenshots when available. Sync the database to a `PostVault/` folder and screenshots as individual files in `PostVault/Screenshots/` in the owner's Google Drive, while keeping IndexedDB as the fast local offline cache (requested, not built).
9. See a dashboard overview that groups saved content into useful categories, for example topics of interest, job opportunities, and actionable posts.
10. Add an actionable post to an in-app task list while keeping the task connected to the saved post, its available content, and its LinkedIn source.
11. See up to 10 recently saved posts in a compact list in the side panel, each with a low-res post screenshot thumbnail when available, and open one in the dashboard drawer.
12. See a floating confirmation notice in the top-right corner when a post is captured, identifying its author.
13. See a country flag beside the author's name on dashboard cards and in the detail drawer when known; omit it cleanly when unknown (requested, not built).

PostVault may suggest tags locally from hashtags, known topics, repeated words, and text recognized from post image attachments. The user can add or dismiss tags. Optional AI is off by default and may create a summary and tag suggestions only when the user enables and configures their own provider (BYOK); no separate consent prompt is required. Tasks and reminders are lightweight ways to act on a saved post; Chrome notifications are sufficient for reminders.

The structured text/link capture, inline per-post save button, save-first behavior (`missing: source URL` when unknown), owner-editable source URL, complete stitched screenshot capture, local library, category flows, side-panel Recent saves list with low-res screenshot thumbnails, top-right capture notice, and shared dashboard/side-panel dark mode are implemented through `0.1.6` and covered by unit and mock-feed E2E tests. The side panel no longer contains the scanner, quick editor, or page-link save fallback. The owner reported an earlier inline-save fix worked in an authenticated Chrome session after reloading the extension; the `0.1.6` Step 1 live check remains pending. Automated coverage verifies the current selectors, save-first behavior, stitched screenshot geometry, theme sync, and failure paths.

## 3. Expected outputs

### For the user

- A saved item in the PostVault library, linked back to its LinkedIn source when a real source URL is available; the owner can add or change that URL later when it is missing.
- A complete low-resolution screenshot of the selected post when capture succeeds (stitched from viewport segments for tall posts); screenshot failure leaves the structured post record usable and reports "Screenshot unavailable."
- Locally recognized text from actual post image attachments and locally generated tag suggestions when processing succeeds (automatic OCR scoped to attachments is requested, not built; current OCR runs on the full post screenshot).
- Optional AI summary and AI tag suggestions only when AI is enabled and configured; AI is off by default.
- Search results, tag views, task/reminder views, and a portable backup file when requested; Google Drive sync to `PostVault/` and `PostVault/Screenshots/` is requested, not built.
- A dashboard overview of saved-content categories, including examples such as topics of interest and job opportunities.
- Tasks created from LinkedIn posts that retain a clear connection to the saved post and its available content/source.
- A country flag beside the author's name in dashboard cards and the detail drawer when known; omitted when unknown (requested, not built).

### Recent saves and capture feedback

- A compact **Recent saves** list in the side panel showing up to 10 saved posts newest-first with author, excerpt, relative save time, and a low-res screenshot thumbnail when a screenshot exists (indicator/placeholder otherwise); clicking a row opens the post in the dashboard drawer.
- A transient top-right capture notice on LinkedIn, for example `Post by "Maya Chen" was captured`, falling back to `Post captured`; duplicate saves show `Post by "<author>" was already saved` and failures show an error notice instead. The notice stays visible for 2 seconds and fades out over 0.25 seconds.

### For a dependable first release

- A buildable Chrome extension package that can be loaded in Chrome.
- A clear, friendly first-use path for installing it, saving a post, and finding it again.
- Reliable local saving, editing, search, backup, and restore.
- Understandable errors when browser access, screenshot capture, OCR, reminders, or AI cannot complete.
- Tests for core behavior and a real-browser check of the main save-to-find journey.
- User-facing privacy and data-handling explanations that match the actual implementation.
- A visible version number and changelog that track changes, fixes, and improvements.

## 4. Design principles

1. **Personal library first:** The saved library is the center; capture and AI support it.
2. **Local-first by default:** Core saving and organization should not require a PostVault account or PostVault-hosted server. Local IndexedDB remains the fast source for the dashboard even when Google Drive sync is added.
3. **Be honest about network use:** Optional AI is not local. AI is off by default and runs only after the owner enables and configures a provider (BYOK); when enabled, it may send post text, user-provided context, and a screenshot if vision is enabled to that endpoint. No separate consent prompt is required. Google Drive sync, when built, sends the library database and screenshots to the owner's Drive; IndexedDB remains the local offline cache.
4. **User remains in control:** Automatic and AI tags are suggestions. Let users edit or remove their entries, including adding a missing source URL later.
5. **Graceful degradation:** If screenshots, OCR, notifications, URL lookup, or AI fail, keep the saved item usable and explain what happened. Saving a post never depends on resolving its source URL; missing metadata never blocks saving.
6. **Portable data:** Users need a way to export and restore their library, and the owner requested Google Drive sync for the database and individual screenshot files.
7. **Respect the source website:** Read only what is needed to save a post; do not automate posting, liking, messaging, or other LinkedIn actions. Do not construct or guess a URL.

### Working rules for feature changes

These rules apply to every coded change in this repository and must be followed by any implementation agent:

1. **List before coding:** Before changing code, list the existing files and functions that will be changed.
2. **Protect the save path:** Add the feature without changing the existing LinkedIn save path. If the feature requires changing the save path, stop and tell the owner why before changing it.
3. **Verify and hand off:** Afterwards, run the existing tests and tell the owner exactly what to check on the live LinkedIn page.

The `postvault-fix-v2` save work is the explicit exception for changing the save path, and it still proceeds one step at a time with an owner live check after each step. Report every item as **automated pass**, **live pass**, or **unverified**, and mark a LinkedIn change done only after its live check passes.

## 5. High-level architecture (current implementation)

PostVault is a Chrome Manifest V3 extension. Its current responsibilities are divided as follows:

| Part | Responsibility |
| --- | --- |
| LinkedIn page helper | Detects eligible posts, attaches the inline **Save to PostVault** button to each detected post, extracts that post's available text, author, and resolved direct outbound links, and saves immediately on click (`postvault-fix-v2` Step 1: source-URL lookup is disabled in the save path). It orchestrates the stitched full-post screenshot (scroll into view, temporarily hide LinkedIn's sticky top bar, capture and stitch overlapping viewport segments, restore scroll), hides its own button during capture, and handles dynamically loaded posts. LinkedIn selectors and page reading are still in `src/content.ts`; isolating them in one adapter module is Step 3 (not built). |
| Extension background worker | Validates and deduplicates structured post data (by real URL, activity URN, or matching author + post text when URL/URN are absent), serves visible-tab capture requests for the page helper's stitcher (with a cropped viewport fallback), stores the item and screenshot atomically, queues OCR, schedules reminders, and routes requests between the page helper, side panel, and processing components. |
| Clipboard hook (present, inactive in save path) | `src/clipboard-hook.ts` runs in the MAIN world at `document_start`, wraps clipboard writes and legacy copy events, and posts a link message only while PostVault is waiting. It exists for the post-save URL lookup that `postvault-fix-v2` Step 4 restores; it is not invoked during saving today. |
| Side panel | Shows a minimal connection status and launcher for LinkedIn and the dashboard, a small theme toggle icon in its header, plus a compact Recent saves list (up to 10 newest-first posts with author, excerpt, relative time, and a low-res screenshot thumbnail or placeholder) that live-refreshes and opens a row in the dashboard drawer. The old scanner list, editor, rescan control, and page-link save fallback are removed. |
| Capture confirmation | The content script shows a transient top-right shadow-DOM notice after an inline save naming the author, with neutral, duplicate-already-saved, and error variants; it stays visible for 2 seconds, fades for 0.25 seconds, and never appears in the post screenshot. |
| Per-post screenshot capture | Implemented in the same inline save action: the content script scrolls the post into view, hides LinkedIn's sticky top bar, captures consecutive overlapping viewport segments, stitches them top-to-bottom on a canvas capped at four viewport heights, downscales to max 800px wide JPEG (~0.68 quality), and restores scroll and chrome. The background validates the stitched image and keeps a visible-bounds crop fallback. A failed segment preserves the structured record plus earlier segments; screenshot failure never discards text or links. |
| Dashboard | Provides the larger library experience: browsing, search, editing, categories, tags, tasks, reminders, settings, and backups; a small sun/moon theme icon in the sidebar footer toggles the dashboard and sidebar palette. The detail drawer shows full post text, resolved links, and the stored screenshot. |
| Local database | Stores item records and screenshot image blobs in browser-managed IndexedDB, with atomic item + screenshot saves. Shared theme preference lives in `chrome.storage.local` with a synchronous localStorage mirror for no-flash loads. |
| Local processing | Creates topic/keyword tags and categories deterministically and uses Tesseract.js for OCR without sending those operations to a server. |
| Optional AI connection | Calls a user-configured OpenAI-compatible chat-completions endpoint for summaries and tags; this is a network feature, not local processing. |
| Backup/restore | Exports items and screenshots as JSON and imports a backup into the local library. |

Planned components, not built yet:

- A right-click action that saves selected text and the page address without relying on any LinkedIn selector (`postvault-fix-v2` Step 2).
- One LinkedIn adapter module containing all selectors and page reading, with the save function accepting partial data and not importing selectors; failing-step names logged without post text (Step 3).
- Post-save URL lookup attached to the same saved record in order: (1) page address (`location.origin + location.pathname` on `/posts/` or `/feed/update/` when the clicked post is the page's main post), (2) real `/posts/...` or `/feed/update/...` link inside the post card (ignoring company page links and embedded original links on reshares), (3) opening the card's `...` menu and clicking `"Copy link to post"` (label in one constant), caught by a `document_start` page-world `navigator.clipboard.writeText` wrapper that passes text to the extension before calling the original while pending. Accepts only `https://www.linkedin.com/` post links, runs one lookup at a time, times out after 3s, closes the menu, logs which method failed without post text (stopping to report if LinkedIn doesn't use `writeText`), and leaves the record saved with source URL marked missing on failure (Step 4). Live check before merge: normal post, reshare, scrolled post, direct post page.
- Sanitized real-markup fixtures for one feed card and one post page, including no-URL and no-matching-button cases (Step 5).
- Author country flag in dashboard cards and detail drawer from a local IndexedDB `authorProfileUrl → country` cache, populated by a throttled one-time profile lookup using the owner's LinkedIn session; omitted when unknown.
- Automatic OCR on actual LinkedIn post image attachments only, not the full PostVault post screenshot.
- Optional Google Drive sync: database in a `PostVault/` folder and screenshots as individual files in `PostVault/Screenshots/`, with IndexedDB remaining the fast offline cache.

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

1. Find post candidates through live semantic selectors (`[data-testid="mainFeed"] [role="listitem"]`, "Feed post" headings, post control-menu aria-labels, `[data-testid="expandable-text-box"]`) alongside feed-header anchors (`data-sdui-anchor-id` containing `urn:li:activity:`, `urn:li:share:`, or `urn:li:ugcPost:`) and legacy post selectors. Do not broadly exclude `[data-component-type="LazyColumn"]`; LinkedIn uses it for the main feed.
2. Read the activity ID from attributes with `/urn:li:(?:activity|share|ugcPost):\d+/`, including prefixed values such as `feed-header-urn:li:activity:...-0`.
3. Promote the post root carefully without crossing into another post's activity URN or comments. Exclude comment containers (`.comments-comment-item`, `.comments-comment-box`, `[id^="replaceableComment_"]`, `[id*="urn:li:comment:"]`, and comment list test ids) so comment text is never saved as post text.
4. Read the author from post control-menu aria-labels (`Open control menu for post by …`, `Hide post by …`, `Save/Unsave post by …`), falling back to actor markup and header text. Read post text from `[data-testid="expandable-text-box"]` (preserving line breaks and numbered lists, with trailing "see more" text removed). Read outbound links from the container; resolve `/safety/go/?url=…` wrappers to their final destination URLs and store only direct HTTP(S) links outside LinkedIn. Do not crawl destinations. In `0.1.6` the save path does not resolve or store a source URL; a real permalink is added later as enrichment (`postvault-fix-v2` Step 4, not built) or by the owner in the dashboard drawer. Never construct or guess a URL.
5. Skip duplicate containers and URNs, then inject one inline **Save to PostVault** button (inside a shadow root) at the top of each detected post. No dynamically generated `componentkey` or hashed CSS class is used for the primary lookup.

Legacy selectors and fallback text/author extraction remain for older markup. Missing text, author, source URL, or activity IDs degrade gracefully: the parser still extracts what is present, uses the existing fallback item key when no URN exists, and the save path reports missing fields instead of inventing content. If none of post text, source URL, author, or outbound link is captured, no item is created (Story 1 REQ-08).

### Simplified data flow

1. The owner clicks the inline **Save to PostVault** button displayed on one LinkedIn post in the feed.
2. The page helper extracts that post's available full text, author, resolved direct outbound links, and bounds, and saves immediately (`0.1.6`, `postvault-fix-v2` Step 1). It does not perform or wait for source-URL lookup before saving. It then temporarily hides its own button and LinkedIn's sticky top bar, scrolls the post into view, and, with the background worker's `chrome.tabs.captureVisibleTab` responses, captures consecutive overlapping viewport segments and stitches them on a canvas (downscaled to max 800px wide JPEG, capped at four viewport heights), restoring the sticky bar and original scroll position. If stitching cannot produce an image, a visible-bounds fallback crop is attempted.
3. The background worker rejects captures with no post text, source URL, author, or outbound link, preserves partial captures with missing-field feedback (including `missing: source URL`), and deduplicates by real source URL, activity URN, or normalized author + post text only when both author and text are present; two URL-less posts are not treated as the same post unless both match. A post saved without a URL can have its source URL added later in the dashboard drawer.
4. The background worker validates the stitched screenshot (or captures the visible-bounds fallback crop). If a segment or capture fails, the structured record still saves with any partial screenshot, and the action reports when the screenshot was unavailable.
5. The background worker stores the item and its screenshot blob atomically in IndexedDB and queues local OCR when a screenshot exists. The owner requested that automatic OCR be scoped to actual image attachments rather than the full post screenshot; that change is not built.
6. Local OCR, tags, and categories process the saved content. The item remains usable if optional processing fails. The Event category and original-post links from stored URLs/URNs are part of the current dashboard behavior.
7. If the owner enabled AI (off by default, BYOK), relevant content can be sent to the configured provider for a summary and tag suggestions. No separate consent prompt is required.
8. The inline button reports saved, already-saved, missing-field, screenshot-unavailable, or failure status, and a transient top-right notice names the captured author (or says `Post captured`, already saved, or failed), staying visible for 2 seconds and fading over 0.25 seconds.
9. The owner opens the side-panel Recent saves list (up to 10 newest-first posts with low-res screenshot thumbnails) and clicks a row to open that post in the dashboard drawer, or searches/filters the local library, edits an item (including adding a missing source URL), exports/restores a backup, or toggles the shared light/dark theme from the dashboard sidebar footer or side-panel header.
10. The owner requested a right-click fallback that saves selected text and the page address without relying on LinkedIn selectors (`postvault-fix-v2` Step 2, not built), post-save URL enrichment (Step 4, not built), a LinkedIn adapter module (Step 3, not built), sanitized real-markup fixtures (Step 5, not built), an author country flag from a throttled cached profile lookup (not built), and Google Drive sync for the database and screenshots (not built).

## 6. Data and privacy expectations

- **No PostVault account/server is part of the current core design.** The current repository does not show a PostVault backend.
- Saved records, outbound links, notes, tags, category assignments, task/reminder details, OCR text, and screenshots are intended to remain in browser extension storage. Local IndexedDB is the fast offline library cache.
- Browser storage is tied to a browser/profile and can be lost when browser data or the extension is removed. Backups matter; explain this to users.
- **Google Drive sync is requested, not built.** When built, the library database would sync to the owner's Google Drive in `PostVault/` and screenshots would be stored as individual files in `PostVault/Screenshots/`, while IndexedDB remains the fast local offline cache. This is the owner's own cloud storage, not a PostVault service; disclose the data and OAuth access clearly.
- **Optional AI is off by default and uses the owner's own provider (BYOK).** The owner decided no separate consent prompt is required; enabling and configuring a provider is the opt-in. The AI prompt can include post text, note, comment/takeaway, OCR text, and an open task; it may include the screenshot when vision is on. The provider may handle this data under its own policies, so the settings disclosure should state what leaves the browser.
- The AI API key is held in Chrome local extension storage. Review the security implications and user guidance before public release.
- **Author country flag lookup is requested, not built.** It would check an author's LinkedIn profile once per `authorProfileUrl` using the owner's existing LinkedIn session, throttle and queue lookups in the background, cache only `authorProfileUrl → country` locally in IndexedDB, and omit the flag when unknown. Do not log post text during lookup or capture failures.
- The extension declares LinkedIn access, `<all_urls>` host permission (required so `chrome.tabs.captureVisibleTab` works from the in-page Save to PostVault button without a toolbar click), and optional web-host permissions for AI endpoints. Future Google Drive sync and right-click save will need their own narrow permissions (`identity`, `contextMenus`, Drive scope) explained in settings. Keep permission prompts and explanations narrow and understandable.
- Backup files and Google Drive files may contain personal notes and screenshots; treat them as private user data.

## 7. First-release scope boundaries

**In scope:** saving LinkedIn posts from the inline per-post button with save-first behavior and source URL as best-effort metadata (never guessed or constructed), plus owner-added source URLs later; the `postvault-fix-v2` steps (right-click selected-text fallback, LinkedIn adapter isolation, post-save URL lookup, real-markup fixtures); complete stitched post screenshot capture (capped at four viewport heights, low-resolution JPEG) with graceful fallback; compact side-panel Recent saves list (up to 10 posts) with low-res screenshot thumbnails and dashboard drawer click-through; top-right confirmation notice with author, duplicate, neutral, and error wording and 2s + 0.25s timing; shared persisted dark mode for the dashboard and side panel; local library and search; notes and tags; OCR (requested to be scoped to actual post image attachments); tasks/reminders with Chrome notifications; local tag suggestions and categories including Event; optional AI off by default and configured by the owner with no separate consent prompt; backup/restore; author country flag from a cached throttled profile lookup; Google Drive sync of the database and individual screenshots while IndexedDB stays the offline cache; clear setup, permissions, privacy information, and error states; visible versioning and changelog. Items described as requested or planned are not built yet.

**Not currently promised:** third-party cloud sync outside the owner's requested Google Drive backup/sync; a PostVault account or hosted database; reliable capture of every LinkedIn content type (site changes may affect extraction); access to content the user cannot normally access; automated LinkedIn actions; AI without an external provider; guaranteed reminders when Chrome is closed or browser notifications are unavailable; a side-panel scanner or editor.

Revisit these boundaries only if the product goal changes.

## 8. What is known today

- The repository contains a Chrome Manifest V3 extension with a LinkedIn page helper, inline per-post save button, minimal side panel, dashboard, background worker, local data libraries, and an offscreen OCR page.
- The per-post control is an inline **Save to PostVault** button that saves available post text, author, and resolved outbound links immediately on click (`postvault-fix-v2` Step 1), then captures a complete low-resolution screenshot (stitched from overlapping viewport segments for tall posts, capped at four viewport heights). Source URL lookup is currently disabled in the save path; a missing source URL is reported as `missing: source URL`, never constructed or guessed, and the owner can add it later in the dashboard drawer. Screenshot failure keeps the structured record usable.
- The side panel is a compact connected/not-LinkedIn/loading status and launcher plus a Recent saves list (up to 10 newest-first saved posts with author, short excerpt, relative save time, low-res screenshot thumbnail or placeholder, and dashboard-drawer click-through). The old "Visible on this page" scanner list, hero, editor, rescan control, and "Save this page as a link instead" fallback were removed.
- After a successful inline save, a top-right notice names the author (`Post by "Maya Chen" was captured`), falls back to `Post captured`, says `Post by "<author>" was already saved` for duplicates, shows `Could not save this post` on failure, stays visible for 2 seconds, and fades out over 0.25 seconds.
- The data model stores items, outbound links, categories, notes, tags, tasks/reminders, OCR/AI metadata, and screenshot blobs separately in IndexedDB. Items and screenshots are saved atomically. The post save does not require a source URL; duplicate detection for URL-less posts matches only when both author and post text match.
- **Requested backlog, not built yet:** right-click selected-text fallback save; LinkedIn adapter isolation; post-save URL lookup; sanitized real-markup fixtures; author country flag from a throttled cached profile lookup; automatic OCR only on actual post image attachments; Google Drive sync to `PostVault/` and `PostVault/Screenshots/`; and moving the "Open original post" shortcut link to the top of dashboard cards. These are tracked as Trello backlog cards and are not yet formal repo story files.
- The dashboard includes four local categories (Learning, Action/Task, Job Opportunity, Event) and user-editable multi-assignment; it shows post text even when a screenshot exists. Cards and the detail drawer expose a prominent **Open original post** link (backfilled from the post URN for older captures with no stored URL), and show a **Screenshot unavailable** fallback with an Add image action when a screenshot blob is missing. The detail drawer exposes full post text, resolved links, screenshots, OCR text, notes, tasks, tags, and reminders. The dashboard and side panel default to a light palette and share a persisted dark palette toggled by a small sun/moon icon in the sidebar footer or side-panel header; the theme is mirrored before first paint to avoid a flash.
- LinkedIn itself is not restyled by dark mode, and the capture notice keeps its dark toast styling.
- In the latest automated check (version `0.1.6`, `postvault-fix-v2` Step 1), typecheck and build passed, all 126 unit tests passed (including permalink activity-URN derivation, URN URL backfill, manual source-URL validation, URL-less duplicate detection, Event classification, redirect resolution, recent-save helpers, stitched-screenshot planning, theme state, and version sync), and all 27 E2E steps passed: minimal side panel with Recent saves list, inline capture with stitched screenshot and thumbnail, resolved outbound links, capture notice with author/duplicate/neutral/error wording and 2s + 0.25s timing, dashboard drawer editing including adding a missing source URL later, local OCR, reminders, search, categories including Event, tasks, tags, settings, immediate saves with `missing: source URL` and no URL lookup (Step 1), empty captures rejected, live-style DOM extraction including a permalink-only Post and Event classification, recent-list cap/order, missing-screenshot fallback and original-post link backfill, tall-post stitched captures with sticky-bar hiding, scroll restore, 800px downscale and top/bottom coverage, and dark-mode toggle/persistence/sync/no-flash loading.
- **Recent fixes (through 2026-12-27):** live LinkedIn post detection and extraction use verified semantic selectors and aria-labels; comment text is excluded; `/safety/go/` redirect wrappers resolve to final URLs; the inline Save button anchors on LinkedIn's `button[aria-label^="Open control menu for post"]` on both feed cards and direct `/posts/...` pages; URL lookup code (page address → card link → "Copy link to post" through a MAIN-world clipboard hook) remains in the source tree but is intentionally disabled in the save path per `postvault-fix-v2` Step 1; the click handler saves immediately from available values and reports `source URL` as missing (Story 1 REQ-07). Step 4 will restore URL lookup after the save as record enrichment; the owner can also add the URL later in the drawer; `captureVisibleTab` works from the inline button via `<all_urls>` host permission; missing screenshot blobs render a stable fallback instead of an endless skeleton; the **Event** category is available in classification, the drawer and the sidebar; full post text is shown with screenshots; inline capture saves the screenshot crop from the same button without losing structured data; dedupe and OCR queueing work; the dysfunctional scanner UI was removed. A strict earlier "no URL ⇒ save nothing" rule from the LinkedIn fix spec conflicted with REQ-07 and caused total save failures; it was corrected in `0.1.5`.
- The project is on GitHub branch `feat/postvault-inline-capture`; `0.1.1`–`0.1.4` are committed at `9c57125`, and the `0.1.5`–`0.1.6` LinkedIn-fix changes are in the working tree at the time of this update.
- BMad setup is initialized, with the personal LinkedIn capture epic at `_bmad-output/epic-personal-linkedin-library/`. Story 1 stays in Review until its blocking bugs are fixed and its live checks pass; blockers remain on the `bugs` list, not in Review.
- Versioning and change tracking are defined in [CHANGELOG.md](CHANGELOG.md). Current pre-stable version is `0.1.6`; Chrome displays the numeric manifest version.

## 9. Decisions

No open product decisions are recorded at this time. The owner settled the following on 2026-12-27:

- **Save path and source URL:** save first from available page values; a missing source URL, author, or other field does not block saving; missing fields are named in feedback; source URL is supplementary capture data, never guessed or constructed, and can be added later in the dashboard drawer.
- **`postvault-fix-v2` governs LinkedIn fix work:** it supersedes the earlier LinkedIn fix spec where they conflict (the old "save nothing without a URL" rule is obsolete). The five steps run in order, one at a time, stopping after each for the owner's live check. Report each item as **automated pass**, **live pass**, or **unverified**; mark a LinkedIn change Done only after its live check passes.
- **Source conflict resolved for Story 1:** `postvault-fix-v2` Step 1 mentions a missing date and a no-text-and-no-URL error threshold, while Story 1 REQ-08 rejects a record when no post text, source URL, author, or outbound link is captured and Story 1 has no post-date field or requirement. Story 1 acceptance criteria win: REQ-08 and the data model stay unchanged and no missing-date feedback is tracked.
- **AI:** off by default; optional BYOK summaries, tags, and vision only after the owner configures a provider; no separate consent prompt is required.
- **Reminders/notifications:** Chrome notifications are sufficient.
- **OCR:** run automatic OCR only on actual image attachments in the LinkedIn post, not on the full PostVault post screenshot.
- **Author country flag:** show the flag beside the author's name in dashboard cards and the detail drawer; keep a local `authorProfileUrl → country` cache in IndexedDB populated by a throttled one-time profile lookup using the owner's LinkedIn session; omit the flag cleanly when unknown.
- **Google Drive storage:** sync the PostVault database to a `PostVault/` folder and screenshots as individual files in `PostVault/Screenshots/`; local IndexedDB remains the fast offline cache.
- **Feature-change working rules:** before coding, list the existing files and functions that will change; add the feature without changing the save path; if the save path must change, stop and tell the owner why; afterwards run the existing tests and tell the owner what to check on the live page.

Settled for v1: one-click save from the inline **Save to PostVault** button on each feed post; save-first capture with source URL as best-effort metadata; complete stitched post screenshot capture (capped at four viewport heights, low-resolution JPEG, sticky bar hidden, scroll restored) from that same action with graceful fallback; available post text, author, and resolved direct outbound links; side-panel scanner removed; recent-save row opens the dashboard drawer; duplicate-save notice says `Post by "<author>" was already saved`; the recent list shows on every side-panel tab once saves exist; the capture notice stays visible for 2 seconds and fades for 0.25 seconds; light default with shared persisted dark mode toggled from the dashboard sidebar footer or side-panel header; personal use in Chrome; local deterministic categories with owner-editable multiple assignments; `0.1.x` pre-stable version line with `1.0.0` only when the core workflow is declared stable.

## 10. Suggested next planning step

The core LinkedIn capture workflow (`0.1.14`, commit `7b6d6bc`) is live-verified in real Chrome with 140/140 unit tests passing and all P1 bugs closed in Trello. Remaining items:

1. **Google Drive storage ([`tJ8RYE5u`](https://trello.com/c/tJ8RYE5u)):** sync the PostVault DB to `PostVault/` and screenshots as individual files in `PostVault/Screenshots/` while keeping IndexedDB as the fast offline cache (prerequisite: Google Cloud OAuth 2.0 Client ID for Chrome Extension).
2. **`postvault-fix-v2` Step 5:** add sanitized real-markup fixtures for one feed card and one post page.

## 11. Versioning and change tracking

- `package.json` is the version source of truth. The build script writes that numeric version into `dist/manifest.json`, and a unit test enforces that `src/manifest.json` matches.
- The dashboard Settings/about section and side panel display `chrome.runtime.getManifest().version`, so the UI reflects the extension build actually loaded in Chrome.
- Pre-stable releases stay in `0.1.x`; only verified batches advance the patch digit. Unbuilt or unverified work stays under `[Unreleased]` in `CHANGELOG.md` with no version number. When the core save-to-find workflow is declared stable, the project moves to `1.0.0` and standard semantic versioning.
- Every notable change, fix, removal, and improvement is recorded in `CHANGELOG.md` under Added, Changed, Fixed, or Removed before release.
