---
id: 2
type: story
title: "Save a LinkedIn profile as a timestamped PDF snapshot"
parent: epic-linkedin-profile-pdf-snapshots
covers: [REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-08, REQ-09, REQ-10, REQ-11, REQ-12, REQ-18, REQ-19]
okrs: [OKR-1]
invariants: [INV-01, INV-02, INV-03, INV-04]
context: [src/content.ts, src/background.ts, src/manifest.json, src/lib/types.ts, src/lib/db.ts, src/lib/items.ts, src/lib/utils.ts, src/linkedin/adapter.ts, src/linkedin/save.ts, tests/e2e.mjs, tests/unit/items.test.ts]
after: ["EHVzQZIS"]
refined: true
hitl: true
risk: high
tracker_id: "k0fzjBzx"
remote: "https://trello.com/c/k0fzjBzx/28-save-a-linkedin-profile-as-a-timestamped-pdf-snapshot"
tracker_status: in-progress
---

# Save a LinkedIn profile as a timestamped PDF snapshot

## Description

Using the capture approach approved in the sample spike, add the first working profile-snapshot flow on LinkedIn personal profiles: one profile save action that produces a complete multi-page A4 PDF and stores every save as a new local snapshot with structured section entries. The PDF combines the profile main page with the full Experience, Education, and Licenses & Certifications sections and omits LinkedIn's top bar and right rail. Each save is kept separately, progress and results are announced on the page, a failed or canceled capture leaves the library and tab unchanged, and the owner verifies the result on a real `/in/` profile in their own Chrome session.

## Prerequisites

Waits on Ticket 1 (**Prove a complete four-part profile PDF capture and approve the sample**, `EHVzQZIS`) for the owner-approved sample PDF and recorded capture/layout decisions.

## Requirements

- **REQ-02 — Profile save action:** WHEN the owner views a LinkedIn personal profile page (`https://www.linkedin.com/in/<slug>/`, including query parameters or profile sub-routes), the extension shall display a save action for that profile snapshot.
- **REQ-03 — New snapshot per save:** WHEN the owner activates the profile save action and capture succeeds, the extension shall create a new snapshot for that profile without overwriting any earlier snapshot.
- **REQ-04 — Snapshot record:** WHEN the extension creates a profile snapshot, the extension shall record the canonical profile URL (`https://www.linkedin.com/in/<lowercased-slug>/` with query parameters, fragments, and sub-routes stripped), displayed profile name, headline when available, capture timestamp, and structured entries from the captured Experience (including nested company roles: company, title, date range, location, description), Education (school, degree, field, dates), and Licenses & Certifications (name, issuer, dates, credential ID) sections.
- **REQ-05 (OKR-1) — Complete PDF sections:** WHEN the extension generates a profile snapshot PDF, the PDF shall include the profile main page and the complete Experience, Education, and Licenses & Certifications sections of that profile in one multi-page A4 document.
- **REQ-06 — Missing sections:** IF the profile DOM confirms that Experience, Education, or Licenses & Certifications is absent on the profile, THEN the snapshot PDF shall omit that section without failing the capture; failed loads, timeouts, auth walls, or rate limits on a present section shall fail capture per REQ-11.
- **REQ-07 — Excluded LinkedIn chrome:** The extension shall exclude LinkedIn's global top navigation bar, right rail (ads, suggestions, and “People also viewed”), messaging overlays, and PostVault controls from the snapshot PDF.
- **REQ-08 — Complete lazy content:** WHEN an included profile section loads entries only after scrolling or expanding, the extension shall load every available entry in that section within a bounded per-section timeout and step limit before generating the PDF, aborting cleanly per REQ-11 if loading stalls.
- **REQ-09 — Local storage:** WHEN the extension generates a profile snapshot PDF, it shall store the PDF blob and snapshot metadata atomically in local browser storage so a quota or write failure leaves no orphaned blob or broken record.
- **REQ-10 — Capture progress:** WHEN the owner activates the profile save action, the extension shall show a capture-in-progress state and ignore overlapping save triggers until capture finishes.
- **REQ-11 — Capture failure:** IF profile PDF capture, debugger attachment, section loading, or storage fails (or the owner cancels the Chrome debugging banner, navigates away, or closes the tab), THEN the extension shall abort capture, detach the debugger, and show an error to the owner when the tab is still open without creating a snapshot.
- **REQ-12 — Page state restore:** WHEN profile capture ends (on success, error, or cancellation), the extension shall detach any active debugger session and restore the profile tab to its pre-capture state with no temporary print styles, overlays, or leftover capture tabs (skipping tab restore if the tab was closed).
- **REQ-18 — Snapshot available after reload:** WHEN the owner reloads the extension after a successful profile capture, the stored snapshot metadata and PDF blob shall remain intact and readable in local storage.
- **REQ-19 — Success confirmation notice:** WHEN profile capture succeeds, the extension shall show a confirmation notice naming the saved profile.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-02` (LinkedIn boundaries), `INV-03` (Non-destructive snapshots), `INV-04` (Post capture isolation).
- Scope boundary: Personal `/in/` profiles only; company pages do not receive the profile save action.
- Scope boundary: Post JSON backup/restore, Google Drive sync, and the side-panel post list ignore and preserve local profile snapshot stores.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-02 | Owner opens `/in/<slug>/`, `/in/<slug>/?foo=1`, or `/in/<slug>/details/experience/`; company page negative check | A per-profile save action is visible on `/in/` pages; company pages show none | E2E mock `/in/` and `/company/` fixtures; live check on real profile |
| REQ-03 | Save the same profile twice | Two snapshots exist for the profile; the first snapshot remains unchanged | E2E save twice + IndexedDB check |
| REQ-04 | Successful capture from varied URL forms | Snapshot stores normalized canonical URL, displayed name, available headline, timestamp, and structured Experience (including nested company roles), Education, and Licenses & Certifications entries | Unit tests for URL canonicalization and section parsing; E2E stored record inspection |
| REQ-05 (OKR-1) | Real/fixture profile with entries beyond main-page previews | One multi-page A4 PDF contains main profile, full Experience, full Education, and full Licenses & Certifications | PDF page/bytes inspection in E2E; owner opens live PDF |
| REQ-06 | Profile lacking certifications; separate case where present Experience link times out or hits auth wall | Absent section is omitted cleanly; failed load on a present section fails capture per REQ-11 | E2E fixtures for absent section and failed section load |
| REQ-07 | Profile page with top nav, right rail, overlays | PDF contains no LinkedIn top navigation, right rail, ads, suggestions, messaging overlay, or PostVault controls | PDF text/content inspection in E2E; visual live check |
| REQ-08 | Section entries that load after scroll/expand; stalled infinite-scroll fixture | Bottom entries and expanded text appear in the PDF; stalled scroll hits the bound and aborts cleanly per REQ-11/REQ-12 | E2E lazy-load and stalled-scroll fixtures; live check on profile with many roles |
| REQ-09 | Normal save and forced `QuotaExceededError` / storage write failure | Normal save stores metadata and PDF blob atomically; failed write leaves zero orphaned blobs or broken records | Unit/E2E storage tests including forced write failure |
| REQ-10 | Save clicked twice quickly or triggered concurrently | In-progress state shows until finish; duplicate trigger is ignored | E2E double-click / concurrency test |
| REQ-11 | Induced print failure, DevTools already attached, user banner cancel, or mid-capture tab close/navigation | Capture aborts, debugger detaches, error is shown if tab is open, no snapshot is created, earlier snapshots remain | E2E forced-failure and detach tests + item count check |
| REQ-12 | Capture finishes on scrolled profile | Original URL and scroll position are restored; temporary print styles, overlays, capture tabs, and debugger attachment are absent | E2E URL/scroll/style/debugger assertions; live check |
| REQ-18 | Extension reloaded after successful capture | Stored snapshot metadata and PDF blob remain intact and readable in IndexedDB without network | E2E reload + IndexedDB read check |
| REQ-19 | Capture succeeds | Success notice names the saved profile | E2E notice check; live observation |
| INV-01 | Profile capture/save runs | No external network upload of profile/PDF data occurs | E2E network request guard; code inspection |
| INV-02 | Profile capture runs on `/in/` page | Only current-session profile content is read; no LinkedIn social action or profile edit occurs | E2E/network inspection; code review |
| INV-03 | Save same profile twice; run post JSON restore while profile snapshots exist | Earlier snapshot and PDF remain intact; post restore preserves profile snapshot stores | E2E snapshot list + stored PDF checks |
| INV-04 | Existing post suite and side panel after change | Existing post unit/E2E suite passes, post save path is unchanged, and side panel ignores profile snapshots | Existing unit/E2E suite + diff inspection; owner spot-check |
| High-risk check | Second real `/in/` profile with many roles and no certifications | PDF finishes with the complete job history and omits the missing section cleanly | Owner live check in Chrome |
| OKR-1 | Owner live walkthrough | Owner completes save, reload, second save, and failure recovery on a real `/in/` profile | Owner live check in Chrome |

## References

- parent — _bmad-output/epic-linkedin-profile-pdf-snapshots/epic-linkedin-profile-pdf-snapshots.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4 Working rules for feature changes, 6 Data and privacy expectations, and 7 First-release scope boundaries

## Notes

- Risk: high — a wrong capture could miss profile history, leak page chrome into the PDF, or leave the live profile tab altered; sample approval and live checks are required.
- The owner performs the real-LinkedIn live check in their own authenticated Chrome session on `https://www.linkedin.com/in/sabers/`.
