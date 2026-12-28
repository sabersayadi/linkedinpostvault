---
ticket: 1
status: done
---

# Spike 1 Result — Prove a complete four-part profile PDF capture and approve the sample

## Outcome & Owner Sign-Off

- **Decision owner:** Owner (Sami Sayadi)
- **Sign-off:** Approved on **2026-12-28** ("yes. it's done. lets have a mark here or version here") at version **`0.1.17`**.
- **Sample files verified:**
  - Own profile (`https://www.linkedin.com/in/sabers/`): `~/Downloads/profile-snapshot-sample (4).pdf` & `samples/profile-snapshot-sample.pdf` (10 pages, 1.09 MB — 7 full-page visual A4 pages + 3-page LinkedIn Save to PDF extract).
  - Other member profile (`https://www.linkedin.com/in/antonbosredon/`): `~/Downloads/profile-snapshot-sample (5).pdf` (7 pages, 486 KB — 5 full-page visual A4 pages + 2-page LinkedIn Save to PDF extract).
- **Privacy guard:** `samples/` added to `.gitignore` (`git status` confirmed ignored).

## Capture Decision for Story 2 (`k0fzjBzx`)

1. **Rejected approach — background tab + `chrome.debugger` `Page.printToPDF`:** Live testing showed Chrome throttles rendering in an inactive background tab so LinkedIn left sections below Activity as grey loading skeletons, and `chrome.debugger` triggers Chrome's debugging banner.
2. **Approved approach — active-tab full-page column visual capture + LinkedIn's built-in "Save to PDF" merged with `pdf-lib`:**
   - **No `chrome.debugger` permission needed** (only `downloads` + existing `activeTab` / `<all_urls>`).
   - **Step 1 (first, inside the user's click gesture):** Arm `chrome.downloads.onCreated` in `src/background.ts`, open **Resources** (own profile) or **More** (other profiles), and click **Save to PDF**. Doing this *first* keeps Chrome's 5-second user-activation window alive so LinkedIn's `openInNewTab` download (`https://www.linkedin.com/ambry/...`) is never popup-blocked. The background cancels the raw `Profile.pdf` download and fetches the PDF bytes with `credentials: 'include'`.
   - **Step 2:** Pre-scroll LinkedIn's actual inner scroll container (`main#workspace`) on the active tab so all lazy sections hydrate with zero grey skeletons, hide fixed/sticky top bars, messaging overlays, and PostVault post buttons, crop horizontally to the profile column (anchored on `Contact info` / `<h1>`, strictly excluding the right rail), and capture top-to-bottom down to the last profile `<section>` (stopping before LinkedIn's footer).
   - **Step 3:** Merge the A4 visual pages first, followed by all pages of LinkedIn's official selectable-text PDF (which includes complete Experience, Education, Certifications, Contact, Skills, and Summary) via `buildCombinedProfilePdf` (`pdf-lib`).
   - **Post save path untouched:** `src/content.ts`, `src/linkedin/*`, and `SAVE_POST_FROM_PAGE` were not modified.

## Verification

- **Automated pass:** `npm run typecheck`, `npm test` (15 files, 147/147 passed including `tests/unit/profile-pdf.test.ts`), `npm run build` (`dist/`).
- **Live pass:** Verified in authenticated Chrome on both `https://www.linkedin.com/in/sabers/` (8s, 10 pages) and `https://www.linkedin.com/in/antonbosredon/` (7s, 7 pages), with every page visually inspected.
