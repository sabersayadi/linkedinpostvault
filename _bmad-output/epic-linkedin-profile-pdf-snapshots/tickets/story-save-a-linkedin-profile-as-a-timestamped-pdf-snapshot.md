---
id: 2
type: story
title: "Save a LinkedIn profile as a timestamped PDF snapshot"
parent: epic-linkedin-profile-pdf-snapshots
covers: [REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-08, REQ-09, REQ-10, REQ-11, REQ-12, REQ-18, REQ-19, REQ-24]
okrs: [OKR-1]
invariants: [INV-01, INV-02, INV-03, INV-04]
context: [src/content.ts, src/background.ts, src/manifest.json, src/lib/types.ts, src/lib/db.ts, src/lib/items.ts, src/lib/utils.ts, src/linkedin/adapter.ts, src/linkedin/save.ts, tests/e2e.mjs, tests/unit/items.test.ts]
after: ["EHVzQZIS"]
refined: true
hitl: true
risk: high
tracker_id: "k0fzjBzx"
remote: "https://trello.com/c/k0fzjBzx/28-save-a-linkedin-profile-as-a-timestamped-pdf-snapshot"
tracker_status: review
---

# Save a LinkedIn profile as a timestamped PDF snapshot

## Description

Using the capture approach approved in the sample spike, add the production profile-snapshot flow on LinkedIn personal profiles: one profile save action produces a complete multi-page A4 PDF and stores a local snapshot with structured section entries when Experience, Education, or Licenses & Certifications changed (or when none exists); unchanged re-saves keep the existing PDF and update `lastCheckedAt` (Option A). The PDF combines the profile main page with the full Experience, Education, and Licenses & Certifications sections and omits LinkedIn's top bar and right rail. Progress and results are announced on the page, failed or canceled captures leave the library and tab unchanged, and the owner verifies the result on a real `/in/` profile in their own Chrome session.

## Prerequisites

Waits on Ticket 1 (**Prove a complete four-part profile PDF capture and approve the sample**, `EHVzQZIS`) for the owner-approved sample PDF and recorded capture/layout decisions.

## Requirements

- **REQ-02 — Profile save action:** WHEN the owner views a LinkedIn personal profile page (`https://www.linkedin.com/in/<slug>/`, including query parameters or profile sub-routes), the extension shall display a save action for that profile snapshot.
- **REQ-03 — Snapshot per changed save (Option A):** WHEN the owner activates the profile save action and capture succeeds, the extension shall create a new snapshot when Experience, Education, or Licenses & Certifications has changed since the latest snapshot (or when none exists), without overwriting any earlier snapshot; when those sections are unchanged (including headline-only edits), it shall keep the existing PDF and update `lastCheckedAt` instead of storing a duplicate PDF blob.
- **REQ-04 — Snapshot record:** WHEN the extension creates a profile snapshot, the extension shall record the canonical profile URL (`https://www.linkedin.com/in/<lowercased-slug>/` with query parameters, fragments, and sub-routes stripped), displayed profile name, headline when available, capture timestamp, page count, PDF byte size, and structured entries from the captured Experience (including nested company roles: company, title, date range, location, description), Education (school, degree, field, dates), and Licenses & Certifications (name, issuer, dates, credential ID) sections.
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
- **REQ-24 — Profile save action placement:** WHEN the owner views another person's LinkedIn personal profile, the extension shall display the profile save action inline both immediately to the right of the person's name and immediately to the right of the **More** button, reattaching if LinkedIn re-renders the page; own profiles (with **Resources**) and profiles without those anchors keep the floating bottom-right save button. Both inline locations are temporary for owner comparison.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-02` (LinkedIn boundaries), `INV-03` (Non-destructive snapshots), `INV-04` (Post capture isolation).
- Scope boundary: Personal `/in/` profiles only; company pages do not receive the profile save action.
- Scope boundary: Post JSON backup/restore and Google Drive sync ignore and preserve local profile snapshot stores; inclusion of saved profile snapshots in the side-panel Recent saves list is covered by REQ-22 under Story 3.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-02 | Owner opens `/in/<slug>/`, `/in/<slug>/?foo=1`, or `/in/<slug>/details/experience/`; company page negative check | A per-profile save action is visible on `/in/` pages; company pages show none | E2E mock `/in/` and `/company/` fixtures; live check on real profile |
| REQ-03 | Save an unchanged profile twice; then save after a section edit | Unchanged re-save keeps the existing PDF and updates `lastCheckedAt` (headline-only edits do not create a snapshot); a section edit creates a distinct new snapshot without replacing the first | E2E unchanged/changed save + IndexedDB check; unit `lastCheckedAt` test |
| REQ-04 | Successful capture from varied URL forms | Snapshot stores normalized canonical URL, displayed name, available headline, timestamp, and structured Experience (including nested company roles), Education, and Licenses & Certifications entries | Unit tests for URL canonicalization and section parsing; E2E stored record inspection |
| REQ-05 (OKR-1) | Real/fixture profile with entries beyond main-page previews | One multi-page A4 PDF contains main profile, full Experience, full Education, and full Licenses & Certifications | PDF page/bytes inspection in E2E; owner opens live PDF |
| REQ-06 | Profile lacking certifications; separate case where present Experience link times out or hits auth wall | Absent section is omitted cleanly; failed load on a present section fails capture per REQ-11 | E2E fixtures for absent section and failed section load |
| REQ-07 | Profile page with top nav, right rail, overlays | PDF contains no LinkedIn top navigation, right rail, ads, suggestions, messaging overlay, or PostVault controls | PDF text/content inspection in E2E; visual live check |
| REQ-08 | Section entries that load after scroll/expand; stalled infinite-scroll fixture | Bottom entries and expanded text appear in the PDF; stalled scroll hits the bound and aborts cleanly per REQ-11/REQ-12 | E2E lazy-load and stalled-scroll fixtures; live check on profile with many roles |
| REQ-09 | Normal save and forced `QuotaExceededError` / storage write failure | Normal save stores metadata and PDF blob atomically; failed write leaves zero orphaned blobs or broken records | Unit/E2E storage tests including forced write failure |
| REQ-10 | Save clicked twice quickly or triggered concurrently | In-progress state shows until finish; duplicate trigger is ignored | E2E double-click / concurrency test |
| REQ-11 | Induced PDF/Save-to-PDF failure, pre-arm or post-arm HTTP failure, mid-capture tab close/navigation, or timeout | Capture aborts, pending listeners clean up, error is shown if tab is open, no snapshot is created, earlier snapshots remain | E2E forced-failure and abort tests + item count check |
| REQ-12 | Capture finishes on scrolled profile | Original URL and scroll position are restored; temporary hidden chrome and capture overlays are absent | E2E scroll/chrome assertions; live check |
| REQ-18 | Extension reloaded after successful capture | Stored snapshot metadata and PDF blob remain intact and readable in IndexedDB without network | E2E reload + IndexedDB read check |
| REQ-19 | Capture succeeds | Success notice names the saved profile | E2E notice check; live observation |
| REQ-24 | Other person's `/in/` profile with a name and **More** button; own profile with **Resources**; missing anchors; LinkedIn re-render | Two inline save buttons appear right of the name and right of **More**, reattach after re-render, and both capture; own profiles and profiles without anchors show the floating button | E2E placement/reattach/own-profile checks; live check on a real other-person profile |
| INV-01 | Profile capture/save runs | No external network upload of profile/PDF data occurs | E2E network request guard; code inspection |
| INV-02 | Profile capture runs on `/in/` page | Only current-session profile content is read; no LinkedIn social action or profile edit occurs | E2E/network inspection; code review |
| INV-03 | Save same profile twice; run post JSON restore while profile snapshots exist | Earlier snapshot and PDF remain intact; post restore preserves profile snapshot stores | E2E snapshot list + stored PDF checks |
| INV-04 | Existing post suite after story change | Existing post unit/E2E suite passes and post save path is unchanged (the later REQ-22 side-panel addition is tracked under Story 3) | Existing unit/E2E suite + diff inspection; owner spot-check |
| High-risk check | Second real `/in/` profile with many roles and no certifications | PDF finishes with the complete job history and omits the missing section cleanly | Owner live check in Chrome |
| OKR-1 | Owner live walkthrough | Owner completes save, reload, second save, and failure recovery on a real `/in/` profile | Owner live check in Chrome |

## References

- parent — _bmad-output/epic-linkedin-profile-pdf-snapshots/epic-linkedin-profile-pdf-snapshots.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4 Working rules for feature changes, 6 Data and privacy expectations, and 7 First-release scope boundaries

## Notes

- Risk: high — a wrong capture could miss profile history, leak page chrome into the PDF, or leave the live profile tab altered; sample approval and live checks are required.
- The owner performs the real-LinkedIn live check in their own authenticated Chrome session on `https://www.linkedin.com/in/sabers/`.
