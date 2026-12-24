# PostVault — Project Aim & Architecture Brief

**Status:** Working draft; some product choices remain open.  
**Updated:** 2026-12-24  
**Purpose:** Record what PostVault is for, what it should deliver, and how the current design is intended to work. Confirm open questions before treating them as final requirements.

## 1. Aim

PostVault is intended to help a person save useful LinkedIn posts and find value in them later, instead of losing them in a busy feed or a pile of browser bookmarks. The hoped-for experience is simple: save a post while browsing, add personal context or a follow-up, and later find it by searching the post, its author, a topic, text in an image, or the user's own notes. The dashboard should also give the user an overview of the kinds of content they have saved, such as topics of interest, job opportunities, and posts that suggest an action or task.

**Draft product promise:** “Save the ideas worth keeping. Find them again when they matter.” This is a proposed summary, not a tagline decision.

**Working audience assumption:** one person who regularly finds professional ideas, advice, or resources on LinkedIn and wants a private, searchable reference library. Whether this is only a personal tool or will be shared or sold is undecided.

## 2. Intended user experience

A user should be able to:

1. Save a LinkedIn post from the browser without copying its contents by hand.
2. Keep useful context: source link, author, readable post text, save date, and—when available—a screenshot.
3. Add a private note, personal takeaway, tags, a task, or a reminder.
4. Return to a personal library and search or filter saved items.
5. Find items using text recognized from screenshots when local OCR succeeds.
6. Back up the library and restore it later, including screenshots when available.
7. See a dashboard overview that groups saved content into useful categories, for example topics of interest, job opportunities, and actionable posts.
8. Add an actionable post to an in-app task list while keeping the task connected to the saved post, its available content, and its LinkedIn source.

PostVault may suggest tags locally from hashtags, known topics, repeated words, and OCR text. The user can add or dismiss tags. Optional AI may create a summary and tag suggestions when the user explicitly enables and configures a provider. Tasks and reminders are lightweight ways to act on a saved post.

These capabilities exist in the current codebase; their exact experience, completeness, and acceptance criteria still need a user walkthrough.

## 3. Expected outputs

### For the user

- A saved item in the PostVault library, linked back to its LinkedIn source.
- A screenshot when capture is available and the user chooses or triggers it.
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

## 5. High-level architecture (current implementation)

PostVault is a Chrome Manifest V3 extension. Its current responsibilities are divided as follows:

| Part | Responsibility |
| --- | --- |
| LinkedIn page helper | Detects eligible posts and extracts visible page information on LinkedIn. |
| Extension background worker | Coordinates extension events and messages between the page helper, side panel, and processing components. |
| Side panel | Provides quick saving while browsing; can request a visible-tab screenshot and crop it around a post. |
| Dashboard | Provides the larger library experience: browsing, search, editing, tags, tasks, reminders, settings, and backups. |
| Local database | Stores item records and screenshot image files in browser-managed IndexedDB. |
| Local processing | Creates topic/keyword tags and uses Tesseract.js for OCR without sending those operations to a server. |
| Optional AI connection | Calls a user-configured OpenAI-compatible chat-completions endpoint for summaries and tags; this is a network feature, not local processing. |
| Backup/restore | Exports items and screenshots as JSON and imports a backup into the local library. |

### Simplified data flow

1. The user chooses to save a LinkedIn post.
2. The extension reads details available on the current page and may capture a screenshot.
3. Post details are saved locally; screenshot data is stored separately from item text and metadata.
4. Local OCR and tagging can process the saved content. The item remains usable if processing is skipped or fails.
5. If the user enabled AI, relevant content can be sent to the configured provider for a summary and tag suggestions.
6. The user searches or filters the local library, edits an item, or exports/restores a backup.

## 6. Data and privacy expectations

- **No PostVault account/server is part of the current core design.** The current repository does not show a PostVault backend.
- Saved records, notes, tags, task/reminder details, OCR text, and screenshots are intended to remain in browser extension storage.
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

- The repository contains a Chrome extension with a LinkedIn page helper, side panel, dashboard, background worker, local data libraries, and an offscreen OCR page.
- The data model represents posts/articles/pages, authors, notes, tags, screenshots, OCR, AI enrichment, tasks, and reminders.
- Local search supports text, phrases, exclusions, tag and author matching, and task/reminder/screenshot/note/OCR/AI filters.
- JSON backup/restore code includes screenshot data.
- In the last recorded check, build and TypeScript checks passed and all 94 unit tests passed. This does not prove manual testing in Chrome against current LinkedIn pages.
- Git was initialized, but the repository had no commits in the last recorded check.
- BMad setup for this project remains paused; this brief does not initialize it or change project files.

## 9. Open decisions

These are deliberately not guessed:

1. **First-use priority:** quickest one-click save, or review/edit details before saving?
2. **Screenshot behavior:** capture by default, or keep it optional to save space?
3. **AI consent:** keep AI off until enabled (as now), and should each AI action remind the user what data leaves the browser?
4. **Target browser:** Chrome desktop only for now?
5. **Library size/storage:** should users see storage use and receive warnings as limits approach?
6. **Reminder expectation:** are browser notifications enough, or must reminders reach users when Chrome is closed?
7. **Product direction:** personal tool, something for friends/colleagues, or a wider-release product?
8. **Category behavior:** should a post be allowed to appear in more than one dashboard category, and should categories be suggested automatically, chosen by the user, or both?
9. **Success definition:** what would make you say “this is useful enough to use every day”?

## 10. Suggested next planning step

Walk through one real example in plain language: find a LinkedIn post worth keeping, save it, add a note or reminder, then find it again later. Use that journey to answer the open questions and create a prioritized first-release checklist. Plan implementation only after the goal and first-use experience are agreed.
