# PostVault — Project Aim & Architecture Brief

**Status:** Working product brief; a floating per-post save icon and a per-post screenshot-capture story remain open.  
**Updated:** 2026-12-24  
**Purpose:** Record PostVault's personal-use goal, expected behavior, current design, and the remaining work. The architecture below distinguishes implemented behavior from the floating-icon and screenshot-capture follow-ups.

## 1. Aim

PostVault helps its owner save useful LinkedIn posts and find value in them later, instead of losing them in a busy feed or a pile of browser bookmarks. The primary flow is one click on a floating PostVault save icon displayed on each individual post in the feed: save that post's text, author, source link, outbound links, and a screenshot crop of the post when available. The owner can add personal context or a follow-up, then find the post later by searching its content, author, topic, image text, or notes. The dashboard groups saved content into needs such as learning, action/task, and job opportunity.

**Draft product promise:** “Save the ideas worth keeping. Find them again when they matter.” This is a proposed summary, not a tagline decision.

**Audience:** the owner is the end user. This is a private, personal-use Chrome extension; a public or commercial launch is out of scope.

## 2. Intended user experience

A user should be able to:

1. Click the floating PostVault save icon displayed on each individual LinkedIn feed post; capture that post, not the whole feed or page.
2. Keep useful context: source link, author, full readable post text, outbound links, save date, and—when available—a screenshot cropped to the selected post's visible bounds. The screenshot supplements the searchable text; it does not replace it.
3. Add a private note, personal takeaway, tags, a task, or a reminder.
4. Return to a personal library and search or filter saved items.
5. Find items using text recognized from screenshots when local OCR succeeds.
6. Back up the library and restore it later, including screenshots when available.
7. See a dashboard overview that groups saved content into useful categories, for example topics of interest, job opportunities, and actionable posts.
8. Add an actionable post to an in-app task list while keeping the task connected to the saved post, its available content, and its LinkedIn source.

PostVault may suggest tags locally from hashtags, known topics, repeated words, and OCR text. The user can add or dismiss tags. Optional AI may create a summary and tag suggestions when the user explicitly enables and configures a provider. Tasks and reminders are lightweight ways to act on a saved post.

The structured text/link capture, local library, and category flows are implemented and covered by mock-feed tests. The per-post save control currently renders as an inline Save to PostVault button; replacing it with a floating save icon on each feed post is a follow-up story. A screenshot crop initiated by that same per-post action is a second remaining capture story. Authenticated behavior against current LinkedIn markup still needs the owner's Chrome walkthrough.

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
| LinkedIn page helper | Detects eligible feed posts, attaches a per-post save control to each detected post (currently an inline button; the floating save icon is pending Story 4), extracts that post's text/author/source/links, and can report its viewport bounds. |
| Extension background worker | Coordinates extension events, validates and stores structured post data, and routes requests between the page helper, side panel, and processing components. |
| Side panel | Provides the existing quick-save flow and can request a visible-tab screenshot cropped around a selected post. |
| Floating per-post save icon follow-up | Pending Story 4: replace the current inline save button with a floating save icon on each detected feed post; clicking the icon captures that post. |
| Per-post screenshot follow-up | Pending Story 3: connect the same per-post save icon to a screenshot crop of that post's visible bounds and store it with the same item; screenshot failure must not discard text or links. |
| Dashboard | Provides the larger library experience: browsing, search, editing, tags, tasks, reminders, settings, and backups. |
| Local database | Stores item records and screenshot image files in browser-managed IndexedDB. |
| Local processing | Creates topic/keyword tags and uses Tesseract.js for OCR without sending those operations to a server. |
| Optional AI connection | Calls a user-configured OpenAI-compatible chat-completions endpoint for summaries and tags; this is a network feature, not local processing. |
| Backup/restore | Exports items and screenshots as JSON and imports a backup into the local library. |

### Simplified data flow

1. The owner clicks the floating PostVault save icon displayed on one LinkedIn post in the feed.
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
- The current per-post control is an inline Save to PostVault button that captures structured post text, author, source URL, and outbound links. Replacing that button with a floating save icon on each feed post is the next follow-up (Story 4); per-post screenshot capture from the same click is the following Story 3.
- The data model stores items, outbound links, categories, notes, tags, tasks/reminders, OCR/AI metadata, and screenshot blobs separately in IndexedDB.
- The dashboard includes the three local categories and user-editable multi-assignment; screenshot display already works for saved screenshots.
- In the latest automated check, build and TypeScript checks passed, all 100 unit tests passed, and all 20 E2E steps passed against a mock LinkedIn feed. Authenticated live LinkedIn behavior is not verified.
- The project is on GitHub branch `feat/postvault-inline-capture`; the first version was committed and pushed.
- BMad setup is initialized, with the personal LinkedIn capture epic at `_bmad-output/epic-personal-linkedin-library/`.

## 9. Open decisions

Remaining decisions:

1. **AI consent:** AI stays off unless configured; should each AI action repeat what data leaves the browser, or is the settings disclosure enough?
2. **Library size/storage:** Settings shows storage used; should PostVault also warn when the browser profile approaches a storage limit?
3. **Reminder expectation:** are browser notifications sufficient, or must reminders reach the owner when Chrome is closed?

Settled for v1: one-click save from a floating icon on each feed post, personal use in Chrome, local automatic categories with owner-editable multiple assignments, and a pass/fail save-to-category-and-find walkthrough. The floating per-post save icon and per-post screenshot capture remain implementation stories; screenshot failure must not block saving structured content.

## 10. Suggested next planning step

Complete Story 4: replace the inline per-post save button with a floating save icon on each LinkedIn feed post that captures that post when clicked. Then complete Story 3 so the same per-post save icon also attaches a screenshot cropped to the selected post, without losing the text-and-link save if image capture fails. Then run the owner walkthrough on a current LinkedIn page to verify the post boundary, screenshot crop, saved record, and dashboard result.
