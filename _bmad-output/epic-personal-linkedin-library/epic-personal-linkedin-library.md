---
tracker_id: ""
type: epic
status: in-progress
title: "Save and organize LinkedIn posts for personal reuse"
okrs: ["OKR-1"]
invariants: ["INV-01", "INV-02", "INV-03"]
sources: ["PROJECT_AIM_AND_ARCHITECTURE.md"]
companions: []
after: []
refined: true
risk: medium
---

# Save and organize LinkedIn posts for personal reuse

## Description

PostVault lets its owner save a LinkedIn post from an inline save action on the post in the feed, preserve the post and its outbound links locally, and find it later in useful dashboard categories. This extends the current side-panel save flow with an on-post action and explicit multi-category organization.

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
- **REQ-03 — Source URL:** WHEN the owner activates the save action, the extension shall capture the LinkedIn URL for that post.
- **REQ-04 — Author:** WHEN the owner activates the save action, the extension shall capture the post author's available name.
- **REQ-05 — Outbound links:** WHEN the owner activates the save action, the extension shall capture the direct HTTP(S) links contained in the post.
- **REQ-06 — Local library record:** WHEN post data is captured, the extension shall save the available post data and outbound links in local browser storage and make the item available in the dashboard.
- **REQ-07 — Partial capture feedback:** IF a requested field cannot be captured, THEN the extension shall preserve captured values and identify each missing field in the save feedback.
- **REQ-08 — Empty capture handling:** IF the extension captures no post text, source URL, author, or outbound link, THEN the extension shall not create an empty library item.
- **REQ-09 — Automatic categories:** WHEN the extension categorizes a saved post, it shall assign matching categories from Learning, Action/Task, and Job Opportunity using local post content without requiring an external AI provider.
- **REQ-10 — Owner-managed categories:** WHEN the owner edits a saved post's categories, the extension shall let the owner add or remove any available category and assign multiple categories to one post.
- **REQ-11 — Preserve owner assignments:** WHEN automatic categorization runs after the owner has edited a post's categories, the extension shall preserve the owner's category assignments.
- **REQ-12 — Dashboard category views:** WHEN the owner selects a category in the dashboard, the extension shall show every saved post assigned to that category and let the owner open the post record.
- **REQ-13 (OKR-1) — End-to-end verification:** WHEN the owner completes the save-to-category journey on a real LinkedIn post, the acceptance record shall show whether post capture, outbound-link capture, automatic categorization, owner category edits, and dashboard retrieval passed.
- **REQ-14 — Post-scoped screenshot:** WHEN the owner activates the existing per-post save action, the extension shall capture a screenshot cropped to that post's visible bounds, not the whole feed or page.
- **REQ-15 — Local screenshot association:** WHEN the screenshot crop succeeds, the extension shall store the image under the same saved item's ID in the local screenshot store and make it viewable in the item's dashboard details.
- **REQ-16 — Screenshot fallback:** IF screenshot capture or cropping fails, THEN the extension shall keep the structured post record and report that the screenshot was not captured.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1 — Save a post from LinkedIn** | Save a post from its on-page action with its text, source URL, author, and outbound links in the local library. | REQ-01, REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-08 | INV-01, INV-03 | OKR-1 |
| **S2 — Categorize and find posts** | Automatically categorize saved posts, let the owner manage multiple assignments, and browse those categories in the dashboard. | REQ-09, REQ-10, REQ-11, REQ-12, REQ-13 | INV-01, INV-02 | OKR-1 |
| **S3 — Capture the selected post screenshot** | Capture a crop of the selected post from the same inline save action and attach it to the local item without losing structured data on image failure. | REQ-14, REQ-15, REQ-16 | INV-01, INV-03 | — |

## Done when

- In Chrome on a current LinkedIn page, the owner saves a post from its inline save action in the feed and finds its full text, author, source URL, and available outbound URLs in PostVault (OKR-1; INV-01, INV-03).
- An inline Save to PostVault button appears on each LinkedIn feed post visible in the current page, including posts added after load, and clicking one saves that post rather than another post (REQ-01; INV-01, INV-03).
- The extension automatically assigns matching Learning, Action/Task, or Job Opportunity categories without an external AI provider (OKR-1; INV-02).
- The owner can place one post in multiple categories, change those assignments, reload the app, and still find the post in each selected category (OKR-1; INV-01).
- The same inline save action attaches a screenshot crop of the selected post's visible bounds when capture succeeds; a screenshot failure never discards the saved text or links (REQ-14–REQ-16; INV-01).
- Existing automated tests pass, and the real-page walkthrough verifies the save-to-dashboard journey.

## Boundaries

- Non-goal: Cloud sync, a PostVault account, or a public/commercial launch.
- Non-goal: Posting, liking, messaging, or reading LinkedIn content outside the owner's current session.
- Non-goal: Capturing a screenshot of the whole webpage or neighboring posts; the screenshot is limited to the selected post's visible bounds.
- Non-goal: A floating save icon or second per-post save control; the inline Save to PostVault button remains the per-post action.
- Non-goal: User-created or renamed categories in v1; the initial categories are Learning, Action/Task, and Job Opportunity.
- Non-goal: Automatically creating an app task or reminder from the Action/Task category; it is a category label only in v1.
- Touch point: Existing local library, search, tags, and item details — consumed by this epic; owner: this epic.
- Touch point: Existing optional AI enrichment — remains opt-in and is not required for category assignment; owner: this epic.

## References

- brief — PROJECT_AIM_AND_ARCHITECTURE.md, sections 1–8
- architecture — src/content.ts (LinkedIn post detection, per-post action, and visible bounds)
- architecture — src/lib/capture.ts (visible-tab screenshot crop helper)
- architecture — src/lib/types.ts and src/lib/db.ts (saved item model and local persistence)
- architecture — src/dashboard/App.tsx and src/dashboard/components/LibraryView.tsx (current library views)
- architecture — src/dashboard/useScreenshot.ts and src/dashboard/components/DetailDrawer.tsx (stored screenshot display)

## Notes

- Decision: 2026-12-24 — The owner is the end user; this is a personal-use Chrome extension, not a public launch.
- Decision: 2026-12-24 — The owner wants automatic categorization plus manual category assignment and editing; one post may belong to multiple categories. Initial categories are Learning, Action/Task, and Job Opportunity.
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
