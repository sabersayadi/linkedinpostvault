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

PostVault has no profile snapshot capability yet, and the riskiest part is producing one complete A4 PDF from a live LinkedIn personal profile. This spike proves that the profile main page and the full Experience, Education, and Licenses & Certifications sections can be captured and merged in order into one multi-page A4 PDF without LinkedIn's top bar and right rail. The owner reviews and approves the sample before the production capture and history stories are built.

## Approach

1. Time-box the prototype to one working day; stop at an owner-approved sample or recorded blockers.
2. Add `samples/` to `.gitignore` before writing any real-profile PDF so personal LinkedIn data is never committed.
3. Confirm Chrome print-to-PDF via `chrome.debugger` on a real profile, ensuring `chrome.debugger.detach` runs on every exit (success, error, cancel, or open DevTools).
4. Decide and record active-tab vs. temporary background-tab capture (preserving history and progress UI, or closing the background tab on every outcome).
5. Capture the main profile page and the profile's Experience, Education, and Licenses & Certifications views, deciding whether main-page preview blocks are kept or suppressed in print CSS and how short sections without a `/details/` link are handled.
6. Hide LinkedIn's top bar, right rail, ads, suggestions, overlays, and PostVault UI in print output; load lazy entries and expand available text.
7. Merge the four parts in order into one multi-page A4 PDF saved at `samples/profile-snapshot-sample.pdf`.
8. Show the sample PDF to the owner, record all capture and layout decisions in the spike result beside this ticket, and stop for owner sign-off.

## Acceptance Criteria

1. **Capture approach confirmed:** The sample uses Chrome print-to-PDF via `chrome.debugger` (multi-page A4, rendered profile content), and the spike result records active-tab vs. background-tab navigation, debugger cleanup behavior, and whether a screenshot-stitch fallback is needed if printing fails.
   Verify: decision note in `_bmad-output/epic-linkedin-profile-pdf-snapshots/tickets/spike-prove-a-complete-four-part-profile-pdf-capture-and-approve-t-result.md`.
2. **Complete four-part sample:** The sample PDF contains the profile main page, complete Experience, complete Education, and complete Licenses & Certifications from one real personal profile, with entries beyond the main-page previews present and `samples/` gitignored.
   Verify: `samples/profile-snapshot-sample.pdf` opened and inspected page by page; `git status` confirms `samples/` is ignored.
3. **Exclusions and layout:** The sample PDF is multi-page A4 and contains no LinkedIn global top bar, right rail, ads, suggestions, messaging overlays, or PostVault controls; main-page preview handling, short-section fallback, and section headings or cover treatment are recorded for the production story.
   Verify: inspected sample PDF plus decision notes in the result file.
4. **High-risk viewer check:** The approved sample PDF opens cleanly in a second PDF viewer with all pages rendered, selectable text, and zero LinkedIn chrome on any page.
   Verify: secondary viewer inspection noted in the result file.
5. **Owner sign-off:** The owner approves the sample layout, completeness, and exclusions, or records required changes before sign-off.
   Verify: named owner sign-off recorded in the spike result file; approval message from the owner.

## References

- parent — _bmad-output/epic-linkedin-profile-pdf-snapshots/epic-linkedin-profile-pdf-snapshots.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 4 Working rules for feature changes, 6 Data and privacy expectations, and 7 First-release scope boundaries

## Notes

- Decision: 2026-12-28 — Owner approved Chrome print-to-PDF via `chrome.debugger` as the primary capture approach; a stitched screenshot fallback is used only if print fails, and the sample decides the final layout.
- Risk: high — an incomplete or badly formatted sample would misdirect production capture and the change-tracking history built on it.
- The real-profile sample uses the owner's authenticated Chrome session on `https://www.linkedin.com/in/sabers/`; the owner performs the sign-off step.
