---
tracker_id: "beKCnFC6"
id: 1
type: story
title: "Save a LinkedIn post from its on-post action"
parent: "epic-personal-linkedin-library"
covers: ["REQ-01", "REQ-02", "REQ-03", "REQ-04", "REQ-05", "REQ-06", "REQ-07", "REQ-08"]
okrs: ["OKR-1"]
invariants: ["INV-01", "INV-03"]
context: ["src/content.ts", "src/manifest.json", "src/lib/types.ts", "src/lib/items.ts", "src/lib/db.ts", "src/background.ts", "src/dashboard/App.tsx"]
after: []
refined: true
hitl: true
risk: medium
remote: "https://trello.com/c/beKCnFC6/3-save-a-linkedin-post-from-its-on-post-action"
tracker_status: review
---

# Save a LinkedIn post from its on-post action

## Description

The owner saves a LinkedIn post from an action attached to that post, with its available text, author, source URL, and outbound links in the local library; its saved records and built inline save control are reused by later capture stories. The saved record provides the capture data that the category story organizes.

## Requirements

- **REQ-01 — Per-post save action:** WHEN the owner views a LinkedIn post available in the current page, the extension shall display a save action associated with that post.
- **REQ-02 — Full post text:** WHEN the owner activates the save action, the extension shall capture the full post text available on the page, including expanded text when LinkedIn makes it available.
- **REQ-03 — Source URL:** WHEN the owner activates the save action, the extension shall capture the LinkedIn URL for that post.
- **REQ-04 — Author:** WHEN the owner activates the save action, the extension shall capture the post author's available name.
- **REQ-05 — Outbound links:** WHEN the owner activates the save action, the extension shall capture the direct HTTP(S) links contained in the post.
- **REQ-06 — Local library record:** WHEN post data is captured, the extension shall save the available post data and outbound links in local browser storage and make the item available in the dashboard.
- **REQ-07 — Partial capture feedback:** IF a requested field cannot be captured, THEN the extension shall preserve captured values and identify each missing field in the save feedback.
- **REQ-08 — Empty capture handling:** IF the extension captures no post text, source URL, author, or outbound link, THEN the extension shall not create an empty library item.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-03` (LinkedIn boundaries).
- Must not change: Existing side-panel save flow remains available.
- Must not change: The extension does not publish, like, message, or read posts unavailable in the owner's current LinkedIn session.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-01 | A LinkedIn post visible in the current page | A save action is associated with that post, including posts added to the feed after initial load | Content-script test with dynamic-feed fixture |
| REQ-02–REQ-05 | Post with expanded text, author, source permalink, and multiple direct links | One capture contains the complete available text, author, source URL, and each outbound URL | Extraction tests using a representative DOM fixture |
| REQ-06 | Captured post data | One local record appears in the dashboard and remains after reload | Unit/integration test plus dashboard check |
| REQ-07 | One or more fields cannot be extracted | Available values are retained and missing field names appear beside the post action | Partial-capture test |
| REQ-08 | No post text, source URL, author, or outbound link can be captured | No empty record is created and capture failure is shown | Empty-capture test |
| OKR-1 | Owner uses the built extension on a current LinkedIn post with an outbound link | Post details and link are available in the local dashboard | Owner-run Chrome walkthrough; report as NOT VERIFIED if no live LinkedIn session is available |

Verify: Load the extension in Chrome, open a LinkedIn post with an outbound link, activate the post's save action, and confirm the saved record contains the full available text, author, source URL, and outbound URLs after reloading the dashboard.

## References

- parent — _bmad-output/epic-personal-linkedin-library/epic-personal-linkedin-library.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2 and 4–7
- architecture — src/content.ts
- architecture — src/lib/types.ts
- architecture — src/lib/db.ts

## Notes

- The owner performs the real-LinkedIn walkthrough with their own Chrome session.
