---
tracker_id: "mjVPMveO"
id: 5
type: story
title: "See recent saves and capture confirmation"
parent: "epic-personal-linkedin-library"
covers: ["REQ-17", "REQ-18"]
okrs: []
invariants: ["INV-01"]
context: ["src/sidepanel/App.tsx", "src/sidepanel/sidepanel.css", "src/lib/db.ts", "src/content.ts", "src/background.ts", "tests/e2e.mjs"]
after: ["9H0dMNvt"]
refined: true
hitl: true
risk: low
remote: "https://trello.com/c/mjVPMveO/6-see-recent-saves-and-capture-confirmation"
tracker_status: review
---

# See recent saves and capture confirmation

## Description

The owner sees up to 10 recently saved posts in a compact list inside the side panel and gets a transient top-right confirmation notice on LinkedIn after a successful inline save, naming the post's author. The list reads the existing local IndexedDB library, stays in sync after new saves, and opens a listed post in the dashboard drawer. This follow-up does not bring back the removed scanner or editor.

## Requirements

- **REQ-17 — Recent saves list:** WHEN saved posts or saved profile snapshots exist and the owner opens the side panel, the extension shall show a compact newest-first list of up to 10 recent items: saved posts with author, short excerpt, save time, and a low-resolution screenshot thumbnail when available (screenshot indicator fallback otherwise) that open in the dashboard drawer, plus saved profile snapshots clearly marked as Profile PDF that open in the dashboard Profiles view.
- **REQ-18 — Capture confirmation notice:** WHEN an inline save succeeds, the extension shall show a transient floating notice at the top-right of the LinkedIn page identifying the saved post's author (for example, `Post by "Maya Chen" was captured`), falling back to `Post captured` when no author is available.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage).
- Must not change: The side panel does not reintroduce the removed "Visible on this page" scanner, quick editor, rescan control, or page-link save fallback.
- Must not change: Saving remains manual via the inline **Save to PostVault** button; no automatic saving.
- Must not change: The confirmation notice appears only after a successful save response and never inside the cropped post screenshot.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-17 — Recent list cap/order | More than 10 saved items in IndexedDB | Side panel shows the 10 newest posts, newest first, with compact author/excerpt/time and a low-res screenshot thumbnail (or screenshot indicator when none exists) | E2E seeded library + side-panel assertion |
| REQ-17 — Screenshot thumbnail | Saved posts with and without a screenshot | Each row shows a small low-res thumbnail of the post's screenshot when present; rows without a screenshot show an indicator/placeholder instead of a broken image | E2E seeded library with screenshot blobs + DOM/load check |
| REQ-17 — Live refresh/open | Inline save succeeds while side panel is open; owner clicks a row | New item appears without restart; clicking opens `dashboard.html?item=<id>` with the drawer open | E2E live save + click check |
| REQ-17 — Empty state | No saved items | Side panel shows a compact empty message, not the old scanner | E2E side-panel check |
| REQ-18 — Success notice | Inline save succeeds for an author-named post | Top-right notice reads `Post by "<author>" was captured` and auto-dismisses after a few seconds | E2E DOM/timing check |
| REQ-18 — Missing author/failure | Author unavailable or save fails | Neutral notice or error feedback appears as appropriate; no false captured notice on failure | E2E partial/failure check |

Verify: In Chrome on LinkedIn, save a post from the inline button and confirm the top-right notice names its author; open the side panel and confirm the saved post appears among the latest 10, then click it to open the dashboard drawer.

## References

- parent — _bmad-output/epic-personal-linkedin-library/epic-personal-linkedin-library.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 5, 7, and 9
- change tracking — CHANGELOG.md, 0.1.2
- result — story-show-recent-saves-and-confirmation-result.md
- architecture — src/sidepanel/App.tsx
- architecture — src/content.ts
- test — tests/e2e.mjs

## Notes

- Decision: 2026-12-25 — The owner requested a compact recent-saves list (up to 10 posts) in the side panel and a top-right floating notice after clicking Save to PostVault.
- Decision: 2026-12-25 — Unreleased work carries no version number; when built and verified this story moves into the next `0.1.x` patch entry.
- Decision: 2026-12-25 — The owner explicitly asked for a screenshot of the post in both the Recent saves list and the dashboard, accepting low resolution; REQ-17 includes a small low-res thumbnail of the saved post's screenshot on each recent-save row, with the screenshot indicator/placeholder kept for posts without a screenshot. The dashboard card preview and drawer screenshot are already built (Stories 2–3).
- Decision: 2026-12-25 — Owner said "good. let's proceed", accepting the recommended defaults: a recent-save row opens the saved post in the dashboard drawer (`dashboard.html?item=<id>`); duplicate saves show `Post by "<author>" was already saved`; the list shows on every side-panel tab whenever saved posts exist; the notice appears only after a successful save and auto-dismisses after about 3 seconds.
- Built: 2026-12-25 — Side panel shows up to 10 newest-first recent saves with low-res screenshot thumbnail (or placeholder icon), author, excerpt, relative save time, live refresh on `ITEM_CHANGED`, and click-through to the dashboard drawer. Content script shows a top-right shadow-DOM notice (`Post by "<author>" was captured`, neutral `Post captured` fallback, `already saved` duplicate wording, error notice on failure) that auto-dismisses after 3 seconds. Version `0.1.2`.
- The owner performs the real-LinkedIn walkthrough with their own Chrome session.

- Changed in 0.1.3: the confirmation notice timing was shortened to 2 seconds visible plus a 0.25-second fade per owner confirmation (see Story 6).
- Built: 2026-12-29 — Version `0.1.18` extends the Recent saves list to include saved profile snapshots alongside posts (REQ-22): newest-first combined cap 10, `Profile PDF` badge, click opens `dashboard.html?view=profiles&snapshot=<id>`, and live-refreshes on `PROFILE_SNAPSHOTS_UPDATED`.
