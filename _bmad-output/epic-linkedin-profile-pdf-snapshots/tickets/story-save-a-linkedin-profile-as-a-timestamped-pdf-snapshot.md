---
id: 2
type: story
title: "Save a LinkedIn profile as a timestamped PDF snapshot"
parent: epic-linkedin-profile-pdf-snapshots
covers: [REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-08, REQ-09, REQ-10, REQ-11, REQ-12, REQ-18, REQ-19]
okrs: [OKR-1]
invariants: [INV-01, INV-02, INV-03, INV-04]
context: [src/content.ts, src/background.ts, src/manifest.json, src/lib/types.ts, src/lib/db.ts, src/lib/items.ts, src/lib/utils.ts, src/linkedin/adapter.ts, src/linkedin/save.ts, src/dashboard/App.tsx, src/dashboard/components/LibraryView.tsx, src/dashboard/components/DetailDrawer.tsx, tests/e2e.mjs, tests/unit/items.test.ts]
after: ["EHVzQZIS"]
refined: true
hitl: true
risk: high
tracker_id: "k0fzjBzx"
remote: "https://trello.com/c/k0fzjBzx/28-save-a-linkedin-profile-as-a-timestamped-pdf-snapshot"
tracker_status: backlog
---

# Save a LinkedIn profile as a timestamped PDF snapshot

## Description

Using the capture approach approved in the sample spike, add the first working profile-snapshot flow on LinkedIn personal profiles: one profile save action that produces a complete multi-page A4 PDF and stores every save as a new local snapshot with structured section entries. The PDF combines the profile main page with the full Experience, Education, and Licenses & Certifications sections and omits LinkedIn's top bar and right rail. Each save is kept separately, progress and results are announced on the page, a failed capture leaves the library and tab unchanged, and the owner verifies the result on a real `/in/` profile in their own Chrome session.

## Requirements

- **REQ-02 — Profile save action:** WHEN the owner views a LinkedIn personal profile page (`https://www.linkedin.com/in/<slug>/`), the extension shall display a save action for that profile snapshot.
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
- **REQ-18 — Snapshot available after reload:** WHEN the owner reloads the dashboard after a successful profile capture, the snapshot shall remain available in the library.
- **REQ-19 — Success confirmation notice:** WHEN profile capture succeeds, the extension shall show a confirmation notice naming the saved profile.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-02` (LinkedIn boundaries), `INV-03` (Non-destructive snapshots), `INV-04` (Post capture isolation).
- Must not change: Existing LinkedIn post save path, post records, post screenshots, and post library behavior.
- Must not change: Existing JSON backup/restore and Google Drive sync behavior, which remain post-only in this epic.
- Must not change: LinkedIn profile content itself; capture reads the profile and restores the tab state without any LinkedIn action.
- Must not change: Personal `/in/` scope only; company pages do not receive the profile save action in this story.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-02 | Owner opens a LinkedIn `/in/<slug>/` page | A per-profile save action is visible for that profile; company pages show none | E2E mock `/in/` profile page and company-page negative fixture; live check on real profile |
| REQ-03 | Save the same profile twice | Two snapshots exist for the profile; the first snapshot remains unchanged | E2E save twice + IndexedDB metadata check |
| REQ-04 | Successful capture | Snapshot stores canonical profile URL, displayed name, available headline, capture timestamp, and structured Experience/Education/Licenses & Certifications entries | Unit/E2E stored record inspection |
| REQ-05 (OKR-1) | Real/fixture profile with entries beyond main-page previews | One multi-page A4 PDF contains main profile, full Experience, full Education, and full Licenses & Certifications | PDF page/bytes inspection in E2E; owner opens sample/live PDF |
| REQ-06 | Profile lacking one of the three sections | Capture succeeds and the PDF simply omits the missing section | E2E fixture missing certifications; live check optional |
| REQ-07 | Profile page with top nav, right rail, overlays | PDF contains no LinkedIn top navigation, right rail, ads, suggestions, messaging overlay, or PostVault button/notice | PDF text/content inspection in E2E; visual live check |
| REQ-08 | Section entries that load after scroll/expand | PDF contains the bottom entries and expanded text, not only first-screen items | E2E lazy-load fixture; live check on profile with many roles |
| REQ-09 | Snapshot captured | PDF blob and metadata are stored locally in the extension database | E2E IndexedDB check; unit test for storage helpers |
| REQ-10 | Save action clicked | In-progress state appears while capture runs and clears when capture finishes | E2E DOM status check; live observation |
| REQ-11 | Capture/print/storage failure induced | Error message is shown; no new snapshot is created; earlier snapshots remain | E2E forced-failure path + item count check |
| REQ-12 | Capture finishes on scrolled profile | Original profile URL and scroll position are restored and temporary print styles/overlays are absent | E2E URL/scroll/style assertions; live check |
| REQ-18 | Dashboard reloaded after successful capture | Snapshot and PDF metadata remain listed and openable without network | E2E reload + IndexedDB check |
| REQ-19 | Capture succeeds | Success notice names the saved profile | E2E notice check; live observation |
| INV-01 | Profile capture/save runs | No external network upload of profile/PDF data occurs | E2E network request guard; code inspection |
| INV-02 | Profile capture runs on `/in/` page | Only current-session profile content is read; no LinkedIn social action or profile edit occurs | E2E/network inspection; code review |
| INV-03 | Save same profile twice | Earlier snapshot and its PDF remain intact and unchanged | E2E snapshot list + stored PDF checks |
| INV-04 | Existing post suite and smoke save after change | Existing post capture/library unit and E2E checks still pass and post save path is unchanged | Existing unit/E2E suite + diff inspection; owner spot-check |
| OKR-1 | Owner live walkthrough | Owner completes save, reload, second save, and failure recovery on a real `/in/` profile | Owner live check in Chrome |

Verify: In Chrome on a real LinkedIn personal profile, click the profile save action and confirm one complete A4 PDF snapshot is stored and survives reload; click again and confirm a second distinct snapshot exists; force a capture failure and confirm no snapshot is created and the tab is restored.

## References

- parent — _bmad-output/epic-linkedin-profile-pdf-snapshots/epic-linkedin-profile-pdf-snapshots.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4 Working rules for feature changes, 6 Data and privacy expectations, and 7 First-release scope boundaries
- architecture — src/content.ts
- architecture — src/background.ts
- architecture — src/manifest.json
- architecture — src/lib/types.ts
- architecture — src/lib/db.ts
- architecture — src/lib/items.ts
- architecture — src/lib/utils.ts
- architecture — src/linkedin/adapter.ts
- architecture — src/linkedin/save.ts
- architecture — src/dashboard/App.tsx
- architecture — src/dashboard/components/LibraryView.tsx
- architecture — src/dashboard/components/DetailDrawer.tsx
- test — tests/e2e.mjs
- test — tests/unit/items.test.ts

## Notes

- Decision: 2026-12-28 — Prerequisite is owner approval of the sample PDF from the sample-capture spike (ticket 1); implement production capture from the approach and layout recorded there.
- Decision: 2026-12-28 — Every successful profile save creates a new snapshot; never dedupe or overwrite earlier profile snapshots.
- Decision: 2026-12-28 — Each snapshot stores structured Experience, Education, and Licenses & Certifications entries and the profile headline when available alongside the PDF for later change summaries and headline search.
- Decision: 2026-12-28 — Personal-use stakes: UX design artifacts and specialist UX/architecture companions are declined; reuse existing inline save action, capture notice, dashboard card/drawer, and local storage patterns.
- Decision: 2026-12-28 — Working rule: before coding list existing files and functions to change, keep the post save path unchanged, stop and tell the owner if changing it becomes necessary, then run existing tests and tell the owner what to check on the live page.
- Decision: 2026-12-28 — The owner performs the real-LinkedIn live check in their own authenticated Chrome session on `https://www.linkedin.com/in/sabers/`.
- Risk: high — a wrong capture could miss profile history, leak page chrome into the PDF, or leave the live profile tab altered; sample approval and live checks are required.
- High-risk check beyond criteria: capture a second real `/in/` profile with many roles and no certifications and confirm the PDF still completes with complete job history and the missing section omitted cleanly.
- Assumption: “Certificate” maps to LinkedIn's Licenses & Certifications section.
- Assumption: Existing backup/Drive sync remain post-only; profile snapshots are local-only for this story.
