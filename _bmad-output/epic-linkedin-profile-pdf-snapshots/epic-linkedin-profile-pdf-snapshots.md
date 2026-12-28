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

PostVault currently saves LinkedIn posts; this epic adds personal LinkedIn profile snapshots. The owner saves a personal `/in/` profile as one complete multi-page A4 PDF containing the profile main page plus the complete Experience, Education, and Licenses & Certifications sections, with LinkedIn's top bar and right rail removed, and every save is kept as a new timestamped snapshot so profile changes can be tracked and reviewed over time.

## Outcome

The owner captures complete PDF snapshots of personal LinkedIn profiles from the profile page and reviews each profile's timestamped snapshot history and changes in the dashboard.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Owner captures and reviews profile snapshot history on a real personal profile | No profile snapshot capability | Owner approves a sample PDF of a real `/in/` profile containing the main profile plus complete Experience, Education, and Licenses & Certifications on multi-page A4 with top bar and right rail absent; saving twice creates distinct snapshots and the change summary identifies edits | Not set for personal use | Not set for personal use | Owner live walkthrough in Chrome plus sample PDF inspection and automated fixture/unit/E2E checks | S1, S2, S3 |

## Invariants

- **INV-01 — Local-first storage:** The extension shall store profile PDFs, snapshot metadata, and derived change data in browser-managed local storage and shall not upload them to an external service.
- **INV-02 — LinkedIn boundaries:** The extension shall read only profile content available in the owner's current LinkedIn session and shall not perform LinkedIn social actions or modify the profile.
- **INV-03 — Non-destructive snapshots:** The extension shall not overwrite or delete an earlier profile snapshot except when the owner explicitly deletes that snapshot.
- **INV-04 — Post capture isolation:** The extension shall keep the existing LinkedIn post save path and post library records unchanged by profile snapshot capture.

## Requirements

- **REQ-01 (OKR-1) — Sample approval gate:** BEFORE production profile snapshot capture is built, a sample A4 profile PDF captured from a real personal profile shall be produced and approved by the owner for layout, completeness, and excluded LinkedIn chrome.
- **REQ-02 — Profile save action:** WHEN the owner views a LinkedIn personal profile page (`linkedin.com/in/<slug>/`), the extension shall display a save action for that profile snapshot.
- **REQ-03 — New snapshot per save:** WHEN the owner activates the profile save action and capture succeeds, the extension shall create a new snapshot for that profile without overwriting any earlier snapshot.
- **REQ-04 — Snapshot record:** WHEN the extension creates a profile snapshot, the extension shall record the canonical profile URL, displayed profile name, headline when available, capture timestamp, and structured entries from the captured Experience, Education, and Licenses & Certifications sections.
- **REQ-05 (OKR-1) — Complete PDF sections:** WHEN the extension generates a profile snapshot PDF, the PDF shall include the profile main page and the complete Experience, Education, and Licenses & Certifications sections of that profile in one multi-page A4 document.
- **REQ-06 — Missing sections:** IF the profile has no Experience, Education, or Licenses & Certifications section, THEN the snapshot PDF shall omit that section without failing the capture.
- **REQ-07 — Excluded LinkedIn chrome:** The extension shall exclude LinkedIn's global top navigation bar, right-hand rail (ads, suggestions, and “People also viewed”), messaging overlays, and PostVault controls from the snapshot PDF.
- **REQ-08 — Complete lazy content:** WHEN an included profile section loads entries only after scrolling or expanding, the extension shall load every available entry in that section before generating the PDF.
- **REQ-09 — Local storage:** WHEN the extension generates a profile snapshot PDF, it shall store the PDF and snapshot metadata in local browser storage.
- **REQ-10 — Capture progress:** WHEN the owner activates the profile save action, the extension shall show a capture-in-progress state until capture finishes.
- **REQ-11 — Capture failure:** IF profile PDF capture fails, THEN the extension shall show an error to the owner without creating a snapshot.
- **REQ-12 — Page state restore:** WHEN profile capture ends, the extension shall leave the profile tab in its pre-capture state with no temporary print styles or capture overlays.
- **REQ-13 — Snapshot history grouping:** WHEN the owner opens the dashboard library, the extension shall display profile snapshots grouped by canonical profile URL with each profile's snapshots ordered newest-first and labelled by capture date and time.
- **REQ-14 — Open PDF:** WHEN the owner selects a profile snapshot in the dashboard, the extension shall offer opening its PDF.
- **REQ-15 (OKR-1) — Change summary:** WHEN a profile has two or more snapshots, the extension shall show for each consecutive snapshot pair the Experience, Education, and Licenses & Certifications entries added, removed, or changed.
- **REQ-16 — Delete snapshot:** WHEN the owner deletes a profile snapshot, the extension shall remove that snapshot, its PDF, and its derived change data without altering other snapshots of the same profile.
- **REQ-17 — Profile search:** WHEN the owner searches the library with text matching a saved profile's name or headline, the extension shall list the matching profile snapshots.
- **REQ-18 — Snapshot available after reload:** WHEN the owner reloads the dashboard after a successful profile capture, the snapshot shall remain available in the library.
- **REQ-19 — Success confirmation notice:** WHEN profile capture succeeds, the extension shall show a confirmation notice naming the saved profile.
- **REQ-20 — PDF download:** WHEN the owner chooses download for a profile snapshot, the extension shall save the PDF with the profile name and capture date in its filename.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1 — Prove and approve the sample profile PDF** | Capture a real personal profile as one four-part A4 PDF and obtain owner approval before production work. | REQ-01 | INV-01, INV-02 | OKR-1 |
| **S2 — Save a LinkedIn profile as a timestamped PDF snapshot** | Add the profile save action, produce and store a new complete PDF snapshot plus structured section data on each save, with progress/failure handling and page restoration. | REQ-02–REQ-12, REQ-18, REQ-19 | INV-01, INV-02, INV-03, INV-04 | OKR-1 |
| **S3 — Browse profile snapshots and see what changed** | Group snapshots by profile, open/download/delete/search them, and compare consecutive snapshots for added, removed, or changed history entries. | REQ-13–REQ-17, REQ-20 | INV-01, INV-03 | OKR-1 |

## Done when

- The owner approves a sample A4 profile PDF captured from a real personal profile that contains the main profile plus complete Experience, Education, and Licenses & Certifications sections with LinkedIn's top bar and right rail absent (REQ-01, REQ-05–REQ-08; OKR-1).
- In Chrome on a real `/in/` profile, activating the save action creates a locally stored snapshot that remains available after reload, and activating it again creates a distinct snapshot without replacing the first (REQ-02–REQ-04, REQ-09, REQ-18; INV-01, INV-03).
- Capture shows progress and a success notice naming the profile; a failed capture leaves no snapshot and the profile tab returns to its pre-capture state (REQ-10–REQ-12, REQ-19; INV-04).
- The dashboard groups snapshots newest-first per profile, opens and downloads PDFs, searches by profile name or headline, deletes one snapshot without affecting siblings, and shows added, removed, or changed entries between consecutive snapshots (REQ-13–REQ-17, REQ-20; OKR-1).
- Existing post capture and library flows remain unchanged, and typecheck, unit, E2E, and owner live checks are reported as automated pass, live pass, or unverified (INV-04).

## Boundaries

- Non-goal: Company pages (`/company/...`) and any non-`/in/` LinkedIn page.
- Non-goal: Editing profile data, sending messages, or performing any LinkedIn social action.
- Non-goal: Including LinkedIn top navigation, right rail, ads, suggestions, messaging overlays, or PostVault controls in the PDF.
- Non-goal: Including profile snapshots or PDFs in JSON backup/restore or Google Drive sync during this epic; existing post backup and sync behavior remains unchanged.
- Non-goal: Automatic cleanup or retention limits for old snapshots; the owner deletes a snapshot explicitly.
- Touch point: existing post capture and save path (`src/content.ts`, `src/linkedin/*`, `src/background.ts` post messages) — unchanged by this epic; owner: epic-personal-linkedin-library.
- Touch point: existing dashboard library, search, detail drawer, and side panel — profile snapshots reuse the shared dashboard patterns; owner: this epic.

## References

- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 1–2, 4 Design principles and Working rules for feature changes, 6 Data and privacy expectations, 7 First-release scope boundaries
- change tracking — CHANGELOG.md, Unreleased
- architecture — src/content.ts, src/background.ts, src/manifest.json, src/profile-location.ts
- architecture — src/lib/types.ts, src/lib/db.ts, src/lib/items.ts, src/lib/search.ts
- architecture — src/dashboard/App.tsx, src/dashboard/components/LibraryView.tsx, src/dashboard/components/DetailDrawer.tsx, src/sidepanel/App.tsx
- test — tests/e2e.mjs, tests/unit/items.test.ts, tests/unit/search.test.ts

## Notes

- Decision: 2026-12-28 — Owner requested a separate epic for saving a personal LinkedIn profile as a full-page PDF snapshot because PostVault has saved posts only so far.
- Decision: 2026-12-28 — Owner confirmed every profile save creates a new timestamped snapshot so changes to the profile can be tracked over time.
- Decision: 2026-12-28 — Scope for this stage is personal LinkedIn `/in/` profiles only; company pages are excluded.
- Decision: 2026-12-28 — Owner wants complete job history, education history, and certificates included in one PDF, with the main profile and the applicable section detail views stitched together.
- Decision: 2026-12-28 — Owner approved a multi-page A4 PDF and required a sample PDF to be shown and approved before the rest of the epic is built.
- Decision: 2026-12-28 — Each snapshot stores structured Experience, Education, and Licenses & Certifications entries and the profile headline when available alongside the PDF so later snapshots can show profile changes and profile search can match headlines.
- Decision: 2026-12-28 — Personal-use stakes: UX design artifacts and specialist UX/architecture companions are declined for this epic; reuse existing inline save action, capture notice, dashboard card/drawer, and local storage patterns.
- Decision: 2026-12-28 — Working rule applies: before coding list existing files and functions to change, keep the existing post save path unchanged, stop and tell the owner if changing it is required, then run existing tests and tell the owner what to check on the live page.
- Decision: 2026-12-28 — Sequencing: the sample-capture spike is first to prove the riskiest PDF path; the capture/storage story follows, then the snapshot history and change-tracking story.
- Assumption: “Certificate” maps to LinkedIn's Licenses & Certifications section.
- Assumption: The sample spike settles final section header and cover layout; default is no separate cover page, with section headings before the appended Experience, Education, and Licenses & Certifications parts.
- Assumption: Existing JSON backup/restore and Google Drive sync remain post-only in this epic; profile snapshots are stored locally only until a follow-up.
