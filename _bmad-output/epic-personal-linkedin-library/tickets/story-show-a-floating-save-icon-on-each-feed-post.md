---
tracker_id: ""
id: 4
type: story
title: "Show a floating save icon on each feed post"
parent: epic-personal-linkedin-library
covers: [REQ-01]
okrs: [OKR-1]
invariants: [INV-01, INV-03]
context: [src/content.ts, tests/e2e.mjs]
after: [1]
assignee: ""
refined: true
hitl: true
risk: medium
---

# Show a floating save icon on each feed post

## Description

The owner sees a floating PostVault save icon on every LinkedIn feed post, including newly loaded posts. Clicking that post's icon saves that post only and keeps the existing save, already-saved, partial-capture, and failure feedback. This follow-up reuses Story 1's save behavior and provides the floating icon that Story 3 uses for screenshot capture.

## Requirements

- **REQ-01 — Floating per-post save icon:** WHEN the owner views a LinkedIn feed post in the current page, the extension shall display a floating save icon on that post in place of the previous inline save button.
- **REQ-01 — Dynamic feed posts:** WHEN a LinkedIn feed post becomes visible after the page has loaded, the extension shall display its floating save icon on that post.
- **REQ-01 — Click captures that post:** WHEN the owner clicks the floating save icon on a LinkedIn feed post, the extension shall save that post's available content and links.
- **REQ-01 — No neighboring capture:** WHEN the owner clicks the floating save icon on a LinkedIn feed post, the extension shall not save another post in the feed.
- **REQ-01 — Save feedback:** WHEN capture from the floating save icon finishes or fails, the extension shall show the existing saved, already-saved, partial-capture, or failure feedback for that post.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-03` (LinkedIn boundaries).
- Must not change: Existing capture of text, author, source URL, and outbound links, local persistence, and dashboard record behavior.
- Must not change: Clicking the icon performs no LinkedIn publish, like, comment, repost, or message action.
- Must not change: The existing side-panel save flow remains available.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-01 — Floating icon | Feed shows multiple eligible posts | Each post displays one floating save icon, and the previous inline button is not shown | Mock-feed E2E check |
| REQ-01 — Dynamic post | A new feed post is added after initial load | The new post shows its floating save icon without reloading | Mock-feed E2E check |
| REQ-01 — Click captures that post | Two distinct posts are visible; owner clicks the second post's icon | The saved record contains the second post's text, author, source URL, and links, not the first post's | Mock-feed E2E with distinguishable post data |
| REQ-01 — Save feedback | Owner clicks the icon for a normal, partial, already-saved, and empty-capture post | The icon or adjacent status shows saving, saved/already-saved, missing-field, or failure feedback for that post; empty capture creates no item | E2E capture-feedback cases |
| INV-01 | Icon click completes capture | The saved item and links persist in local IndexedDB after dashboard reload | E2E IndexedDB/dashboard check |
| INV-03 | Owner clicks the floating icon | No LinkedIn social action occurs and the page remains usable | E2E DOM/event check |
| OKR-1 — Owner walkthrough | Owner saves a real LinkedIn feed post from its floating icon | The saved post appears in the dashboard with its text and links as the first step of the save-to-category-and-find journey; record pass or NOT VERIFIED | Owner-run Chrome walkthrough; report as NOT VERIFIED if no live LinkedIn session is available |

Verify: In Chrome on a current LinkedIn feed with at least two visible posts, confirm each post shows one floating PostVault save icon and not the old inline button; click the icon on the second post and confirm the dashboard saved that post with its text and links, including a post added after load and the existing blank/partial feedback. If save fails, confirm the failure is shown without saving another post.

## References

- parent — _bmad-output/epic-personal-linkedin-library/epic-personal-linkedin-library.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4, 5, and 8
- architecture — src/content.ts
- test — tests/e2e.mjs

## Notes

- Decision: 2026-12-24 — The per-post save action is a floating save icon displayed on each LinkedIn feed post; this replaces the inline Save to PostVault button built by Story 1.
- Decision: 2026-12-24 — Reuse the existing save behavior, local persistence, and feedback; do not add a second per-post save control.
- Decision: 2026-12-24 — No separate UX design artifact is needed; the owner specified the floating icon on each feed post.
- The owner performs the real-LinkedIn walkthrough with their own Chrome session.
- This follow-up replaces the inline Save to PostVault button built by Story 1.
- Dropped: 2026-12-24 — The owner decided to keep the built inline Save to PostVault button per feed post; this floating-icon follow-up is obsolete.
