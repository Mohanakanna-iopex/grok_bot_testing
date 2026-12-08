# iOPEX Task Tracker

Version 0.2.0 is a Next.js app that tracks tasks in this browser. `next build` writes a static export to `out/`, and GitHub Pages serves it from `/grok_bot_testing`. There is no backend. v0.1.0 stays available at the `v0.1.0` tag.

## Stack

- Next.js 16 (App Router, `output: 'export'`) and React 19
- TypeScript 6 and ESLint 9.39.5
- CSS Modules, including light and dark tokens
- Vitest and Testing Library for unit and component tests (`*.spec.ts` / `*.spec.tsx`)
- Playwright and `@axe-core/playwright` for end-to-end tests in `e2e/` (not collected by Vitest)

`next.config.ts` sets `basePath` to `/grok_bot_testing` and `trailingSlash`. Dev and the static export use that path. `NEXT_PUBLIC_BASE_PATH=` clears it.

## Scripts

```bash
npm ci
npm run dev          # http://localhost:3000/grok_bot_testing/
npm run lint
npm run typecheck
npm test             # Vitest with coverage; lib/ line coverage must stay at or above 90%
npm run build        # writes out/
npm run test:e2e     # serves out/ at /grok_bot_testing/ and runs Playwright
```

Playwright covers Chromium, Firefox, and WebKit against the built export. Install the browsers once with `npx playwright install --with-deps`.

## Storage

Tasks are stored under `iopexTaskTracker.v1` as `{ "version": 1, "tasks": [...] }`. v0.1.0 data loads unchanged, and v0.2.0 writes the same envelope. The theme choice (`light`, `dark`, or `system`) is a separate key, `iopexTaskTracker.theme`, so it does not change the task envelope.

If this browser cannot read or write storage, the tasks stay in memory for the visit and the page shows "Tasks can't be saved in this browser." A failed add or delete says the change is for this visit only. A failed toggle says the change was not saved. Corrupt, unsupported, and dropped payloads are copied to backup keys (`iopexTaskTracker.v1.corrupt-*`, `.unsupported-*`, `.dropped-*`) before the main key is replaced. If that copy fails, the stored value is left in place. A cross-tab conflict, or a failed read on load, blocks saving until the page is reloaded.

## Deploy

`.github/workflows/deploy.yml` builds the export and deploys it with GitHub Actions (`actions/upload-pages-artifact` and `actions/deploy-pages`). It runs on a push to `main` and on `workflow_dispatch`. The workflow has `pages: write` and `id-token: write`, and uses the `pages` concurrency group.

Switching the Pages source to GitHub Actions is an owner-only step at cutover (T10). This repository setting is not changed here. In the repo settings, open Pages → Build and deployment → Source and choose **GitHub Actions**. Until that switch, a push does not publish this export. If the push ran before the switch, run the Deploy workflow again with `workflow_dispatch`. After it finishes, check https://mohanakanna-iopex.github.io/grok_bot_testing/ and confirm existing `iopexTaskTracker.v1` tasks are still there.

To roll back, set the Pages source back to the branch and redeploy from the `v0.1.0` tag. Task data survives either way because the storage format is unchanged.

## Security

The export includes a `<meta http-equiv="Content-Security-Policy">` policy: `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`. GitHub Pages cannot set response headers, and a meta policy cannot set `frame-ancestors`.

Known limitation: Next.js writes the charset and viewport metas, two stylesheets, a script preload, and five same-origin scripts into `out/index.html` before that meta tag. The policy does not cover those earlier assets. They are files from this build, not third-party hosts. An end-to-end test records that list so a change in what precedes the policy is noticed. A hash-based policy that covers every script is a follow-up.

## Tests

`tests/support/mount.ts` is still here. Design §20 said to remove the v0.1.0 DOM controller in this pull request. The Next page does not import it. `tests/unit/tracker.spec.ts` still drives that controller for the ported cases, so deleting the helper would drop those tests. The React app is covered separately by the component and Playwright suites.

## Continuous integration

`.github/workflows/ci.yml` runs on pull requests and on pushes to `main`. The `checks` job lints, typechecks, runs Vitest, audits production dependencies (non-blocking), builds `out/`, and uploads it. The `e2e` job downloads that export and runs Playwright. Both jobs share the workflow concurrency group.
