---
id: 3
type: story
title: "Browse profile snapshots and see what changed"
parent: epic-linkedin-profile-pdf-snapshots
covers: [REQ-13, REQ-14, REQ-15, REQ-16, REQ-17, REQ-20]
okrs: [OKR-1]
invariants: [INV-01, INV-02, INV-03]
context: [src/dashboard/App.tsx, src/dashboard/components/LibraryView.tsx, src/dashboard/components/DetailDrawer.tsx, src/dashboard/components/Sidebar.tsx, src/lib/types.ts, src/lib/db.ts, src/lib/search.ts, src/sidepanel/App.tsx, tests/e2e.mjs, tests/unit/items.test.ts, tests/unit/search.test.ts]
after: ["k0fzjBzx"]
refined: true
hitl: true
risk: medium
tracker_id: "GvEfzzfI"
remote: "https://trello.com/c/GvEfzzfI/29-browse-profile-snapshots-and-see-what-changed"
tracker_status: backlog
---

# Browse profile snapshots and see what changed

## Description

Using the stored snapshots and structured section entries from the capture story, make saved profile snapshots useful in the dashboard: snapshots are grouped by profile newest-first, each PDF can be opened or downloaded, profiles are findable by name or headline, a single snapshot can be deleted without touching the others, and consecutive snapshots show what changed in Experience, Education, and Licenses & Certifications. The owner verifies the history and change summary using two snapshots of the same real profile.

## Requirements

- **REQ-13 — Snapshot history grouping:** WHEN the owner opens the dashboard library, the extension shall display profile snapshots grouped by canonical profile URL with each profile's snapshots ordered newest-first and labelled by capture date and time.
- **REQ-14 — Open PDF:** WHEN the owner selects a profile snapshot in the dashboard, the extension shall offer opening its PDF.
- **REQ-15 (OKR-1) — Change summary:** WHEN a profile has two or more snapshots, the extension shall show for each consecutive snapshot pair the Experience, Education, and Licenses & Certifications entries added, removed, or changed.
- **REQ-16 — Delete snapshot:** WHEN the owner deletes a profile snapshot, the extension shall remove that snapshot, its PDF, and its derived change data without altering other snapshots of the same profile.
- **REQ-17 — Profile search:** WHEN the owner searches the library with text matching a saved profile's name or headline, the extension shall list the matching profile snapshots.
- **REQ-20 — PDF download:** WHEN the owner chooses download for a profile snapshot, the extension shall save the PDF with the profile name and capture date in its filename.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-02` (LinkedIn boundaries), `INV-03` (Non-destructive snapshots).
- Must not change: Existing post library cards, post search behavior, post drawer fields, post deletion, and post backup/Drive sync behavior.
- Must not change: Earlier profile snapshots when a new snapshot is saved or a sibling snapshot is deleted.
- Must not change: Search runs locally over stored snapshot data without sending profile content to an external service.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-13 | Dashboard with multiple snapshots for one profile and another profile | Snapshots are grouped per profile URL, newest first, with visible capture date/time | E2E dashboard rendering assertion; unit test for grouping/order helper |
| REQ-14 | Select/open a profile snapshot | PDF opens in the viewer | E2E open control check; live check |
| REQ-15 (OKR-1) | Two consecutive snapshots with changed role/education/certificate | Change summary names added, removed, and changed entries in the relevant section | Unit tests for diff helper; E2E seeded before/after snapshots |
| REQ-16 | Delete one of two snapshots for a profile | Deleted snapshot and its PDF are gone; sibling snapshot and PDF remain intact | E2E delete action + IndexedDB/store check; unit test for cleanup helper |
| REQ-17 | Library search by profile name or headline text | Matching profile snapshots appear in results; non-matching profiles do not | E2E search check; unit test for profile search fields |
| REQ-20 | Download a profile snapshot PDF | A `.pdf` downloads whose filename includes the profile name and capture date | E2E download event + filename check; live check |
| INV-01 | Dashboard search, grouping, diff, delete run | All profile snapshot reads/writes stay local with no external network request | E2E network request guard; code inspection |
| INV-02 | Profile snapshot dashboard flows | No LinkedIn action is triggered from the dashboard view | E2E/network inspection; code review |
| INV-03 | New snapshot saved or one deleted | Sibling snapshots and PDFs remain byte-identical/intact | E2E snapshot list + stored PDF checks |
| OKR-1 | Owner live walkthrough | Owner finds grouped history, opens/downloads PDF, sees changed entries after profile edit, and deletes one snapshot on a real profile | Owner live check in Chrome |

Verify: In the dashboard with two snapshots of the same profile taken before and after a role, education, or certificate change, confirm the grouped newest-first history, PDF open/download, name/headline search, a change summary naming the added, removed, or changed entries, and that deleting one snapshot leaves the other intact.

## References

- parent — _bmad-output/epic-linkedin-profile-pdf-snapshots/epic-linkedin-profile-pdf-snapshots.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4 Design principles, 6 Data and privacy expectations, and 7 First-release scope boundaries
- architecture — src/dashboard/App.tsx
- architecture — src/dashboard/components/LibraryView.tsx
- architecture — src/dashboard/components/DetailDrawer.tsx
- architecture — src/dashboard/components/Sidebar.tsx
- architecture — src/lib/types.ts
- architecture — src/lib/db.ts
- architecture — src/lib/search.ts
- architecture — src/sidepanel/App.tsx
- test — tests/e2e.mjs
- test — tests/unit/items.test.ts
- test — tests/unit/search.test.ts

## Notes

- Decision: 2026-12-28 — Prerequisite is the capture/storage story (ticket 2); this story reads the stored snapshots, headline, and structured section entries it produces.
- Decision: 2026-12-28 — Consecutive snapshots are compared using the stored structured Experience, Education, and Licenses & Certifications entries captured with each snapshot, not by visually diffing PDF pages.
- Decision: 2026-12-28 — Existing backup/restore and Google Drive sync remain post-only in this story; profile snapshots are local-only.
- Decision: 2026-12-28 — Personal-use stakes: UX design artifacts and specialist UX/architecture companions are declined; reuse existing dashboard card, drawer, and search patterns.
- Decision: 2026-12-28 — Working rule: before coding list existing files and functions to change, keep the post save path unchanged, stop and tell the owner if changing it becomes necessary, then run existing tests and tell the owner what to check on the live page.
- Risk: medium — a wrong grouping, delete, or change summary could hide or misreport profile history, but snapshots and PDFs remain preserved.
- The owner verifies the history, download, and change summary on their own Chrome session with two snapshots of a real profile.
- Assumption: Change entries match on stable entry content; an entry edited in place is shown as changed rather than removed plus added.
