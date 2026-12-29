---
tracker_id: "beKCnFC6"
id: 1
type: story
title: "Save a LinkedIn post from its on-post action"
parent: "epic-personal-linkedin-library"
covers: ["REQ-01", "REQ-02", "REQ-03", "REQ-04", "REQ-05", "REQ-06", "REQ-07", "REQ-08", "REQ-22", "REQ-23", "REQ-24", "REQ-25", "REQ-26", "REQ-27", "REQ-28", "REQ-29", "REQ-30", "REQ-31"]
okrs: ["OKR-1"]
invariants: ["INV-01", "INV-03"]
context: ["src/content.ts", "src/manifest.json", "src/lib/types.ts", "src/lib/items.ts", "src/lib/db.ts", "src/background.ts", "src/dashboard/App.tsx", "src/dashboard/components/DetailDrawer.tsx", "src/lib/utils.ts", "tests/e2e.mjs", "tests/unit/items.test.ts", "tests/unit/utils.test.ts"]
after: []
refined: true
hitl: true
risk: medium
remote: "https://trello.com/c/beKCnFC6/3-save-a-linkedin-post-from-its-on-post-action"
tracker_status: review
---

# Save a LinkedIn post from its on-post action

## Description

The owner saves a LinkedIn post from an action attached to that post, with its available text, author, real source URL when available or owner-added, and outbound links in the local library; its saved records and built inline save control are reused by later capture stories. Available author, text, links, and URN are extracted before post-menu interaction; a real source URL is resolved inside the click gesture before the stitched screenshot (bounded 1.8s, non-fatal) with post-save enrichment as fallback; missing fields, including the source URL, are named instead of blocking the save. `postvault-fix-v2` Steps 1–5 define the blocking fixes for this story: save first, right-click selected-text fallback, LinkedIn adapter isolation, post-save/pre-screenshot URL enrichment, and sanitized real-markup fixtures. Steps 1–4 are built; Step 5 remains.

## Requirements

- **REQ-01 — Per-post save action:** WHEN the owner views a LinkedIn post available in the current page, the extension shall display a save action associated with that post.
- **REQ-02 — Full post text:** WHEN the owner activates the save action, the extension shall capture the full post text available on the page, including expanded text when LinkedIn makes it available.
- **REQ-03 — Source URL (best-effort):** WHEN the owner activates the save action, the extension shall record a real LinkedIn URL for that post when one is available and shall never construct or guess a URL.
- **REQ-04 — Author:** WHEN the owner activates the save action, the extension shall capture the post author's available name.
- **REQ-05 — Outbound links:** WHEN the owner activates the save action, the extension shall capture the direct HTTP(S) links contained in the post.
- **REQ-06 — Local library record:** WHEN post data is captured, the extension shall save the available post data and outbound links in local browser storage and make the item available in the dashboard.
- **REQ-07 — Partial capture feedback:** IF a requested field cannot be captured, THEN the extension shall preserve captured values, save the post when at least one of post text, source URL, author, or outbound link is available, and identify each missing field in the save feedback.
- **REQ-08 — Empty capture handling:** IF the extension captures no post text, source URL, author, or outbound link, THEN the extension shall not create an empty library item.
- **REQ-22 — Save-first resilience:** WHEN the owner activates the inline save action, the extension shall capture the available author, text, links, and URN before any post-menu interaction and resolve the real source URL (when available) with a bounded max-1.8s timeout inside the click gesture before the stitched screenshot; a missing, timed-out, or failed source-URL lookup or author detail shall never block, discard, or fail the save, and the saved record shall report any missing fields (`missing: source URL`, etc.).
- **REQ-23 — Owner-added source URL:** WHEN a saved post has no source URL, the extension shall let the owner add or change a valid http(s) source URL later in the dashboard drawer.
- **REQ-24 — URL-less duplicate detection:** IF two saved posts have no source URL and no post URN, THEN duplicate detection shall treat them as duplicates only when both author and post text match.
- **REQ-25 — Fallback selected-text save:** WHEN the owner activates the extension's right-click action with text selected on a LinkedIn page, the extension shall save the selected text and the page address without requiring any LinkedIn post selector to match.
- **REQ-26 — Fallback URL eligibility:** WHEN the right-click action records a page address as source URL, the extension shall record it only on a LinkedIn `/posts/` or `/feed/update/` page and shall leave source URL empty on other pages.
- **REQ-27 — LinkedIn adapter isolation:** The extension shall keep all LinkedIn selectors and page-reading logic in one adapter module, and the save function shall accept partial data without importing LinkedIn selectors.
- **REQ-28 — Failure-step logging:** IF a LinkedIn capture or URL-lookup step fails, THEN the extension shall log which step or lookup method failed without logging post text; if LinkedIn does not use `navigator.clipboard.writeText`, implementation shall stop and report it instead of guessing.
- **REQ-29 — Post URL resolution and enrichment:** WHEN a post is saved, the extension shall resolve a real URL by trying in order: (1) page address (`location.origin + location.pathname` when the path starts with `/posts/` or `/feed/update/` and the clicked post is the page's main post), (2) a real `/posts/...` or `/feed/update/...` link inside the post card (ignoring company page links and, on reshares, the embedded original's link), and (3) opening that card's `...` menu, waiting for and clicking `"Copy link to post"` (kept in one named constant for language changes), caught by a page-world script at `document_start` that wraps `navigator.clipboard.writeText` and passes the text to the extension before calling the original while a lookup is pending. Resolution runs inside the click gesture before the screenshot with a 1.8s bound; if it still fails, a post-save enrichment attempt attaches the URL to that same saved record using the same order (3s timeout). The extension shall accept only `https://www.linkedin.com/` post links, run one lookup at a time, log skipped steps via `console.info` without post text, and close the menu.
- **REQ-30 — URL resolution failure:** IF source-URL lookup fails or times out before or after the save, THEN the extension shall keep the saved record with source URL marked missing and shall never block or lose the save.
- **REQ-31 — Real-markup fixtures:** The capture test suite shall include sanitized real LinkedIn markup fixtures of one feed card and one post page, including a post with no URL and a post with no matching save button.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-03` (LinkedIn boundaries).
- Must not change: Existing dashboard library, search, tags, tasks, reminders, categories, screenshot display, backups, and shared theme behavior.
- Must not change: The extension does not publish, like, message, or read posts unavailable in the owner's current LinkedIn session.
- Working rules: Before coding, list the existing files and functions that will change; add the feature without changing the save path (except for the explicitly ordered `postvault-fix-v2` steps); if the save path must change, stop and tell the owner why; afterwards run the existing tests and tell the owner what to check on the live page.
- Do not change the save path for unrelated features; the save path is changed only for the current `postvault-fix-v2` step and only after the previous step's owner live check passes.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-01 | A LinkedIn post visible in the current page | A save action is associated with that post, including posts added to the feed after initial load | Content-script test with dynamic-feed fixture |
| REQ-02–REQ-05 | Post with expanded text, author, real source permalink, and multiple direct links | One capture contains the complete available text, author, real source URL when available, and each outbound URL; no URL is constructed when absent | Extraction tests using a representative DOM fixture and missing-URL case |
| REQ-06 | Captured post data | One local record appears in the dashboard and remains after reload | Unit/integration test plus dashboard check |
| REQ-07 | One or more fields cannot be extracted but at least one of text, URL, author, or outbound link exists | Available values are retained, the post still saves, and each missing field name appears beside the post action and in the notice | Partial-capture test |
| REQ-08 | No post text, source URL, author, or outbound link can be captured | No empty record is created and capture failure is shown | Empty-capture test |
| REQ-22 | Owner clicks Save on a feed post; lookup succeeds or fails/times out | Post saves with text, author, links, screenshot; pre-screenshot URL resolution stores the real URL when available and a failure still saves and reports `Saved; missing: source URL.` | E2E complete-save and missing-source-URL cases; unit timeout/save tests |
| REQ-23 | Saved URL-less post opened in dashboard drawer | Owner enters a valid http(s) URL and saves; value persists and a LinkedIn post URL derives its URN; invalid/non-http(s) input is rejected with a toast | Dashboard drawer E2E and unit validation test |
| REQ-24 | Two URL-less posts with different author/text; then same author and text | Different posts save separately; matching author and text is detected as duplicate | Unit duplicate-detection test and E2E |
| REQ-25, REQ-26 | Right-click action with selected text on a feed page and on a non-post page | Selected text and page address save with no LinkedIn selector matching; page address is stored as source URL only on `/posts/` or `/feed/update/` | Context-menu E2E/unit test (Step 2) |
| REQ-27, REQ-28 | LinkedIn adapter module bounds; failure log check | All selectors/page reading live in the adapter; save function accepts partial data without selector imports; failed step name is logged without post text | Unit import/boundary test plus failure-log test (Step 3) |
| REQ-29, REQ-30 | Post saved with URL resolution inside click gesture before screenshot (page address → card link → "Copy link to post", 1.8s bound, menu closed, `https://www.linkedin.com/` post links only); then fails/times out and falls back to post-save enrichment (3s timeout) | Real URL is stored on the saved record; failure/timeout in both attempts leaves record saved with source URL missing; skipped steps logged via `console.info` without post text; no URL guessed | Main E2E step 04 and helper unit tests; owner live check pending on current LinkedIn |
| REQ-31 | Sanitized real feed-card and post-page HTML fixtures including no-URL and no-button cases | Fixtures load in tests and prove expected capture assertions; live behavior remains unverified until live check | Fixture-based automated test (Step 5) |
| OKR-1 | Owner uses the built extension on a current LinkedIn post with an outbound link | Post details and link are available in the local dashboard | Owner-run Chrome walkthrough; report as NOT VERIFIED if no live LinkedIn session is available |

Verify: Load the extension in Chrome, open a LinkedIn post with an outbound link, activate the post's save action, and confirm the saved record contains the full available text, author, real source URL when available (or `missing: source URL` with the URL addable later), and outbound URLs after reloading the dashboard. For `postvault-fix-v2`, run the owner live check after each step and report each item as automated pass, live pass, or unverified; mark a LinkedIn change Done only after its live check passes.

## References

- parent — _bmad-output/epic-personal-linkedin-library/epic-personal-linkedin-library.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2 and 4–7
- architecture — src/content.ts
- architecture — src/lib/types.ts
- architecture — src/lib/db.ts

## Notes

- The owner performs the real-LinkedIn walkthrough with their own Chrome session.
- Source conflict (2026-12-27): `postvault-fix-v2` Step 1 names a missing date and a no-text-and-no-URL error threshold, while Story 1 REQ-08 rejects a record when no post text, source URL, author, or outbound link is captured and Story 1 has no post-date requirement. Story 1 acceptance criteria win.
- Decision: 2026-12-27 — Resolved in favor of Story 1 acceptance criteria per `postvault-fix-v2` working rules: REQ-08 stays unchanged, no post-date field is added, and no missing-date feedback is tracked; reported the conflict to the owner.
- Decision: 2026-12-27 — `postvault-fix-v2` is the ordered fix plan for this story: Step 1 save first (`0.1.6`, implemented, live check pending), Step 2 right-click selected-text fallback, Step 3 LinkedIn adapter isolation, Step 4 post-save URL enrichment, Step 5 sanitized real-markup fixtures. Run one step at a time and stop for the owner's live check after each.
- Decision: 2026-12-27 — Working rules: before coding, list the existing files and functions that will change; add the feature without changing the save path unless the ordered `postvault-fix-v2` step requires it, in which case stop and tell the owner why; afterwards run the existing tests and tell the owner what to check on the live page.
- Decision: 2026-12-27 — Report every `postvault-fix-v2` item as automated pass, live pass, or unverified; mark a LinkedIn change Done only after its live check passes. Story 1 stays in Review until blocking bugs are fixed and verified.
- Built: 2026-12-27 — Version `0.1.6` implements Step 1: save happens immediately without source-URL lookup, missing fields are reported including `missing: source URL`, drawer Source URL editing is available, and URL-less duplicate detection matches only when both author and post text match.
- Built: 2026-12-27–2026-12-28 — Steps 2–4: `0.1.7` adds right-click selected-text fallback; `0.1.9` isolates the LinkedIn adapter/save client and fixes direct `/posts/...` pages; `0.1.10` adds post-save URL enrichment and clickable drawer Source URL.
- Built: 2026-12-29 — Version `0.1.18` hardens the save path: extraction happens before post-menu interaction, source URL resolves inside the click gesture before the stitched screenshot (bounded 1.8s), the live card is re-found if LinkedIn re-renders, post-save enrichment remains fallback, skipped lookup steps log via `console.info`, and author enrichment runs strictly fire-and-forget after the save response. Automated pass (typecheck, 19 files/175 tests, profile E2E 16/16, main E2E, build); owner live check pending. Step 5 (sanitized real-markup fixtures) is not built.
