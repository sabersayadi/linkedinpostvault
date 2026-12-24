# PostVault — Project Aim & Architecture Brief

**Status:** Working product brief; a per-post screenshot-capture story remains open.  
**Updated:** 2026-12-24  
**Purpose:** Record PostVault's personal-use goal, expected behavior, current design, and the remaining work. The architecture below distinguishes implemented behavior from the screenshot-capture follow-up.

## 1. Aim

PostVault helps its owner save useful LinkedIn posts and find value in them later, instead of losing them in a busy feed or a pile of browser bookmarks. The primary flow is one click on the inline Save to PostVault button displayed on each individual post in the feed: save that post's text, author, source link, outbound links, and a screenshot crop of the post when available. The owner can add personal context or a follow-up, then find the post later by searching its content, author, topic, image text, or notes. The dashboard groups saved content into needs such as learning, action/task, and job opportunity.

**Draft product promise:** “Save the ideas worth keeping. Find them again when they matter.” This is a proposed summary, not a tagline decision.

**Audience:** the owner is the end user. This is a private, personal-use Chrome extension; a public or commercial launch is out of scope.

## 2. Intended user experience

A user should be able to:

1. Click the inline Save to PostVault button displayed on each individual LinkedIn feed post; capture that post, not the whole feed or page.
2. Keep useful context: source link, author, full readable post text, outbound links, save date, and—when available—a screenshot cropped to the selected post's visible bounds. The screenshot supplements the searchable text; it does not replace it.
3. Add a private note, personal takeaway, tags, a task, or a reminder.
4. Return to a personal library and search or filter saved items.
5. Find items using text recognized from screenshots when local OCR succeeds.
6. Back up the library and restore it later, including screenshots when available.
7. See a dashboard overview that groups saved content into useful categories, for example topics of interest, job opportunities, and actionable posts.
8. Add an actionable post to an in-app task list while keeping the task connected to the saved post, its available content, and its LinkedIn source.

PostVault may suggest tags locally from hashtags, known topics, repeated words, and OCR text. The user can add or dismiss tags. Optional AI may create a summary and tag suggestions when the user explicitly enables and configures a provider. Tasks and reminders are lightweight ways to act on a saved post.

The structured text/link capture, local library, and category flows are implemented and covered by mock-feed tests. The per-post save control renders as an inline Save to PostVault button in the feed, and the owner chose to keep it. A screenshot crop initiated by that same per-post action remains a capture story. Authenticated behavior against current LinkedIn markup still needs the owner's Chrome walkthrough.

## 3. Expected outputs

### For the user

- A saved item in the PostVault library, linked back to its LinkedIn source.
- A screenshot crop of the selected post when capture succeeds; screenshot failure leaves the structured post record usable and explains that no image was attached.
- Locally recognized screenshot text and locally generated tag suggestions when processing succeeds.
- Optional AI summary and AI tag suggestions only when AI is enabled and configured.
- Search results, tag views, task/reminder views, and a portable backup file when requested.
- A dashboard overview of saved-content categories, including examples such as topics of interest and job opportunities.
- Tasks created from LinkedIn posts that retain a clear connection to the saved post and its available content/source.

### For a dependable first release

- A buildable Chrome extension package that can be loaded in Chrome.
- A clear, friendly first-use path for installing it, saving a post, and finding it again.
- Reliable local saving, editing, search, backup, and restore.
- Understandable errors when browser access, screenshot capture, OCR, reminders, or AI cannot complete.
- Tests for core behavior and a real-browser check of the main save-to-find journey.
- User-facing privacy and data-handling explanations that match the actual implementation.

## 4. Design principles

1. **Personal library first:** The saved library is the center; capture and AI support it.
2. **Local-first by default:** Core saving and organization should not require a PostVault account or PostVault-hosted server.
3. **Be honest about network use:** Optional AI is not local. The current implementation sends post text and some user-provided context to the AI endpoint configured by the user; when enabled, it may also send a screenshot if vision is enabled. Explain this before enabling it.
4. **User remains in control:** Automatic and AI tags are suggestions. Let users edit or remove their entries.
5. **Graceful degradation:** If screenshots, OCR, notifications, or AI fail, keep the saved item usable and explain what happened.
6. **Portable data:** Users need a way to export and restore their library.
7. **Respect the source website:** Read only what is needed to save a post; do not automate posting, liking, messaging, or other LinkedIn actions.

## 5. High-level architecture (current implementation and follow-ups)

PostVault is a Chrome Manifest V3 extension. Its current responsibilities are divided as follows:

| Part | Responsibility |
| --- | --- |
| LinkedIn page helper | Detects eligible feed posts, attaches a per-post save control to each detected post (the inline Save to PostVault button), extracts that post's text/author/source/links, and can report its viewport bounds. |
| Extension background worker | Coordinates extension events, validates and stores structured post data, and routes requests between the page helper, side panel, and processing components. |
| Side panel | Provides the existing quick-save flow and can request a visible-tab screenshot cropped around a selected post. |
| Per-post screenshot follow-up | Pending Story 3: connect the same inline save button to a screenshot crop of that post's visible bounds and store it with the same item; screenshot failure must not discard text or links. |
| Dashboard | Provides the larger library experience: browsing, search, editing, tags, tasks, reminders, settings, and backups. |
| Local database | Stores item records and screenshot image files in browser-managed IndexedDB. |
| Local processing | Creates topic/keyword tags and uses Tesseract.js for OCR without sending those operations to a server. |
| Optional AI connection | Calls a user-configured OpenAI-compatible chat-completions endpoint for summaries and tags; this is a network feature, not local processing. |
| Backup/restore | Exports items and screenshots as JSON and imports a backup into the local library. |

### How LinkedIn feed posts are loaded and extracted

The content script runs on `https://*.linkedin.com/*` at `document_idle`. It does not scan only once: a `MutationObserver` watches the page for added nodes and attribute changes (`class`, `data-urn`, `data-id`, `data-sdui-anchor-id`, `id`, `href`), and a short debounce re-runs `syncInlineSaveActions()` so posts loaded later by scrolling or feed pagination receive their own button.

Current LinkedIn stores each post's activity on a feed-header anchor:

```js
[data-sdui-anchor-id^="feed-header-urn:li:activity:"]
// example: data-sdui-anchor-id="feed-header-urn:li:activity:7541166864115298306-0"
```

The extraction flow is:

1. Find feed-header anchors (`data-sdui-anchor-id` containing `urn:li:activity:`, `urn:li:share:`, or `urn:li:ugcPost:`) alongside legacy post selectors.
2. Read the activity ID from the header attribute with `/urn:li:(?:activity|share|ugcPost):\d+/` (the regex extracts the numeric ID from prefixed values such as `feed-header-urn:li:activity:...-0`).
3. Promote the header to its post container by walking ancestors until one contains `[data-testid="expandable-text-box"]`, stopping before any ancestor that contains another post's activity URN. No dynamically generated `componentkey` or hashed CSS class is used for this lookup.
4. Read the author from the header's `innerText`, the post text from `[data-testid="expandable-text-box"]` (preserving line breaks and numbered lists, with trailing "see more" text removed), and the post's permalink/outbound links from the container.
5. Skip duplicate containers and URNs, then inject one inline Save to PostVault button (inside a shadow root) at the top of each detected post.

Legacy selectors and fallback text/author extraction remain for older markup. Missing text, author, or activity IDs degrade gracefully: the parser still extracts what is present, uses the existing fallback item key when no URN exists, and the save path reports missing fields instead of inventing content.

### Simplified data flow

1. The owner clicks the inline Save to PostVault button displayed on one LinkedIn post in the feed.
2. The page helper extracts that post's full available text, author, source URL, and direct outbound links.
3. The follow-up screenshot story attempts to capture and crop the selected post's visible bounds during the same save action; it must not capture the whole feed or neighboring posts.
4. Post data is saved locally. If the screenshot succeeds, its image blob is stored separately and associated with the same item; if it fails, text and links remain saved and the UI reports the missing screenshot.
5. Local OCR, tags, and categories process the saved content. The item remains usable if optional processing fails.
6. If the owner enabled AI, relevant content can be sent to the configured provider for a summary and tag suggestions.
7. The owner searches or filters the local library, edits an item, or exports/restores a backup.

## 6. Data and privacy expectations

- **No PostVault account/server is part of the current core design.** The current repository does not show a PostVault backend.
- Saved records, outbound links, notes, tags, category assignments, task/reminder details, OCR text, and screenshots are intended to remain in browser extension storage.
- Browser storage is tied to a browser/profile and can be lost when browser data or the extension is removed. Backups matter; explain this to users.
- Optional AI uses an external service chosen/configured by the user. The current AI prompt can include post text, note, comment/takeaway, OCR text, and an open task; it may include the screenshot when vision is on. The provider may handle this data under its own policies. Verify the disclosure and consent experience before release.
- The AI API key is currently held in Chrome local extension storage. Review the security implications and user guidance before public release.
- The extension declares LinkedIn access and optional web-host permissions for AI endpoints. Keep permission prompts and explanations narrow and understandable.
- Backup files may contain personal notes and screenshots; treat them as private user data.

## 7. First-release scope boundaries

**In scope:** saving LinkedIn posts and source links; local library and search; notes and tags; screenshot capture; OCR; tasks/reminders; local tag suggestions; optional, explicitly configured external AI; backup/restore; clear setup, permissions, privacy information, and error states.

**Not currently promised:** cloud sync; a PostVault account or hosted database; reliable capture of every LinkedIn content type (site changes may affect extraction); access to content the user cannot normally access; automated LinkedIn actions; AI without an external provider; guaranteed reminders when Chrome is closed or browser notifications are unavailable.

Revisit these boundaries only if the product goal changes.

## 8. What is known today

- The repository contains a Chrome Manifest V3 extension with a LinkedIn page helper, per-post save control, side panel, dashboard, background worker, local data libraries, and an offscreen OCR page.
- The current per-post control is an inline Save to PostVault button that captures structured post text, author, source URL, and outbound links. The owner chose to keep the inline button; per-post screenshot capture from the same click is the remaining Story 3.
- The data model stores items, outbound links, categories, notes, tags, tasks/reminders, OCR/AI metadata, and screenshot blobs separately in IndexedDB.
- The dashboard includes the three local categories and user-editable multi-assignment; screenshot display already works for saved screenshots.
- In the latest automated check, build and TypeScript checks passed, all 100 unit tests passed, and all 21 E2E steps passed, including live-style DOM fixtures for feed-header anchors, expandable text boxes, multiple posts, dynamic insertion, long text, and missing fields. An authenticated live LinkedIn walkthrough by the owner is still pending.
- **Recent fix (2026-12-24):** the content script originally matched only legacy `data-urn`/`data-id` post cards and missed current LinkedIn feed markup, so no per-post button appeared. The parser now uses the verified `data-sdui-anchor-id` feed-header selector, climbs to the post container containing `[data-testid="expandable-text-box"]`, associates author/activity ID/post text with the same post, dedupes posts, and handles dynamically loaded feed content. The same fix was covered by the 21-step E2E suite.
- The project is on GitHub branch `feat/postvault-inline-capture`; the first version and the live LinkedIn extraction fix are committed and pushed.
- BMad setup is initialized, with the personal LinkedIn capture epic at `_bmad-output/epic-personal-linkedin-library/`.

## 9. Open decisions

Remaining decisions:

1. **AI consent:** AI stays off unless configured; should each AI action repeat what data leaves the browser, or is the settings disclosure enough?
2. **Library size/storage:** Settings shows storage used; should PostVault also warn when the browser profile approaches a storage limit?
3. **Reminder expectation:** are browser notifications sufficient, or must reminders reach the owner when Chrome is closed?

Settled for v1: one-click save from the inline Save to PostVault button on each feed post, personal use in Chrome, local automatic categories with owner-editable multiple assignments, and a pass/fail save-to-category-and-find walkthrough. Per-post screenshot capture remains an implementation story; screenshot failure must not block saving structured content.

## 10. Suggested next planning step

Complete Story 3 so the inline per-post save button also attaches a screenshot cropped to the selected post, without losing the text-and-link save if image capture fails. Then run the owner walkthrough on a current LinkedIn page to verify the post boundary, screenshot crop, saved record, and dashboard result.
