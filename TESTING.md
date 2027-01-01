# Testing conventions

- Run `npm run verify` before committing a release.
- In Playwright E2E tests, after actions that trigger deferred search/filter/sort updates, wait for the expected final state or element count (for example `waitForFunction(() => document.querySelectorAll('.card').length === 1)`) rather than only waiting for an element that already exists.
- `npm run build` must run before `npm run test:e2e` or `npm run test:e2e:profile` because both load the built extension from `dist/`.
