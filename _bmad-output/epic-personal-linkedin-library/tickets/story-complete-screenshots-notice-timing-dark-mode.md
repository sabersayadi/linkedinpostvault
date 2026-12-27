---
tracker_id: "x7B8MPXd"
id: 6
type: story
title: "Complete post screenshots, notice timing, and dark mode"
parent: "epic-personal-linkedin-library"
covers: ["REQ-19", "REQ-20", "REQ-21"]
okrs: []
invariants: ["INV-01"]
context: ["src/content.ts", "src/background.ts", "src/lib/screenshot.ts", "src/lib/theme.ts", "src/ui/useTheme.ts", "src/ui/Icon.tsx", "src/styles/shared.css", "src/dashboard/dashboard.css", "src/sidepanel/sidepanel.css", "src/dashboard/components/Sidebar.tsx", "src/sidepanel/App.tsx", "src/static/dashboard.html", "src/static/sidepanel.html", "src/static/theme-init.js", "tests/e2e.mjs"]
after: ["9H0dMNvt", "mjVPMveO"]
refined: true
hitl: true
risk: medium
remote: "https://trello.com/c/x7B8MPXd/7-complete-post-screenshots-notice-timing-and-dark-mode"
tracker_status: review
---

# Complete post screenshots, notice timing, and dark mode

## Description

Extend inline capture so a post taller than the viewport is saved as one complete low-resolution stitched screenshot, shorten the top-right capture notice to 2 seconds visible plus a 0.25-second fade, and add a shared light/dark theme for the PostVault dashboard and side panel. The inline **Save to PostVault** button remains the only per-post control; LinkedIn itself is not restyled.

## Requirements

- **REQ-19 — Complete post screenshot:** WHEN the owner saves a post taller than the viewport, the extension shall scroll the post top into view below LinkedIn's sticky top bar, temporarily hide that bar, capture consecutive overlapping viewport segments capped at four viewport heights, stitch them top-to-bottom into one low-resolution JPEG (maximum 800px wide, quality about 0.68), restore the original scroll position and page chrome, and keep the structured record plus any captured segments if a later segment fails. The inline button shows `Saving…` while the segments are captured.
- **REQ-20 — Compact capture notice timing:** WHEN the inline capture confirmation notice is shown, the extension shall keep it visible for 2 seconds and then fade it out over 0.25 seconds.
- **REQ-21 — Shared dark mode:** The dashboard and side panel shall default to light and let the owner toggle a small sun/moon icon in the dashboard sidebar footer (with a matching icon in the side-panel header) to switch both interfaces to a dark palette. The theme shall persist in `chrome.storage.local`, sync across open dashboard and side-panel pages, apply before first paint without a flash of the wrong theme on load, and leave LinkedIn and the dark capture notice unchanged.

## Invariants & Boundaries

- Binding invariants: `INV-01` (Local-first storage).
- Must not change: The per-post control remains the inline **Save to PostVault** button; do not bring back the side-panel scanner/editor or add automatic saving.
- Must not change: Existing storage/data structures, dashboard cards keeping post text with screenshots, drawer contents, and resolved links.
- Must not change: Dark mode applies only to the PostVault dashboard and side panel; LinkedIn pages and the capture notice keep their existing styling.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-19 — Tall post stitch | Post taller than the viewport with distinct top/bottom content; sticky header on page | One JPEG covers the full post height (within the four-viewport cap), downscaled to max 800px wide, compact byte size, top and bottom colors present; button shows `Saving…` during capture | E2E tall-post capture + IndexedDB metadata + decoded pixel sampling |
| REQ-19 — Scroll/chrome restore | Tall post capture triggered while page is scrolled | LinkedIn sticky bar is hidden during capture and visible afterward; original scroll position restored | E2E header MutationObserver + scroll position assertion |
| REQ-19 — Stitch planning/fallback | Height cap, overlap offset, output dimensions | Four-viewport cap, overlap progression, no upscaling above 800px | Unit tests in `tests/unit/screenshot.test.ts`; full/partial fallback in capture code |
| REQ-20 — Notice timing | Successful/duplicate inline save | Notice remains visible past 1.4s and clears at roughly 2s + 0.25s | E2E DOM timing check |
| REQ-21 — Toggle/persistence/sync | Toggle dashboard icon, then side-panel icon | Dashboard and sidebar switch palette; side panel and any reloaded dashboard follow live; `chrome.storage.local` and localStorage mirror hold the theme; LinkedIn has no theme attribute | E2E click, storage read, live sync, and reload checks |
| REQ-21 — No flash | Reload dashboard while dark | `data-theme="dark"` and dark color-scheme are present at DOMContentLoaded before the app mounts | E2E `reload({ waitUntil: 'domcontentloaded' })` check |
| REQ-21 — Defaults/labels | Fresh light state; icon placement | Default light palette; small icon in sidebar footer/header, labelled `Switch to dark mode`/`Switch to light mode`, with no labelled theme row under Settings | E2E DOM/label checks; unit tests for theme state helpers |

Verify: In Chrome, save a tall LinkedIn post from the inline button and confirm the saved screenshot shows the whole post (capped at four screens), scroll position is restored, and the sticky bar is hidden during capture; confirm the notice fades after 2s + 0.25s; toggle the sun/moon icon in the dashboard sidebar footer and side-panel header and confirm both palettes switch, persist across reload, and sync between open pages.

## References

- parent — _bmad-output/epic-personal-linkedin-library/epic-personal-linkedin-library.md, Requirements
- product — PROJECT_AIM_AND_ARCHITECTURE.md, sections 2, 5, 7, and 9
- change tracking — CHANGELOG.md, 0.1.3
- result — story-complete-screenshots-notice-timing-dark-mode-result.md
- architecture — src/content.ts, src/background.ts, src/lib/screenshot.ts
- architecture — src/lib/theme.ts, src/ui/useTheme.ts, src/dashboard/components/Sidebar.tsx, src/sidepanel/App.tsx
- test — tests/unit/screenshot.test.ts, tests/unit/theme.test.ts, tests/e2e.mjs

## Notes

- Decision: 2026-12-25 — Owner requested the 0.1.3 batch: complete stitched post screenshots at low quality (tall-post delay ~1–2s acceptable), a dark-mode toggle, and capture-notice timing.
- Decision: 2026-12-25 — Owner explicitly confirmed the notice timing as 2 seconds visible plus a 0.25-second fade.
- Decision: 2026-12-25 — Dark mode defaults to light; toggles live as small sun/moon icons in the dashboard sidebar footer and side-panel header (not a labelled row under Settings); shared theme stored in `chrome.storage.local` with a synchronous localStorage mirror for no-flash loads.
- Built: 2026-12-25 — Implemented and verified in version `0.1.3` (typecheck, 117 unit tests, build, 26 E2E steps).
- The owner performs the real-LinkedIn walkthrough with their own Chrome session.
