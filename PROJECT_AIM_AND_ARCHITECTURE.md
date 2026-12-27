# PostVault — Project Aim & Architecture Brief

**Status:** Working product brief for version `0.1.3`. Inline per-post save with complete stitched screenshots, the minimal side panel with a Recent saves list, the shortened top-right capture confirmation notice, and shared light/dark themes are implemented; see [CHANGELOG.md](CHANGELOG.md).  
**Updated:** 2026-12-25  
**Purpose:** Record PostVault's personal-use goal, expected behavior, current design, versioning convention, and remaining work. The architecture below distinguishes implemented behavior from requested work not yet built.

## 1. Aim

PostVault helps its owner save useful LinkedIn posts and find value in them later, instead of losing them in a busy feed or a pile of browser bookmarks. The primary flow is one click on the inline **Save to PostVault** button displayed on each individual post in the feed: save that post's text, author, source link, direct outbound links, and a complete low-resolution screenshot of the post. The owner can add personal context or a follow-up, then find the post later by searching its content, author, topic, image text, or notes. The dashboard groups saved content into needs such as learning, action/task, and job opportunity.

**Draft product promise:** “Save the ideas worth keeping. Find them again when they matter.” This is a proposed summary, not a tagline decision.

**Audience:** the owner is the end user. This is a private, personal-use Chrome extension; a public or commercial launch is out of scope.

## 2. Intended user experience

A user should be able to:

1. Click the inline **Save to PostVault** button displayed on each individual LinkedIn feed post; capture that post, not the whole feed or page.
2. Keep useful context: source link, author, full readable post text, resolved outbound links, save date, and a complete low-resolution screenshot of the selected post (stitched from viewport segments when the post is taller than the screen, capped at four viewport heights). The screenshot supplements the searchable text; it does not replace it.
3. Add a private note, personal takeaway, tags, a task, or a reminder.
4. Return to a personal library and search or filter saved items.
5. Find items using text recognized from screenshots when local OCR succeeds.
6. Back up the library and restore it later, including screenshots when available.
7. See a dashboard overview that groups saved content into useful categories, for example topics of interest, job opportunities, and actionable posts.
8. Add an actionable post to an in-app task list while keeping the task connected to the saved post, its available content, and its LinkedIn source.
9. See up to 10 recently saved posts in a compact list in the side panel, each with a low-res post screenshot thumbnail when available, and open one in the dashboard drawer.
10. See a floating confirmation notice in the top-right corner when a post is captured, identifying its author.

PostVault may suggest tags locally from hashtags, known topics, repeated words, and OCR text. The user can add or dismiss tags. Optional AI may create a summary and tag suggestions when the user explicitly enables and configures a provider. Tasks and reminders are lightweight ways to act on a saved post.

The structured text/link capture, inline per-post save button, complete stitched screenshot capture, local library, category flows, side-panel Recent saves list with low-res screenshot thumbnails, top-right capture notice, and shared dashboard/side-panel dark mode are implemented in `0.1.3` and covered by unit and mock-feed E2E tests. The side panel no longer contains the scanner, quick editor, or page-link save fallback. The owner reported the inline-save fix worked in an authenticated Chrome session after reloading the extension; automated coverage verifies the current selectors, stitched screenshot geometry, theme sync, and failure paths.

## 3. Expected outputs

### For the user

- A saved item in the PostVault library, linked back to its LinkedIn source.
- A complete low-resolution screenshot of the selected post when capture succeeds (stitched from viewport segments for tall posts); screenshot failure leaves the structured post record usable and reports "Screenshot unavailable."
- Locally recognized screenshot text and locally generated tag suggestions when processing succeeds.
- Optional AI summary and AI tag suggestions only when AI is enabled and configured.
- Search results, tag views, task/reminder views, and a portable backup file when requested.
- A dashboard overview of saved-content categories, including examples such as topics of interest and job opportunities.
- Tasks created from LinkedIn posts that retain a clear connection to the saved post and its available content/source.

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
2. **Local-first by default:** Core saving and organization should not require a PostVault account or PostVault-hosted server.
3. **Be honest about network use:** Optional AI is not local. The current implementation sends post text and some user-provided context to the AI endpoint configured by the user; when enabled, it may also send a screenshot if vision is enabled. Explain this before enabling it.
4. **User remains in control:** Automatic and AI tags are suggestions. Let users edit or remove their entries.
5. **Graceful degradation:** If screenshots, OCR, notifications, or AI fail, keep the saved item usable and explain what happened.
6. **Portable data:** Users need a way to export and restore their library.
7. **Respect the source website:** Read only what is needed to save a post; do not automate posting, liking, messaging, or other LinkedIn actions.

## 5. High-level architecture (current implementation)

PostVault is a Chrome Manifest V3 extension. Its current responsibilities are divided as follows:

| Part | Responsibility |
| --- | --- |
| LinkedIn page helper | Detects eligible feed posts, attaches the inline **Save to PostVault** button to each detected post, extracts that post's text, author, source URL, and resolved direct outbound links, orchestrates the stitched full-post screenshot (scroll into view, temporarily hide LinkedIn's sticky top bar, capture and stitch overlapping viewport segments, restore scroll), hides its own button during capture, and handles dynamically loaded posts. |
| Extension background worker | Validates and deduplicates structured post data, serves visible-tab capture requests for the page helper's stitcher (with a cropped viewport fallback), stores the item and screenshot atomically, queues OCR, schedules reminders, and routes requests between the page helper, side panel, and processing components. |
| Side panel | Shows a minimal connection status and launcher for LinkedIn and the dashboard, a small theme toggle icon in its header, plus a compact Recent saves list (up to 10 newest-first posts with author, excerpt, relative time, and a low-res screenshot thumbnail or placeholder) that live-refreshes and opens a row in the dashboard drawer. The old scanner list, editor, rescan control, and page-link save fallback are removed. |
| Capture confirmation | The content script shows a transient top-right shadow-DOM notice after an inline save naming the author, with neutral, duplicate-already-saved, and error variants; it stays visible for 2 seconds, fades for 0.25 seconds, and never appears in the post screenshot. |
| Per-post screenshot capture | Implemented in the same inline save action: the content script scrolls the post into view, hides LinkedIn's sticky top bar, captures consecutive overlapping viewport segments, stitches them top-to-bottom on a canvas capped at four viewport heights, downscales to max 800px wide JPEG (~0.68 quality), and restores scroll and chrome. The background validates the stitched image and keeps a visible-bounds crop fallback. A failed segment preserves the structured record plus earlier segments; screenshot failure never discards text or links. |
| Dashboard | Provides the larger library experience: browsing, search, editing, categories, tags, tasks, reminders, settings, and backups; a small sun/moon theme icon in the sidebar footer toggles the dashboard and sidebar palette. The detail drawer shows full post text, resolved links, and the stored screenshot. |
| Local database | Stores item records and screenshot image blobs in browser-managed IndexedDB, with atomic item + screenshot saves. Shared theme preference lives in `chrome.storage.local` with a synchronous localStorage mirror for no-flash loads. |
| Local processing | Creates topic/keyword tags and categories deterministically and uses Tesseract.js for OCR without sending those operations to a server. |
| Optional AI connection | Calls a user-configured OpenAI-compatible chat-completions endpoint for summaries and tags; this is a network feature, not local processing. |
| Backup/restore | Exports items and screenshots as JSON and imports a backup into the local library. |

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
4. Read the author from post control-menu aria-labels (`Open control menu for post by …`, `Hide post by …`, `Save/Unsave post by …`), falling back to actor markup and header text. Read post text from `[data-testid="expandable-text-box"]` (preserving line breaks and numbered lists, with trailing "see more" text removed). Read the post permalink and outbound links from the container; resolve `/safety/go/?url=…` wrappers to their final destination URLs and store only direct HTTP(S) links outside LinkedIn. Do not crawl destinations.
5. Skip duplicate containers and URNs, then inject one inline **Save to PostVault** button (inside a shadow root) at the top of each detected post. No dynamically generated `componentkey` or hashed CSS class is used for the primary lookup.

Legacy selectors and fallback text/author extraction remain for older markup. Missing text, author, or activity IDs degrade gracefully: the parser still extracts what is present, uses the existing fallback item key when no URN exists, and the save path reports missing fields instead of inventing content.

### Simplified data flow

1. The owner clicks the inline **Save to PostVault** button displayed on one LinkedIn post in the feed.
2. The page helper extracts that post's available full text, author, source URL, resolved direct outbound links, and bounds, then temporarily hides its own button and LinkedIn's sticky top bar. It scrolls the post into view and, with the background worker's `chrome.tabs.captureVisibleTab` responses, captures consecutive overlapping viewport segments and stitches them on a canvas (downscaled to max 800px wide JPEG, capped at four viewport heights), restoring the sticky bar and original scroll position. If stitching cannot produce an image, a visible-bounds fallback crop is attempted.
3. The background worker rejects empty captures, preserves partial captures with missing-field feedback, and deduplicates by canonical source URL, activity URN, then normalized author + post text.
4. The background worker validates the stitched screenshot (or captures the visible-bounds fallback crop). If a segment or capture fails, the structured record still saves with any partial screenshot, and the action reports when the screenshot was unavailable.
5. The background worker stores the item and its screenshot blob atomically in IndexedDB and queues local OCR when a screenshot exists.
6. Local OCR, tags, and categories process the saved content. The item remains usable if optional processing fails.
7. If the owner enabled AI, relevant content can be sent to the configured provider for a summary and tag suggestions.
8. The inline button reports saved, already-saved, missing-field, screenshot-unavailable, or failure status, and a transient top-right notice names the captured author (or says `Post captured`, already saved, or failed), staying visible for 2 seconds and fading over 0.25 seconds.
9. The owner opens the side-panel Recent saves list (up to 10 newest-first posts with low-res screenshot thumbnails) and clicks a row to open that post in the dashboard drawer, or searches/filters the local library, edits an item, exports/restores a backup, or toggles the shared light/dark theme from the dashboard sidebar footer or side-panel header.

## 6. Data and privacy expectations

- **No PostVault account/server is part of the current core design.** The current repository does not show a PostVault backend.
- Saved records, outbound links, notes, tags, category assignments, task/reminder details, OCR text, and screenshots are intended to remain in browser extension storage.
- Browser storage is tied to a browser/profile and can be lost when browser data or the extension is removed. Backups matter; explain this to users.
- Optional AI uses an external service chosen/configured by the user. The current AI prompt can include post text, note, comment/takeaway, OCR text, and an open task; it may include the screenshot when vision is on. The provider may handle this data under its own policies. Verify the disclosure and consent experience before release.
- The AI API key is currently held in Chrome local extension storage. Review the security implications and user guidance before public release.
- The extension declares LinkedIn access, `<all_urls>` host permission (required so `chrome.tabs.captureVisibleTab` works from the in-page Save to PostVault button without a toolbar click), and optional web-host permissions for AI endpoints. Keep permission prompts and explanations narrow and understandable.
- Backup files may contain personal notes and screenshots; treat them as private user data.

## 7. First-release scope boundaries

**In scope:** saving LinkedIn posts and source links from the inline per-post button; complete stitched post screenshot capture (capped at four viewport heights, low-resolution JPEG) with graceful fallback; compact side-panel Recent saves list (up to 10 posts) with low-res screenshot thumbnails and dashboard drawer click-through; top-right confirmation notice with author, duplicate, neutral, and error wording and 2s + 0.25s timing; shared persisted dark mode for the dashboard and side panel; local library and search; notes and tags; OCR; tasks/reminders; local tag suggestions and categories; optional, explicitly configured external AI; backup/restore; clear setup, permissions, privacy information, and error states; visible versioning and changelog.

**Not currently promised:** cloud sync; a PostVault account or hosted database; reliable capture of every LinkedIn content type (site changes may affect extraction); access to content the user cannot normally access; automated LinkedIn actions; AI without an external provider; guaranteed reminders when Chrome is closed or browser notifications are unavailable; a side-panel scanner or editor.

Revisit these boundaries only if the product goal changes.

## 8. What is known today

- The repository contains a Chrome Manifest V3 extension with a LinkedIn page helper, inline per-post save button, minimal side panel, dashboard, background worker, local data libraries, and an offscreen OCR page.
- The per-post control is an inline **Save to PostVault** button that captures structured post text, author, source URL, resolved outbound links, and a complete low-resolution screenshot (stitched from overlapping viewport segments for tall posts, capped at four viewport heights). Screenshot failure keeps the structured record usable.
- The side panel is a compact connected/not-LinkedIn/loading status and launcher plus a Recent saves list (up to 10 newest-first saved posts with author, short excerpt, relative save time, low-res screenshot thumbnail or placeholder, and dashboard-drawer click-through). The old "Visible on this page" scanner list, hero, editor, rescan control, and "Save this page as a link instead" fallback were removed.
- After a successful inline save, a top-right notice names the author (`Post by "Maya Chen" was captured`), falls back to `Post captured`, says `Post by "<author>" was already saved` for duplicates, shows `Could not save this post` on failure, stays visible for 2 seconds, and fades out over 0.25 seconds.
- The data model stores items, outbound links, categories, notes, tags, tasks/reminders, OCR/AI metadata, and screenshot blobs separately in IndexedDB. Items and screenshots are saved atomically.
- The dashboard includes four local categories (Learning, Action/Task, Job Opportunity, Event) and user-editable multi-assignment; it shows post text even when a screenshot exists. Cards and the detail drawer expose a prominent **Open original post** link (backfilled from the post URN for older captures with no stored URL), and show a **Screenshot unavailable** fallback with an Add image action when a screenshot blob is missing. The detail drawer exposes full post text, resolved links, screenshots, OCR text, notes, tasks, tags, and reminders. The dashboard and side panel default to a light palette and share a persisted dark palette toggled by a small sun/moon icon in the sidebar footer or side-panel header; the theme is mirrored before first paint to avoid a flash.
- LinkedIn itself is not restyled by dark mode, and the capture notice keeps its dark toast styling.
- In the latest automated check (version `0.1.4`), typecheck and build passed, all 120 unit tests passed (including permalink activity-URN derivation, URN URL backfill, Event classification, redirect resolution, recent-save helpers, stitched-screenshot planning, theme state, and version sync), and all 27 E2E steps passed: minimal side panel with Recent saves list, inline capture with stitched screenshot and thumbnail, resolved outbound links, capture notice with author/duplicate/neutral/error wording and 2s + 0.25s timing, dashboard drawer editing, local OCR, reminders, search, categories including Event, tasks, tags, settings, dynamic/partial/empty captures, live-style DOM extraction including a permalink-only Post and Event classification, recent-list cap/order, missing-screenshot fallback and original-post link backfill, tall-post stitching with sticky-bar hiding, scroll restore, 800px downscale and top/bottom coverage, and dark-mode toggle/persistence/sync/no-flash loading.
- **Recent fixes (through 2026-12-27):** live LinkedIn post detection and extraction use verified semantic selectors and aria-labels; comment text is excluded; `/safety/go/` redirect wrappers resolve to final URLs; live `/posts/<slug>-activity-<digits>` permalinks, clipboard payloads and nested anchors supply the canonical source URL and activity URN; `captureVisibleTab` works from the inline button via `<all_urls>` host permission; missing screenshot blobs render a stable fallback instead of an endless skeleton; the **Event** category is available in classification, the drawer and the sidebar; full post text is shown with screenshots; inline capture saves the screenshot crop from the same button without losing structured data; dedupe and OCR queueing work; the dysfunctional scanner UI was removed. The owner reported the inline-save fix worked after reloading the extension in their authenticated Chrome.
- The project is on GitHub branch `feat/postvault-inline-capture`; the `0.1.1`/`0.1.2`/`0.1.3` working-tree changes are uncommitted at the time of this update.
- BMad setup is initialized, with the personal LinkedIn capture epic at `_bmad-output/epic-personal-linkedin-library/`.
- Versioning and change tracking are defined in [CHANGELOG.md](CHANGELOG.md). Current pre-stable version is `0.1.4`; Chrome displays the numeric manifest version.

## 9. Open decisions

Remaining decisions:

1. **AI consent:** AI stays off unless configured; should each AI action repeat what data leaves the browser, or is the settings disclosure enough?
2. **Library size/storage:** Settings shows storage used; should PostVault also warn when the browser profile approaches a storage limit?
3. **Reminder expectation:** are browser notifications sufficient, or must reminders reach the owner when Chrome is closed?

Settled for v1: one-click save from the inline **Save to PostVault** button on each feed post; complete stitched post screenshot capture (capped at four viewport heights, low-resolution JPEG, sticky bar hidden, scroll restored) from that same action with graceful fallback; complete post text, author, source URL, and resolved direct outbound links; side-panel scanner removed; recent-save row opens the dashboard drawer; duplicate-save notice says `Post by "<author>" was already saved`; the recent list shows on every side-panel tab once saves exist; the capture notice stays visible for 2 seconds and fades for 0.25 seconds; light default with shared persisted dark mode toggled from the dashboard sidebar footer or side-panel header; personal use in Chrome; local deterministic categories with owner-editable multiple assignments; `0.1.x` pre-stable version line with `1.0.0` only when the core workflow is declared stable.

## 10. Suggested next planning step

Run the owner's real-Chrome walkthrough of version `0.1.4`: reload the unpacked extension from `dist/` (accepting the updated host-permission prompt), save a short and a tall LinkedIn post from a live logged-in feed and confirm the saved card shows a canonical source URL with an **Open original post** link, the screenshot appears, the dashboard shows **Event** in the sidebar, and missing screenshot blobs render the fallback instead of a skeleton. Review the remaining open decisions above before planning the next increment.

## 11. Versioning and change tracking

- `package.json` is the version source of truth. The build script writes that numeric version into `dist/manifest.json`, and a unit test enforces that `src/manifest.json` matches.
- The dashboard Settings/about section and side panel display `chrome.runtime.getManifest().version`, so the UI reflects the extension build actually loaded in Chrome.
- Pre-stable releases stay in `0.1.x`; only verified batches advance the patch digit. Unbuilt or unverified work stays under `[Unreleased]` in `CHANGELOG.md` with no version number. When the core save-to-find workflow is declared stable, the project moves to `1.0.0` and standard semantic versioning.
- Every notable change, fix, removal, and improvement is recorded in `CHANGELOG.md` under Added, Changed, Fixed, or Removed before release.
