---
tracker_id: "ie39GXpI"
id: 2
type: story
title: "Categorize and find saved posts"
parent: "epic-personal-linkedin-library"
covers: ["REQ-09", "REQ-10", "REQ-11", "REQ-12", "REQ-13"]
okrs: ["OKR-1"]
invariants: ["INV-01", "INV-02"]
context: ["src/lib/types.ts", "src/lib/tags.ts", "src/lib/items.ts", "src/lib/db.ts", "src/dashboard/App.tsx", "src/dashboard/components/Sidebar.tsx", "src/dashboard/components/LibraryView.tsx", "src/dashboard/components/DetailDrawer.tsx"]
after: ["beKCnFC6"]
refined: true
hitl: false
risk: medium
remote: "https://trello.com/c/ie39GXpI/4-categorize-and-find-saved-posts"
tracker_status: review
---

# Categorize and find saved posts

## Description

The owner sees saved local items automatically grouped into Learning, Action/Task, Job Opportunity, and Event, and can edit or assign a post to multiple categories. The category story consumes saved records created by the capture story. Event was added in `0.1.4`.

## Requirements

- **REQ-09 — Automatic categories:** WHEN the extension categorizes a saved post, it shall assign matching categories from Learning, Action/Task, Job Opportunity, and Event using local post content without requiring an external AI provider.
- **REQ-10 — Owner-managed categories:** WHEN the owner edits a saved post's categories, the extension shall let the owner add or remove any available category and assign multiple categories to one post.
- **REQ-11 — Preserve owner assignments:** WHEN automatic categorization runs after the owner has edited a post's categories, the extension shall preserve the owner's category assignments.
- **REQ-12 — Dashboard category views:** WHEN the owner selects a category in the dashboard, the extension shall show every saved post assigned to that category and let the owner open the post record.
- **REQ-13 (OKR-1) — End-to-end verification:** WHEN the owner completes the save-to-category journey on a real LinkedIn post, the acceptance record shall show whether post capture, outbound-link capture, automatic categorization, owner category edits, and dashboard retrieval passed.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-02` (Explicit AI use).
- Must not change: Existing tags, tasks, and reminders remain available.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-09 | Representative local post content for each category (Learning, Action/Task, Job Opportunity, Event) | Matching categories are assigned without an external AI call | Automated classifier tests with AI disabled |
| REQ-10, REQ-11 | One saved post with an automatic category; owner adds another category and removes an incorrect assignment | Multiple owner-selected assignments persist after reload and a later classification pass | Integration/UI test |
| REQ-12 | A post assigned to more than one category | The post appears in each selected dashboard category and opens as one saved item | Dashboard test |
| REQ-13 (OKR-1) | Owner completes the save-to-category journey on a real LinkedIn post | Acceptance record shows pass/fail for capture, links, automatic categories, manual edits, and dashboard retrieval | Owner-run Chrome walkthrough; report as NOT VERIFIED if no live LinkedIn session is available |

Verify: With AI disabled, open representative saved posts in the dashboard, confirm automatic categories, move one post into two categories, reload, and confirm that the post remains visible in both category views while tasks and reminders behave as before.

## References

- parent — _bmad-output/epic-personal-linkedin-library/epic-personal-linkedin-library.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4, and 7
- architecture — src/lib/types.ts
- architecture — src/lib/tags.ts
- architecture — src/dashboard/components/LibraryView.tsx
- Built: 2026-12-27 — Version `0.1.4` adds the Event category (events, webinars, conferences, meetups, summits, workshops, RSVP, live sessions) and exposes it in the drawer and dashboard sidebar; existing category behavior is unchanged.
