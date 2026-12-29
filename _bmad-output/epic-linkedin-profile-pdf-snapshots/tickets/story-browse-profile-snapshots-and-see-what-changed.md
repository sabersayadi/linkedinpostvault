---
id: 3
type: story
title: "Browse profile snapshots and see what changed"
parent: epic-linkedin-profile-pdf-snapshots
covers: [REQ-13, REQ-14, REQ-15, REQ-16, REQ-17, REQ-20, REQ-21, REQ-22, REQ-23]
okrs: [OKR-1]
invariants: [INV-01, INV-02, INV-03, INV-04]
context: [src/dashboard/App.tsx, src/dashboard/components/LibraryView.tsx, src/dashboard/components/DetailDrawer.tsx, src/dashboard/components/Sidebar.tsx, src/lib/types.ts, src/lib/db.ts, src/lib/search.ts, tests/e2e.mjs, tests/unit/items.test.ts, tests/unit/search.test.ts]
after: ["k0fzjBzx"]
refined: true
hitl: true
risk: medium
tracker_id: "GvEfzzfI"
remote: "https://trello.com/c/GvEfzzfI/29-browse-profile-snapshots-and-see-what-changed"
tracker_status: review
---

# Browse profile snapshots and see what changed

## Description

Using the stored snapshots and structured section entries from the capture story, make saved profile snapshots useful in a dedicated Profiles view in the dashboard: snapshots are grouped by profile newest-first, each PDF can be opened or downloaded, profiles are findable by name or headline across snapshots, a single snapshot can be deleted cleanly without touching the others, and consecutive snapshots show what changed in Experience, Education, and Licenses & Certifications. The owner verifies the history and change summary using two snapshots of the same real profile.

## Prerequisites

Waits on Ticket 2 (**Save a LinkedIn profile as a timestamped PDF snapshot**, `k0fzjBzx`) for locally stored profile snapshots, PDF blobs, headlines, and structured section entries.

## Requirements

- **REQ-13 — Snapshot history grouping:** WHEN the owner opens the dedicated Profiles view in the dashboard, the extension shall display profile snapshots grouped by canonical profile URL with each profile's snapshots ordered newest-first and labeled by capture date and time.
- **REQ-14 — Open PDF:** WHEN the owner selects a profile snapshot in the dashboard, the extension shall offer to open its PDF and show an error message if the stored PDF blob cannot be read.
- **REQ-15 (OKR-1) — Change summary:** WHEN a profile has two or more snapshots, the extension shall dynamically compute and show the added, removed, or changed Experience, Education, and Licenses & Certifications entries for each consecutive snapshot pair, showing an explicit “No changes detected” state when consecutive snapshots are identical.
- **REQ-16 — Delete snapshot:** WHEN the owner deletes a profile snapshot, the extension shall remove that snapshot and its PDF without altering other snapshots of the same profile, recompute consecutive change summaries for surviving snapshots, remove the profile group if no snapshots remain, and close or clear the detail drawer if the deleted snapshot was open.
- **REQ-17 — Profile search:** WHEN the owner searches the Profiles view with text matching a saved profile's name or headline across any of its snapshots, the extension shall list the matching profile groups and snapshots.
- **REQ-20 — PDF download:** WHEN the owner chooses to download a profile snapshot, the extension shall save the PDF with a filesystem-safe filename containing the sanitized profile name (falling back to the profile slug if empty) and the capture date and time (`YYYY-MM-DD-HHmmss`) so same-day snapshots never collide, or show an error message if the PDF blob cannot be read.
- **REQ-21 — Saved posts from this profile:** WHEN the owner views a saved profile in the dashboard Profiles view, the extension shall display the count of locally saved posts matching that profile (by canonical author profile URL when recorded, falling back to normalized exact author name) and, when one or more matching posts exist, provide a link that opens the dashboard Saved posts view filtered to those posts (showing `0 saved posts` with no dead link when none match).
- **REQ-22 — Side-panel recent profile saves:** WHEN the owner saves a LinkedIn profile snapshot, the extension shall include that saved profile snapshot in the side panel's right-hand Recent saves list alongside recent saved posts (newest-first, clearly distinguished as a profile PDF snapshot), and clicking a profile row shall open that snapshot in the dashboard's Profiles view.
- **REQ-23 — Saved profile back-link from matching posts:** WHEN a locally saved post matches a saved profile snapshot by canonical author profile URL when recorded, falling back to normalized exact author name using the same rules as REQ-21, the dashboard post card and Detail Drawer shall show a **View saved profile** link that opens the dashboard Profiles view with that profile's latest snapshot highlighted (closing the drawer when used from the drawer); posts without a matching saved profile show no saved-profile link.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-02` (LinkedIn boundaries), `INV-03` (Non-destructive snapshots), `INV-04` (Post capture isolation).
- Scope boundary: Profile snapshots live in a dedicated Profiles view; matching post cards and the Detail Drawer add a saved-profile back-link per REQ-23, while post search and post backup/Drive sync remain unchanged, and the side panel lists saved profile snapshots alongside recent posts per REQ-22.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-13 | Dashboard Profiles view with multiple snapshots for one profile and another profile | Snapshots are grouped per canonical profile URL, newest first, with visible capture date and time | E2E dashboard rendering assertion; unit test for grouping/order helper |
| REQ-14 | Select/open a profile snapshot; separate case with missing/corrupted PDF blob | Valid PDF opens in the viewer; unreadable blob shows a clear error message | E2E open control and missing-blob error checks; live check |
| REQ-15 (OKR-1) | Two consecutive snapshots with role/nested-role/education/certificate edits; separate identical pair | Change summary names added, removed, and changed entries in each section; identical consecutive snapshots display “No changes detected” | Unit tests for diff helper (including nested roles and identical pair); E2E seeded snapshots |
| REQ-16 | Delete middle snapshot of 3 (A → B → C); delete last snapshot; delete open snapshot | Deleted snapshot and PDF are removed; surviving snapshots stay intact with recomputed (A, C) diff; empty group disappears; open drawer closes or clears | E2E delete tests + IndexedDB check; unit tests for cleanup and diff recomputation |
| REQ-17 | Search by current or historical profile name or headline | Matching profile groups and snapshots appear; non-matching profiles do not | E2E search check; unit test for profile search across snapshots |
| REQ-20 | Download PDF for profile name with punctuation (`/`, `:`, `|`), empty name, same-day pair, and missing blob | A `.pdf` file downloads with sanitized name (or slug fallback) and `YYYY-MM-DD-HHmmss` timestamp so same-day files do not collide; missing blob shows an error | Unit tests for filename sanitizer; E2E download event and error checks |
| REQ-21 | Profile with matching saved posts (by author profile URL or exact author name) vs. profile with 0 saved posts | Matching profile shows accurate count and a link that switches to the Saved posts view filtered to that author's posts; 0-post profile shows `0 saved posts` with no dead link | Unit tests for profile-to-post matcher; E2E link navigation and filtered Saved posts view assertion |
| REQ-23 | Matching saved post (by author profile URL or exact author name) vs. unmatched saved post, from card and Detail Drawer | Matching post card and drawer show **View saved profile**; clicking opens Profiles with the latest snapshot highlighted (and closes the drawer from the drawer); unmatched post shows no saved-profile link | Unit tests for post-to-profile matcher; profile E2E back-link, highlight, drawer-close, and unmatched-card assertions |
| REQ-22 | Save a profile snapshot, then open the side panel | The saved profile snapshot appears in Recent saves newest-first with a profile PDF distinction; clicking the row opens it in the dashboard Profiles view | E2E side-panel mixed recent list + click-through assertion; helper unit tests |
| INV-01 | Dashboard search, grouping, diff, and delete run | All profile snapshot reads and writes stay local with no external network request | E2E network request guard; code inspection |
| INV-02 | Profile snapshot dashboard flows | No LinkedIn action is triggered from the dashboard view | E2E/network inspection; code review |
| INV-03 | New snapshot saved or one deleted | Sibling snapshots and PDFs remain intact | E2E snapshot list + stored PDF checks |
| INV-04 | Existing post suite after Story 3 changes | Existing post library, search, drawer, side panel, and backup/Drive sync unit and E2E checks still pass unchanged | Existing unit/E2E suite + diff inspection |
| OKR-1 | Owner live walkthrough | Owner finds grouped history, opens and downloads PDFs, sees changed entries after a profile edit, and deletes one snapshot on a real profile | Owner live check in Chrome |

## References

- parent — _bmad-output/epic-linkedin-profile-pdf-snapshots/epic-linkedin-profile-pdf-snapshots.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4 Design principles, 6 Data and privacy expectations, and 7 First-release scope boundaries

## Notes

- Decision: 2026-12-28 — Consecutive snapshots are compared dynamically using the stored structured Experience (including nested company roles), Education, and Licenses & Certifications entries captured with each snapshot, not by visually diffing PDF pages.
- Risk: medium — a wrong grouping, delete, or change summary could hide or misreport profile history, but snapshots and PDFs remain preserved.
- Decision: 2026-12-29 — Added bidirectional navigation (REQ-23) after owner review noted the profile linked to its saved posts but the post did not link back to the saved profile; implemented in `0.1.19`.
- The owner verifies the history, download, and change summary on their own Chrome session with two snapshots of a real profile.
- Assumption: Deterministic entry keys match roles/degrees/certifications across snapshots so an entry edited in place is shown as changed rather than removed plus added.
