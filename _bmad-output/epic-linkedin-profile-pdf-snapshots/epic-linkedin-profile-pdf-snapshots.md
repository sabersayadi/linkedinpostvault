---
tracker_id: "tFElMxUD"
type: epic
status: in-progress
title: "Save LinkedIn profiles as full-page PDF snapshots"
parent: ""
covers: []
okrs: ["OKR-1"]
invariants: ["INV-01", "INV-02", "INV-03", "INV-04"]
sources: ["PROJECT_AIM_AND_ARCHITECTURE.md", "CHANGELOG.md"]
companions: []
after: []
refined: true
risk: high
remote: "https://trello.com/c/tFElMxUD/26-save-linkedin-profiles-as-full-page-pdf-snapshots"
tracker_status: in-progress
---

# Save LinkedIn profiles as full-page PDF snapshots

## Description

PostVault saves LinkedIn posts; this epic adds personal LinkedIn profile snapshots. The owner saves a personal `/in/` profile as one complete multi-page A4 PDF containing the profile main page plus the complete Experience, Education, and Licenses & Certifications sections, without LinkedIn's top bar and right rail. When those three sections change, PostVault keeps a new timestamped snapshot without overwriting earlier ones (unchanged re-saves keep the existing PDF and update `lastCheckedAt`, Option A), so the owner can track and review profile changes over time in the dashboard.

## Outcome

The owner captures complete PDF snapshots of personal LinkedIn profiles from the profile page and reviews each profile's timestamped snapshot history and changes in the dashboard.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Owner captures and reviews profile snapshot history on a real personal profile | No profile snapshot capability | Owner approves a sample PDF of a real `/in/` profile containing the main profile plus complete Experience, Education, and Licenses & Certifications on multi-page A4 with top bar and right rail absent; unchanged re-save keeps the existing PDF and updates `lastCheckedAt`, a section edit creates a distinct snapshot, and the change summary identifies edits | Not set for personal use | Not set for personal use | Owner live walkthrough in Chrome plus sample PDF inspection and automated fixture/unit/E2E checks | S1, S2, S3 |

## Invariants

- **INV-01 — Local-first storage:** The extension shall store profile PDFs, snapshot metadata, and derived change data in browser-managed local storage and shall not upload them to an external service.
- **INV-02 — LinkedIn boundaries:** The extension shall read only profile content available in the owner's current LinkedIn session and shall not perform LinkedIn social actions or modify the profile.
- **INV-03 — Non-destructive snapshots:** The extension shall not overwrite or delete an earlier profile snapshot except when the owner explicitly deletes that snapshot (including during post JSON restore or Google Drive sync).
- **INV-04 — Post capture isolation:** The extension shall keep the existing LinkedIn post save path, post library records, and post backup/sync behavior unchanged by profile snapshot capture.

## Requirements

### Sample Gate

- **REQ-01 (OKR-1) — Sample approval gate:** BEFORE production profile snapshot capture is built, a sample A4 profile PDF captured from a real personal profile shall be produced and approved by the owner for layout, completeness, and excluded LinkedIn chrome.

### Capture & Storage

- **REQ-02 — Profile save action:** WHEN the owner views a LinkedIn personal profile page (`linkedin.com/in/<slug>/`, including query parameters or profile sub-routes), the extension shall display a save action for that profile snapshot.
- **REQ-03 — Snapshot per changed save (Option A):** WHEN the owner activates the profile save action and capture succeeds, the extension shall create a new snapshot for that profile when Experience, Education, or Licenses & Certifications has changed since the latest snapshot (or when no snapshot exists), without overwriting any earlier snapshot; when those three sections are unchanged (including headline-only edits), the extension shall keep the existing PDF and update that snapshot's `lastCheckedAt` timestamp instead of storing a duplicate PDF blob.
- **REQ-04 — Snapshot record:** WHEN the extension creates a profile snapshot, the extension shall record the canonical profile URL (`https://www.linkedin.com/in/<lowercased-slug>/` with query parameters, fragments, and sub-routes stripped), displayed profile name, headline when available, capture timestamp, page count, PDF byte size, and structured entries from the captured Experience (including nested roles under one company: company, title, date range, location, description), Education (school, degree, field, dates), and Licenses & Certifications (name, issuer, dates, credential ID) sections.
- **REQ-05 (OKR-1) — Complete PDF sections:** WHEN the extension generates a profile snapshot PDF, the PDF shall include the profile main page and the complete Experience, Education, and Licenses & Certifications sections of that profile in one multi-page A4 document.
- **REQ-06 — Missing sections:** IF the profile DOM confirms that Experience, Education, or Licenses & Certifications is absent on the profile, THEN the snapshot PDF shall omit that section without failing the capture; failed loads, timeouts, auth walls, or rate limits on a present section shall fail capture per REQ-11.
- **REQ-07 — Excluded LinkedIn chrome:** The extension shall exclude LinkedIn's global top navigation bar, right rail (ads, suggestions, and “People also viewed”), messaging overlays, and PostVault controls from the snapshot PDF.
- **REQ-08 — Complete lazy content:** WHEN an included profile section loads entries only after scrolling or expanding, the extension shall load every available entry in that section within a bounded per-section timeout and step limit before generating the PDF, aborting cleanly per REQ-11 if loading stalls.
- **REQ-09 — Local storage:** WHEN the extension generates a profile snapshot PDF, it shall store the PDF blob and snapshot metadata atomically in local browser storage so a quota or write failure leaves no orphaned blob or broken record.
- **REQ-10 — Capture progress:** WHEN the owner activates the profile save action, the extension shall show a capture-in-progress state and ignore overlapping save triggers until capture finishes.
- **REQ-11 — Capture failure:** IF profile PDF capture (triggering LinkedIn's Save to PDF, pre-scrolling/hydrating sections, or intercepting the downloaded PDF), section loading, or storage fails, or the owner navigates away, closes the tab, or the capture times out, THEN the extension shall abort capture, clean up pending download/session listeners, create no snapshot, leave earlier snapshots intact, and show an error to the owner when the tab is still open.
- **REQ-12 — Page state restore:** WHEN profile capture ends (on success, error, or cancellation), the extension shall restore the profile tab's original scroll position and any temporarily hidden page chrome, with no leftover capture overlays or controls (skipping page restore if the tab was closed).
- **REQ-18 — Snapshot available after reload:** WHEN the owner reloads the extension after a successful profile capture, the stored snapshot metadata and PDF blob shall remain intact and readable in local storage.
- **REQ-19 — Success confirmation notice:** WHEN profile capture succeeds, the extension shall show a confirmation notice naming the saved profile.

### Dashboard History & Diff

- **REQ-13 — Snapshot history grouping:** WHEN the owner opens the dedicated Profiles view in the dashboard, the extension shall display profile snapshots grouped by canonical profile URL with each profile's snapshots ordered newest-first and labeled by capture date and time.
- **REQ-14 — Open PDF:** WHEN the owner selects a profile snapshot in the dashboard, the extension shall offer to open its PDF and show an error message if the stored PDF blob cannot be read.
- **REQ-15 (OKR-1) — Change summary:** WHEN a profile has two or more snapshots, the extension shall dynamically compute and show the added, removed, or changed Experience, Education, and Licenses & Certifications entries for each consecutive snapshot pair, showing an explicit “No changes detected” state when consecutive snapshots are identical.
- **REQ-16 — Delete snapshot:** WHEN the owner deletes a profile snapshot, the extension shall remove that snapshot and its PDF without altering other snapshots of the same profile, recompute consecutive change summaries for surviving snapshots, remove the profile group if no snapshots remain, and close or clear the detail drawer if the deleted snapshot was open.
- **REQ-17 — Profile search:** WHEN the owner searches the Profiles view with text matching a saved profile's name or headline across any of its snapshots, the extension shall list the matching profile groups and snapshots.
- **REQ-20 — PDF download:** WHEN the owner chooses to download a profile snapshot, the extension shall save the PDF with a filesystem-safe filename containing the sanitized profile name (falling back to the profile slug if empty) and the capture date and time (`YYYY-MM-DD-HHmmss`) so same-day snapshots never collide, or show an error message if the PDF blob cannot be read.
- **REQ-21 — Saved posts from this profile:** WHEN the owner views a saved profile in the dashboard Profiles view, the extension shall display the count of locally saved posts matching that profile (by canonical author profile URL when recorded, falling back to normalized exact author name) and, when one or more matching posts exist, provide a link that opens the dashboard Saved posts view filtered to those posts (showing `0 saved posts` with no dead link when none match).
- **REQ-22 — Side-panel recent profile saves:** WHEN the owner saves a LinkedIn profile snapshot, the extension shall include that saved profile snapshot in the side panel's right-hand Recent saves list alongside recent saved posts (newest-first, clearly distinguished as a profile PDF snapshot), and clicking a profile row shall open that snapshot in the dashboard's Profiles view.
- **REQ-23 — Saved profile back-link from matching posts:** WHEN a locally saved post matches a saved profile snapshot by canonical author profile URL when recorded, falling back to normalized exact author name using the same rules as REQ-21, the dashboard post card and Detail Drawer shall show a **View saved profile** link that opens the dashboard Profiles view with that profile's latest snapshot highlighted (closing the drawer when used from the drawer); posts without a matching saved profile show no saved-profile link.
- **REQ-24 — Profile save action placement:** WHEN the owner views another person's LinkedIn personal profile, the extension shall display the profile save action inline immediately to the right of the **More** button, reattaching if LinkedIn re-renders the page; own profiles (with **Resources**) and profiles without a **More** button keep the floating bottom-right save button.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1 — Prove and approve the sample profile PDF** | Capture a real personal profile as one four-part A4 PDF and obtain owner approval before production work. | REQ-01 | INV-01, INV-02 | OKR-1 |
| **S2 — Save a LinkedIn profile as a timestamped PDF snapshot** | Add the profile save action, produce and store a complete PDF snapshot plus structured section data when sections change (updating `lastCheckedAt` when unchanged), with progress, failure handling, and page restoration. | REQ-02–REQ-12, REQ-18, REQ-19, REQ-24 | INV-01, INV-02, INV-03, INV-04 | OKR-1 |
| **S3 — Browse profile snapshots and see what changed** | Group snapshots by profile, let the owner open, download, delete, and search them, jump between a profile and its matching saved posts in both directions, compare consecutive snapshots for added, removed, or changed history entries, and include saved profile snapshots in the side panel's Recent saves list. | REQ-13–REQ-17, REQ-20–REQ-23 | INV-01, INV-02, INV-03, INV-04 | OKR-1 |

## Done when

- The owner approves a sample A4 profile PDF captured from a real personal profile that contains the main profile plus complete Experience, Education, and Licenses & Certifications sections with LinkedIn's top bar and right rail absent (REQ-01, REQ-05–REQ-08; OKR-1).
- In Chrome on a real `/in/` profile, activating the save action creates a locally stored snapshot that remains intact after reload; re-saving unchanged sections keeps the existing PDF and updates `lastCheckedAt`, while a changed profile creates a distinct additional snapshot without replacing the first (REQ-02–REQ-04, REQ-09, REQ-18; INV-01, INV-03).
- Capture shows progress and a success notice naming the profile; a failed or canceled capture leaves no snapshot and restores the profile tab state (REQ-10–REQ-12, REQ-19; INV-04).
- The dashboard Profiles view groups snapshots newest-first per profile, opens and downloads PDFs with safe non-colliding filenames, searches by profile name or headline across snapshots, links each profile to its matching saved posts in the Saved posts view and links matching post cards/drawer back to the profile, deletes one snapshot cleanly without affecting siblings, and shows added, removed, changed, or no-change summaries between consecutive snapshots; the side-panel Recent saves list includes saved profile snapshots and opens a snapshot in Profiles (REQ-13–REQ-17, REQ-20–REQ-23; OKR-1).
- Existing post capture, post library, side-panel post list, and post backup/Drive sync remain unchanged, and typecheck, unit, E2E, and owner live checks are reported as automated pass, live pass, or unverified (INV-03, INV-04).

## Boundaries

- Non-goal: Company pages (`/company/...`) and any non-`/in/` LinkedIn page.
- Non-goal: Editing profile data, sending messages, or performing any LinkedIn social action.
- Non-goal: Including LinkedIn top navigation, right rail, ads, suggestions, messaging overlays, or PostVault controls in the PDF.
- Non-goal: Including profile snapshots or PDFs in JSON backup/restore or Google Drive sync during this epic; post backup/restore and Drive sync must ignore and preserve local profile snapshot stores.
- Non-goal: Automatic cleanup or retention limits for old snapshots; the owner deletes a snapshot explicitly.
- Working rule: Before coding, list the existing files and functions to change and keep the post save path unchanged (stop and tell the owner if changing it becomes necessary). After coding, run existing tests and tell the owner what to check on the live page.
- Touch point: Existing post capture and save path (`src/content.ts`, `src/linkedin/*`, `src/background.ts` post messages) — unchanged by this epic; owner: `epic-personal-linkedin-library`.
- Touch point: Existing dashboard library, search, and detail drawer — profile snapshots live in a dedicated Profiles view reusing shared dashboard patterns; owner: this epic.

## References

- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 1–2, 4 Design principles and Working rules for feature changes, 6 Data and privacy expectations, 7 First-release scope boundaries
- change tracking — CHANGELOG.md, 0.1.21
- architecture — src/content.ts, src/background.ts, src/manifest.json, src/profile-location.ts
- architecture — src/lib/types.ts, src/lib/db.ts, src/lib/items.ts, src/lib/search.ts
- architecture — src/dashboard/App.tsx, src/dashboard/components/LibraryView.tsx, src/dashboard/components/DetailDrawer.tsx
- test — tests/e2e.mjs, tests/unit/items.test.ts, tests/unit/search.test.ts

## Notes

- Decision: 2026-12-28 — Owner requested a separate epic for saving a personal LinkedIn profile as a full-page PDF snapshot because PostVault has saved posts only so far.
- Decision: 2026-12-28 — Owner confirmed every profile save creates a new timestamped snapshot so changes to the profile can be tracked over time.
- Decision: 2026-12-28 — Scope for this stage is personal LinkedIn `/in/` profiles only; company pages are excluded.
- Decision: 2026-12-28 — Owner wants complete job history, education history, and certificates included in one PDF, with the main profile and the applicable section detail views stitched together.
- Decision: 2026-12-28 — Owner approved a multi-page A4 PDF and required a sample PDF to be shown and approved before the rest of the epic is built.
- Decision: 2026-12-28 — Each snapshot stores structured Experience, Education, and Licenses & Certifications entries and the profile headline when available alongside the PDF so later snapshots can show profile changes and profile search can match headlines.
- Decision: 2026-12-28 — Personal-use stakes: UX design artifacts and specialist UX/architecture companions are declined for this epic; reuse existing inline save action, capture notice, dashboard card/drawer, and local storage patterns.
- Decision: 2026-12-28 — Sequencing: the sample-capture spike is first to prove the riskiest PDF path; the capture/storage story follows, then the snapshot history and change-tracking story.
- Decision: 2026-12-29 — Owner updated scope to include saved profile snapshots in the side panel's Recent saves list (REQ-22) and remove the "Try it with demo data" button from the dashboard empty state.
- Decision: 2026-12-29 — Option A deduplication: if a re-capture detects no changes in Experience, Education, or Licenses & Certifications compared to the profile's latest snapshot, keep the existing PDF and update `lastCheckedAt` instead of storing a duplicate PDF blob. Headline-only changes do not create a new snapshot; the diff and dedup compare the three structured sections only.
- Decision: 2026-12-29 — Profile stories 2 and 3 and both author profile stories are built in `0.1.18` (automated pass: typecheck, 175 unit tests, profile E2E 16/16, main post E2E, build) and moved to Review pending the owner's live Chrome check. The earlier "side panel posts-only" decision is superseded by REQ-22.
- Decision: 2026-12-29 — Owner review of the profile-to-post link requested the reverse link from a saved post back to its saved profile. Added REQ-23 (card and Detail Drawer **View saved profile** link opening Profiles with the latest snapshot highlighted) and built it in `0.1.19` along with unit and profile E2E coverage; profile Story 3 remains in Review pending owner live Chrome verification.
- Decision: 2026-12-29 — Owner live check reported that a saved profile PDF snapshot is missing some profile elements for an unknown reason while the append/merge function appears to work properly. Logged as a Trello bug (`W85XBEDW`) in the bugs list. Later on 2026-12-29 the owner reviewed the saved PDF output, judged it good enough, and closed the bug card to Done without further changes.
- Decision: 2026-12-29 — Owner requested showing the profile save action inline on other people's profiles both to the right of the person's name and to the right of the **More** button so both can be compared before removing one. Added REQ-24 and built both placements in `0.1.20`, keeping the floating button on own profiles (Resources) and as fallback when anchors are absent.
- Decision: 2026-12-29 — Owner reviewed the two placements and chose to keep only the **Save Profile Snapshot** button immediately to the right of **More** on other people's profiles; the name-row button was removed in `0.1.21`. Profile Story 2 remains in Review pending owner live Chrome verification of the final placement.
- Decision: 2026-12-28 — Review hardening applied: canonical URL rules, absent-vs-failed section distinction, atomic storage, structured entry schema, dynamic diff recomputation on delete, no-changes state, filename sanitization with timestamp, `INV-04` on Story 3, and `samples/` gitignore guard. The review-time `chrome.debugger` lifecycle and re-entrancy notes were superseded by Spike 1's owner-approved no-debugger capture approach; single-flight session guards and cleanup still apply.
- Decision: 2026-12-28 — Owner and PM approved adding `REQ-21` (Saved posts from this profile) to Story 3: each profile in the dashboard Profiles view shows the count of locally saved posts matching that profile (canonical author profile URL when recorded, falling back to normalized exact author name) and links to the Posts view filtered to those posts.
- Assumption: “Certificate” maps to LinkedIn's Licenses & Certifications section.
- Assumption: The sample spike settles final section header, preview-suppression, and cover layout; default is no separate cover page, with section headings before the appended Experience, Education, and Licenses & Certifications parts.
- Assumption: Existing JSON backup/restore and Google Drive sync remain post-only in this epic; profile snapshots are stored locally only until a follow-up.
- Closed bug (owner accepted 2026-12-29): owner live check found a profile PDF snapshot missing some profile elements; exact omissions and root cause were not investigated. The owner reviewed the output and accepted the saved PDF as good enough, so Trello bug `W85XBEDW` was moved to Done without code changes.
