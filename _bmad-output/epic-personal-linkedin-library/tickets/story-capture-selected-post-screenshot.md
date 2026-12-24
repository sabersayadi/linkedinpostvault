---
tracker_id: ""
id: 3
type: story
title: "Capture a screenshot of the selected LinkedIn post"
parent: "epic-personal-linkedin-library"
covers: ["REQ-14", "REQ-15", "REQ-16"]
okrs: []
invariants: ["INV-01", "INV-03"]
context: ["src/content.ts", "src/background.ts", "src/lib/capture.ts", "src/lib/db.ts", "src/lib/types.ts", "src/dashboard/useScreenshot.ts", "src/dashboard/components/DetailDrawer.tsx"]
after: [4]
assignee: ""
refined: true
hitl: true
risk: medium
---

# Capture a screenshot of the selected LinkedIn post

## Description

The existing floating per-post save icon also attaches a screenshot crop of that post's visible bounds when capture is available. If screenshot capture fails, the saved text, author, source link, and outbound links remain usable.

## Requirements

- **REQ-14 — Post-scoped screenshot:** WHEN the owner clicks the floating save icon on a visible LinkedIn post, the extension shall capture a screenshot cropped to that post's visible bounds, not the whole feed or page.
- **REQ-15 — Local screenshot association:** WHEN the screenshot crop succeeds, the extension shall store the image under the same saved item's ID in the local screenshot store.
- **REQ-16 — Screenshot fallback:** IF screenshot capture or cropping fails, THEN the extension shall keep the structured post record and report that the screenshot was not captured.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage), `INV-03` (LinkedIn boundaries).
- Must not change: The floating save icon stays one click; screenshot capture does not replace text, author, source URL, or outbound links.
- Must not change: The screenshot contains the selected post's visible bounds only; it does not capture the full webpage or adjacent feed posts.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-14 | Two distinct posts are visible; owner clicks the floating save icon on the second | Screenshot crop shows the second post's visible bounds only | E2E fixture with distinguishable post regions and a crop assertion |
| REQ-15 | Screenshot capture succeeds | Screenshot is stored under the saved item's ID and appears in its dashboard detail view after reload | IndexedDB integration and dashboard check |
| REQ-16 | Visible-tab capture or crop fails | Text, author, source URL, outbound links, and categories remain saved; status reports screenshot unavailable | Capture-failure E2E case |

Verify: In Chrome on a current LinkedIn feed, click the floating per-post save icon on one post, then confirm its text and links remain in the dashboard and the attached screenshot shows that post rather than the whole page. If image capture is unavailable, confirm the record still saves and reports the missing screenshot.

## References

- parent — _bmad-output/epic-personal-linkedin-library/epic-personal-linkedin-library.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 3, 5, and 7
- architecture — src/content.ts
- architecture — src/lib/capture.ts
- architecture — src/lib/db.ts
- architecture — src/dashboard/components/DetailDrawer.tsx

## Notes

- Decision: 2026-12-24 — Reuse the approved floating per-post save icon; do not add a separate screenshot button or click.
- Decision: 2026-12-24 — Capture only the selected post's visible viewport bounds, not the full page or off-screen feed content.
- The owner performs the real-LinkedIn screenshot walkthrough with their own Chrome session.
- Decision: 2026-12-24 — This story waits for the floating save icon follow-up so the screenshot is attached from the same icon.
