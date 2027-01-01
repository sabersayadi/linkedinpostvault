# PostVault

**Save the ideas worth keeping. Find them again when they matter.**

PostVault is a local-first Chrome extension (Manifest V3) that turns LinkedIn posts into a searchable personal library and saves LinkedIn profiles as timestamped PDF snapshots you can compare over time.

> **Status:** pre-release `0.1.21` (personal-use `0.1.x` line). Automated checks pass; owner live Chrome verification is pending for some profile and enrichment flows. PostVault is **not yet published on the Chrome Web Store** — run it unpacked from `dist/` (see [Install](#install-load-unpacked)).

## Latest release — `0.1.21` (2026-12-29)

**Profile save action placement (REQ-24):** after comparing both inline locations, only the **Save Profile Snapshot** button immediately to the right of the **More** button is kept on other people's profiles. The temporary name-row button was removed. Own profiles (**Resources**) and profiles without a **More** button keep the floating bottom-right button. The inline button reattaches if LinkedIn re-renders the page, and it runs the same capture flow as before.

Also included in the `0.1.18`–`0.1.21` batch:

- **Profile PDF snapshots:** capture a complete multi-page A4 PDF of a personal `/in/` profile (top bar, right rail, and footer excluded), merged with LinkedIn's own selectable-text **Save to PDF** export.
- **Profiles dashboard view:** snapshots grouped by profile, searchable, downloadable, deletable, and comparable across saves with Added / Changed / Removed summaries. Re-saving unchanged Experience, Education, or Certifications keeps the existing PDF instead of creating a duplicate.
- **Bidirectional saved post ↔ profile links:** profiles show their matching saved-post count and filtered posts view; matching post cards and the Detail Drawer show **View saved profile**.
- **Author enrichment and display:** cached photo or initials, full headline, and country flag in cards, drawer, and side panel. Enrichment runs in the background and never blocks or breaks a save.
- **Side-panel Recent saves:** up to 10 newest items combining saved posts and profile snapshots, with click-through to the drawer or Profiles view.
- **Save hardening:** pre-screenshot source-URL resolution inside the click gesture, save-first extraction, right-click selected-text fallback, and graceful degradation when screenshots or lookups fail.

See [CHANGELOG.md](CHANGELOG.md) for the full history and the versioning convention.

### Verification for `0.1.21`

- `npm run typecheck` — passed
- `npm test` — passed, 19 files / 177 tests
- `npm run build` — passed (`dist/`, version `0.1.21`)
- `npm run test:e2e:profile` — passed, 18/18 checks
- `npm run test:e2e` — passed, 28/28 steps on the mock post fixture

**Pending live Chrome verification:** profile PDF Stories 2 & 3, author enrichment, the `0.1.19` bidirectional links, and the `0.1.21` inline **More**-row button on a real other-person profile. Until those checks pass, live behavior on current LinkedIn is not claimed beyond earlier owner checks.

## Features

### Save LinkedIn posts

- Inline **Save to PostVault** button on individual feed posts; saves only that post, never the whole feed.
- Save-first extraction of author, text, outgoing links, and activity URN before any menu interaction.
- Source URL resolved inside the click gesture when possible; can be added or fixed later in the dashboard drawer.
- Complete stitched low-resolution screenshot of tall posts (up to four viewport heights), with graceful fallback when capture fails.
- Duplicate detection by source URL, activity URN, or normalized author + text.
- Right-click fallback to save selected text from LinkedIn pages.
- Top-right confirmation notice naming the captured author; 2 second hold + 0.25 second fade.

### Organize and find

- Paginated dashboard (36 cards per page, infinite scroll / Load more) with deferred search.
- Views for **Saved posts**, **Profiles**, **Deadlines**, **Tasks**, **Reminders**, **Tags**, and local categories (Learning, Action/Task, Job Opportunity, Event).
- Private notes, tags, tasks, reminders with Chrome notifications, and local deadline detection.
- Shared light/dark theme across dashboard and side panel.
- JSON backup/restore for the post library; optional Google Drive sync (`PostVault/` and `PostVault/Screenshots/`).
- Optional AI summaries/tags via your own OpenAI-compatible provider (off by default, bring your own key).

### Profile PDF snapshots

- One-click **Save Profile Snapshot** on personal `/in/` profiles.
- Structured Experience (including nested roles), Education, and Licenses & Certifications parsing.
- PDF stored locally in IndexedDB alongside metadata; search, open, download (`YYYY-MM-DD-HHmmss` filenames), delete, and diff snapshots.
- Profile snapshots stay local and are not included in post JSON backup or Google Drive sync in this release.

## Install (load unpacked)

Requirements: Node.js (with npm) and Chrome 116+.

```bash
npm install
npm run build
```

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.
4. Open LinkedIn, refresh the tab, and click **Save to PostVault** on a post or **Save Profile Snapshot** on a profile.

For Chrome Web Store packaging, upload a zip of the `dist/` folder; `dist/` is not committed to the repository. The app is still pre-release and not yet on the Chrome Web Store.

## Permissions and privacy

PostVault is local-first: saved posts, screenshots, profile snapshots, notes, and tags live in extension storage and IndexedDB. There is no PostVault account or server.

- **Host access:** `https://*.linkedin.com/*` for page capture and enrichment, and `<all_urls>` for `chrome.tabs.captureVisibleTab` screenshots from the in-page button and profile capture.
- **Extension features:** `sidePanel`, `activeTab`, `contextMenus`, `downloads` (profile PDF interception), `identity` (optional Google Drive OAuth), `scripting`, `alarms`, `notifications`, `offscreen`, `storage`, `unlimitedStorage`.
- **Network use:** optional Google Drive sync sends your library to your own Drive only when you trigger it; optional AI sends post content (and a screenshot if vision is enabled) to the provider you configure. LinkedIn profile enrichment reads profile pages using your existing session. Automatic OCR on full post screenshots is disabled in this release.
- Profile snapshots and PDFs remain local; post backup/restore and Drive sync preserve them without uploading them.

## Development

```bash
npm run typecheck         # TypeScript checks
npm test                  # Vitest unit tests
npm run build             # Build dist/ from src/
npm run test:e2e:profile  # Profile capture/dashboard Playwright E2E (needs build)
npm run test:e2e          # Main post-save Playwright E2E (needs build)
npm run verify            # typecheck + unit + build + both E2E suites
```

`npm run verify` builds before both E2E suites and is the release check. `package.json` is the canonical version; `src/manifest.json`, `package-lock.json`, and `CHANGELOG.md` must stay in sync (enforced by unit tests). See [TESTING.md](TESTING.md) for test conventions.

## Project layout

- `src/background.ts` — service worker: post/profile storage, capture coordination, enrichment, OCR, reminders, Drive routing.
- `src/content.ts`, `src/linkedin/` — inline post save button, extraction, adapter, save flow.
- `src/profile-snapshot.ts`, `src/profile-location.ts` — profile save action, capture flow, passive author caching.
- `src/lib/` — parser, PDF merge, database, search, deadlines, backup, Google Drive, processing helpers.
- `src/dashboard/` — React dashboard (Saved posts, Profiles, settings/backup/Drive).
- `src/sidepanel/` — side panel launcher and Recent saves list.
- `src/offscreen/` — offscreen OCR runtime.
- `tests/` — unit tests and Playwright E2E fixtures.
- `scripts/` — build and icon scripts.
- `_bmad-output/` — requirements, epics, stories, and review records.
- [PROJECT_AIM_AND_ARCHITECTURE.md](PROJECT_AIM_AND_ARCHITECTURE.md) — product brief, architecture, decisions, and verification status.

## Known limitations and roadmap

- Live Chrome verification remains pending for the profile and enrichment flows listed above.
- Automatic OCR is disabled on full post screenshots; attachment-only automatic OCR is not built.
- Sanitized real-markup fixtures for one feed card and post page are not built (current E2E uses mock fixtures).
- Profile snapshot backup, Drive sync, and retention cleanup are out of scope until requested.
- Reliable capture depends on LinkedIn's current markup; site changes can affect extraction.
- No automated LinkedIn social actions, no hosted account, and no guarantees for reminders when Chrome is closed.

## License

No license file is committed yet. Treat the repository as private/personal-use until a license is added.
