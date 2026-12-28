---
id: 1
type: spike
title: "Prove a complete four-part profile PDF capture and approve the sample"
parent: epic-linkedin-profile-pdf-snapshots
covers: [REQ-01]
okrs: [OKR-1]
invariants: [INV-01, INV-02]
context: [src/content.ts, src/background.ts, src/manifest.json, src/profile-location.ts, tests/e2e.mjs]
after: []
refined: true
hitl: true
risk: high
tracker_id: "EHVzQZIS"
remote: "https://trello.com/c/EHVzQZIS/27-prove-a-complete-four-part-profile-pdf-capture-and-approve-the-sample"
tracker_status: in-progress
---

# Prove a complete four-part profile PDF capture and approve the sample

## Description

PostVault has no profile snapshot capability yet, and the riskiest part is producing one complete A4 PDF from a live LinkedIn personal profile. This spike proves that the profile main page and the full Experience, Education, and Licenses & Certifications sections can be captured, merged in order into one multi-page A4 PDF with LinkedIn's top bar and right rail omitted, and approved by the owner before the production capture story and the history/change-tracking story are built.

## Approach

1. Time-box the prototype to one working day; stop at owner-approved sample or recorded blockers.
2. Confirm Chrome print-to-PDF via debugger is available on a real profile.
3. Capture the main profile page and follow the profile's own Experience, Education, and Licenses & Certifications section views.
4. Hide LinkedIn's top bar, right rail, ads, suggestions, overlays, and PostVault UI in print output; load lazy entries and expand available text.
5. Merge the four parts in order into one multi-page A4 PDF saved at `samples/profile-snapshot-sample.pdf`.
6. Show the sample PDF to the owner and record layout, completeness, exclusions, and capture findings in the spike result beside this ticket.
7. Stop for owner sign-off before production snapshot capture or dashboard history work begins.

## Acceptance Criteria

1. **Capture approach confirmed:** The sample uses Chrome print-to-PDF via `chrome.debugger` (multi-page A4, rendered profile content) and records whether a screenshot-stitch fallback is needed if printing fails.
   Verify: decision note in `_bmad-output/epic-linkedin-profile-pdf-snapshots/tickets/spike-prove-a-complete-four-part-profile-pdf-capture-and-approve-t-result.md`.
2. **Complete four-part sample:** The sample PDF contains the profile main page, complete Experience, complete Education, and complete Licenses & Certifications from one real personal profile, with entries beyond the main page previews present.
   Verify: `samples/profile-snapshot-sample.pdf` opened and inspected page by page.
3. **Exclusions and layout:** The sample PDF is multi-page A4 and contains no LinkedIn global top bar, right rail, ads, suggestions, messaging overlays, or PostVault controls; section headings or cover treatment are recorded for the production story.
   Verify: inspected sample PDF plus decision notes in the result file.
4. **Owner sign-off:** The owner approves the sample layout, completeness, and exclusions, or records required changes before sign-off.
   Verify: named owner sign-off recorded in the spike result file; approval message from the owner.

## References

- parent — _bmad-output/epic-linkedin-profile-pdf-snapshots/epic-linkedin-profile-pdf-snapshots.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4 Working rules for feature changes, 6 Data and privacy expectations, and 7 First-release scope boundaries
- architecture — src/content.ts
- architecture — src/background.ts
- architecture — src/manifest.json
- architecture — src/profile-location.ts
- test — tests/e2e.mjs

## Notes

- Decision: 2026-12-28 — Owner requires a sample PDF to be shown and approved before the rest of the profile snapshot epic is built.
- Decision: 2026-12-28 — Owner approved a multi-page A4 PDF and confirmed complete job history, education history, and certificates are in scope with the profile main page in one document.
- Decision: 2026-12-28 — Owner approved Chrome print-to-PDF via the debugger permission as the primary capture approach; a stitched screenshot fallback may be used only if print fails, and the sample decides the final layout.
- Decision: 2026-12-28 — Personal-use stakes: UX design artifacts and specialist UX/architecture companions are declined; this spike produces the sample and capture decision only.
- Assumption: “Certificate” maps to LinkedIn's Licenses & Certifications section; default sample layout has no separate cover page and adds section headings before the appended Experience, Education, and Licenses & Certifications parts. The owner confirms or corrects these at sample sign-off.
- Risk: high — an incomplete or badly formatted sample would misdirect production capture and the change-tracking history built on it.
- The real-profile sample uses the owner's authenticated Chrome session on `https://www.linkedin.com/in/sabers/`; the owner performs the sign-off step.
- High-risk check beyond criteria: open the approved sample PDF off-device (or in a second viewer) and confirm all pages render, text is selectable, and no LinkedIn chrome appears on any page.
