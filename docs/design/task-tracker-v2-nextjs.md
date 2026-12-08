# Solution Design: iOPEX Task Tracker v2 (Next.js rebuild)

| | |
|---|---|
| **Issue** | [#19](https://github.com/Mohanakanna-iopex/grok_bot_testing/issues/19) Rebuild iOPEX Task Tracker in Next.js with a modern design (static export to GitHub Pages), `type:change-request`, `P2` |
| **Folds in** | [#6](https://github.com/Mohanakanna-iopex/grok_bot_testing/issues/6) overdue in red, [#7](https://github.com/Mohanakanna-iopex/grok_bot_testing/issues/7) filters, [#16](https://github.com/Mohanakanna-iopex/grok_bot_testing/issues/16) failed-save announcement (all closed into #19) |
| **Target release** | v0.2.0. The milestone doesn't exist yet (see Q1). |
| **Baseline** | `main` at `8383ad9`, tagged `v0.1.0` (release published 2026-12-08 13:06 IST) |
| **Previous design** | [`docs/design/task-tracker-v1.md`](task-tracker-v1.md) (merged in #8) |
| **Author** | Solution Architect (SDLC bot team) |
| **Status** | Approved on 2026-12-08 by Mohanakanna. Q2 and Q3 are decided (the recommended defaults, §17). Implementation deviations from PR A ([#21](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/21)), PR B ([#22](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/22)), PR C ([#24](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/24)), PR D ([#26](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/26)) and PR E ([#29](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/29)) are agreed (§20). |

All statements about the current system cite files on `main` at `8383ad9`. Line numbers refer to that commit.

---

## 1. Context: what v0.1.0 does today

v0.1.0 is a single static page with no framework, no build step and no backend (`README.md` line 7). It is served by GitHub Pages from `main`, root folder, at https://mohanakanna-iopex.github.io/grok_bot_testing/ (`README.md` lines 21–27; the URL returned HTTP 200 on 2026-12-08).

| Area | Current behaviour | Source |
|---|---|---|
| Files | `index.html` (52 lines), `styles.css` (273), `app.js` (950), `test/tracker.test.js` (1783, 48 `node:test` tests), `.github/workflows/test.yml` | repo tree |
| Page shell | `<title>` and `<h1>` are "iOPEX Task Tracker". The page holds a form, a filter fieldset, `#storage-notice`, `#task-counts`, `ul#task-list[aria-label=Tasks]`, `#empty-state` and `#live-status[aria-live=polite]` | `index.html` 6, 12, 15–49 |
| Add | Title, Owner and Due date inputs (`maxlength` 200/100, `type=date`). JS validation trims the values and requires a real ISO date. Errors appear inline with `aria-invalid`, and focus goes to the first invalid field. A valid add appends the task, resets the form, announces "Task added" and focuses Title. Within 500 ms, a repeat empty submit is ignored (fixes #13/#14). | `app.js` 80–104, 438–466, 895–927 |
| Task | `{id, title, owner, dueDate, done, createdAt}`. The id comes from `crypto.randomUUID()`, with a `Date.now()`/`Math.random` fallback. | `app.js` 106–127 |
| Done | A row checkbox labelled `Mark "<title>" as done` sets `done`, then saves and re-renders, and focus returns to the checkbox. Nothing is announced. | `app.js` 557–581, 818–841 |
| Delete | A row button named `Delete task <title>`. There is no confirm. The task is removed, saved and re-rendered, "Task deleted" is announced, and focus moves to the next Delete button, else the previous one, else Title. A double-click's second click is ignored. | `app.js` 585–604, 846–877 |
| Storage | Key `iopexTaskTracker.v1`, holding `{version:1, tasks:[…]}`, written synchronously after each mutation | `app.js` 28–29, 405–418 |
| Load rules | Absent key → `[]`. Corrupt data → copied once to `iopexTaskTracker.v1.corrupt-<stamp>` (deduplicated, `-1`…`-7` suffix on collision). If the backup fails, the main key is kept (`keepStoredRaw`) and the notice shows. Unknown version → `[]` with `persist:false`, and it is overwritten on the first mutation with **no backup**. Invalid entries (title >200, owner >100, bad id/date/done) and duplicate ids are **dropped**. | `app.js` 199–283, 331–399, 735–770 |
| Storage failure | The notice "Tasks can't be saved in this browser." is shown. `#storage-notice` is a plain `<p hidden>` (**not** a live region). The task stays in memory. | `index.html` 45; `app.js` 727–733, 755–774 |
| Overdue (#6) | The helper exists: `isOverdue` compares `dueDate` with the local `todayLocalISO()` as strings, and the CSS `.task.is-overdue` exists. Rendering is **not wired**: `createTaskRow` never adds `is-overdue`. | `app.js` 36–61, 606–630; `styles.css` 218–229 |
| Filters (#7) | The radio fieldset (All checked) and `filterTasks`/`emptyStateMessage` exist. Rendering is **not wired**: `mount` adds listeners only on the list (`change`, `click`), so `currentFilter` stays `'all'`. `#task-counts` is never filled. | `index.html` 36–46; `app.js` 63–78, 173–184, 640, 879–882 |
| Failed-save a11y (#16) | After a failed save, the submit handler still announces "Task added" and the delete handler still announces "Task deleted". This is listed under Known Issues in the v0.1.0 release. | `app.js` 920–925, 873–875 |
| Styling | CSS custom properties (light only, e.g. `--overdue: #b00020`), a 48rem breakpoint for a 4-column form, and a 22.5rem (360px) breakpoint. No dark mode, no motion. | `styles.css` 3–14, 254–273 |
| CI | "Unit tests" workflow: `node --test` on Node 22, on PRs and on pushes to `main`, `contents: read` | `.github/workflows/test.yml` |

## 2. Goals and non-goals

**Goals**
1. Rebuild the tracker as a Next.js App Router app that is statically exported (`output: 'export'`) and served from `/grok_bot_testing`.
2. Full parity with v0.1.0 behaviour (§1), including keyboard focus rules, validation messages and storage safety.
3. Existing `iopexTaskTracker.v1` data loads unchanged, and v0.1.0 can still read what v2 writes (rollback-safe).
4. Deliver #6 (overdue), #7 (filters) and #16 (failed-save announcement).
5. A modern UI: task cards, dark mode (follows the system setting, with a persisted toggle), works at 360px, motion that respects `prefers-reduced-motion`, and WCAG 2.1 AA.
6. Lint, typecheck, unit/component tests, e2e + axe tests and build in CI, plus a GitHub Actions deploy to Pages.

**Non-goals (v0.2.0)**
- Backend, accounts, sharing between browsers or users (same as v1 Q1).
- Editing a task, sorting options, search, due-time or reminders.
- Multi-tab live sync (the `storage` event). A safety guard is included (§6.5), but tabs don't merge.
- i18n or localised date display (dates stay `YYYY-MM-DD`, per v1 Q6).
- PWA/offline service worker.

## 3. Architecture

```
Browser ──HTTPS──> GitHub Pages (static files from Actions artifact)
                   /grok_bot_testing/index.html, /_next/static/**, theme-init.js
   │
   └─ React client components ──> window.localStorage
        iopexTaskTracker.v1            (tasks, unchanged v1 envelope)
        iopexTaskTracker.v1.corrupt-*  (existing backups, kept)
        iopexTaskTracker.v1.unsupported-* / .dropped-*  (new backups, §6.4)
        iopexTaskTracker.theme         (new: "light" | "dark" | "system")
```

- **Next.js App Router, static export.** One route (`app/page.tsx`). `next build` writes `out/`. There are no server components that read data, no route handlers, no middleware, no `next/image` optimisation, and no ISR. These features are unsupported with `output: 'export'`, and none are needed.
- **Client-side only data.** `localStorage` and "today" exist only in the browser, so the exported HTML contains the shell (header, form, filter, empty live regions, a loading placeholder for the list). Tasks render after hydration. This avoids hydration mismatches, and it avoids freezing "today" at build time, which a server-rendered date would do.
- **`next.config.ts`:**
  ```ts
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '/grok_bot_testing';
  export default {
    output: 'export',
    basePath,              // prefixes routes AND /_next assets
    trailingSlash: true,   // emits /index.html under the base path; Pages serves dirs cleanly
    images: { unoptimized: true },
    reactStrictMode: true,
    poweredByHeader: false,
  };
  ```
  `assetPrefix` is **not** set. With `basePath` set, Next already serves `/_next/*` under `/grok_bot_testing`, and setting both risks a double prefix. Local `next dev` uses the same base path, so dev runs at `http://localhost:3000/grok_bot_testing/` (dev and prod match; `NEXT_PUBLIC_BASE_PATH=''` overrides it if wanted).
- **Static asset paths.** Files in `public/` (only `theme-init.js` and a favicon) are referenced through a `withBasePath()` helper, because a raw `<script src>` is not rewritten by `basePath`. The favicon was missing in PR D and is being added (§20).
- **Repo layout:** the Next app goes at the **repo root**, replacing `index.html`, `app.js`, `styles.css` and `test/`. v0.1.0 remains available at tag `v0.1.0`.

```
app/
  layout.tsx           html lang="en", metadata.title "iOPEX Task Tracker", viewport, globals.css, theme-init script
  page.tsx             server component that renders <TaskTrackerApp/>
  globals.css          tokens (light/dark), reset, focus ring, reduced-motion rules
components/            client components (§4), each with a *.module.css
lib/
  domain.ts            pure: validateTaskInput, createTask, addTask, toggleDone, deleteTask, filterTasks, isOverdue, todayLocalISO, emptyStateMessage, countTasks
  storage.ts           readStoredState, saveTasks, backup helpers (§6); never throws; storage injectable
  theme.ts             read/write theme preference
  ids.ts               createId (randomUUID + fallback, as app.js 106–115)
hooks/
  useTaskStore.ts      reducer + persistence + announcement result (§5)
  useToday.ts          local "today", refreshed at midnight/visibility (§7)
  useTheme.ts
public/theme-init.js   sets <html data-theme> before first paint (no inline script)
tests/unit/**, tests/component/**, tests/support/mount.ts, e2e/**
```

## 4. Component tree

```
RootLayout (server)
└─ page (server)
   └─ <TaskTrackerApp> 'use client'            owns useTaskStore, useToday, filter state
      ├─ <AppHeader>                           <header><h1>iOPEX Task Tracker</h1>
      │   └─ <ThemeToggle>                     button group: Light / Dark / System (aria-pressed)
      ├─ <main>
      │   ├─ <AddTaskForm onAdd>               labels, inline errors, aria-describedby, 500 ms repeat guard
      │   ├─ <FilterBar value onChange>        <fieldset><legend>Show</legend> radios All/Open/Done
      │   ├─ <StorageNotice state>             always in DOM, role="status"; text set when storage fails
      │   ├─ <TaskCounts counts>               hidden while loading; pluralized, e.g. "1 task · 1 open · 0 done" (§8)
      │   ├─ <TaskList aria-label="Tasks">     <ul>; loading placeholder before hydration
      │   │   └─ <TaskCard task overdue>       <li> card
      │   │       ├─ <DoneCheckbox>            name: Mark "<title>" as done; visible "Done"
      │   │       ├─ title / Owner / Due (visually-hidden captions, as app.js 546–555)
      │   │       ├─ <OverdueBadge>            visible text "Overdue"
      │   │       └─ <DeleteButton>            name: Delete task <title>; visible "Delete"
      │   ├─ <EmptyState>                      "No tasks yet." / "No open tasks." / "No done tasks."
      │   └─ <LiveAnnouncer message>           visually hidden, aria-live="polite", aria-atomic="true"
```

DOM ids from v0.1.0 (`task-form`, `task-title`, `task-owner`, `task-due`, `filter`, `storage-notice`, `task-counts`, `task-list`, `empty-state`, `live-status`) are kept, so manual QA scripts and tests carry over.

## 5. State management

- **No external state library.** `useReducer` in `useTaskStore` holds `{status: 'loading'|'ready', tasks, storage: {available, safeToSave, keepStoredRaw, pendingBackup}}`. The filter (`'all'|'open'|'done'`) is a separate `useState` in `TaskTrackerApp`, initialised to `'all'` and **not persisted** (#7 AC2; v1 §6 #5).
- **Hydration:** a `useEffect` on mount calls `readStoredState()` and dispatches `hydrated`. Until then, the list shows a placeholder with no tasks, actions are disabled, and `#task-counts` stays hidden. The counts line appears once the list is ready, including when the list is empty (§8). This takes one frame.
- **Persistence happens in the command, not in an effect.** Each command (`add`, `toggle`, `remove`) computes the next task list with the `lib/domain.ts` functions, calls `persist(next)` synchronously, dispatches the new state, and **returns `{saved: boolean}`** to the caller. The caller chooses the announcement from that result (§9). Saving from a `useEffect([tasks])` is rejected: it would save on hydrate (clobbering an unknown version, see v1 §4.3), and the save result wouldn't be known when the announcement is made, which is #16's root cause in a React shape.
- **Immutable updates.** Domain functions return new arrays and objects. The v0.1.0 versions mutate (`tasks.push`, `splice`, `app.js` 134, 152) and are re-expressed as pure functions with the same contracts. PR A keeps the in-place mutation, because the 48 ported tests assert it. The immutable versions land in PR B together with `useTaskStore` (§20).
- **Focus management** is kept per v0.1.0: Title after add, the same checkbox after toggle, next/previous Delete or Title after delete. If the toggled row drops out of the current filter, focus follows the delete order instead: the next visible checkbox, then the previous one, then the Title field (§20). It's done with refs keyed by task id and applied in `useLayoutEffect` after the list commits.

## 6. Data model and storage

### 6.1 Task and envelope (unchanged)

```ts
type Task = { id: string; title: string; owner: string; dueDate: string /* YYYY-MM-DD */; done: boolean; createdAt: number };
type EnvelopeV1 = { version: 1; tasks: Task[] };
```
Limits stay the same: title 1–200 and owner 1–100 after trim, a real calendar date, and a boolean `done`. A missing or non-finite `createdAt` becomes `0` (`app.js` 199–228).

### 6.2 Decision: v2 keeps reading **and writing** v1

v2 reads and writes `iopexTaskTracker.v1` with `{version:1, tasks}` and **does not migrate**. The issue adds no new persisted task fields, so a version bump would bring risk with no benefit, and it would make a v0.1.0 tab (or a rollback to the `v0.1.0` tag) treat v2 data as an "unsupported version". The theme preference goes under its own key, `iopexTaskTracker.theme`, so the task envelope is untouched.

**Future migration rule** (for when the shape changes): read v1, transform in memory, back up the raw v1 string to `iopexTaskTracker.v1.migrated-<stamp>`, then write the new envelope. Never write the new envelope if the backup failed.

### 6.3 Load behaviour (ported from v0.1.0, with the changes marked)

| Situation | v2 behaviour |
|---|---|
| Storage getter throws or is missing | `available:false`. The notice shows on mount, and tasks stay in memory for the session. (Same as `app.js` 365–378.) A failed read on load blocks saving until the page is reloaded, not just for one action (§20). |
| Key absent | `[]`, safe to save. |
| Corrupt (JSON error, not a plain object, `tasks` not an array) | Back up once to `.corrupt-<stamp>`, deduplicated by content, with suffixes `-1`…`-7`. If the backup fails, set `keepStoredRaw`, show the notice, and never overwrite the main key until a later mutation manages to write the backup. (Same as `app.js` 276–399, 735–770.) |
| Unknown `version` | **Changed (decided, §6.4 A):** return `[]`, don't write on load, and on the first mutation back up the raw value to `.unsupported-<stamp>` before writing v1. If that backup fails, behave like `keepStoredRaw`. |
| Entries invalid or duplicated | **Changed (decided, §6.4 B):** see below. |
| Backup guard (Code Reviewer nit on app.js:618) | **New:** a deferred backup copies only if the main key still equals the raw string seen at load. If another tab has changed it since, don't back up and don't overwrite. A cross-tab conflict blocks saving until the page is reloaded, not just for that one action. Show the notice and ask for a reload (§9, §20). |

### 6.4 Handling the two #15 review edge cases (**decided 2026-12-08**)

Code Reviewer's review of PR #15 ([review 6235210782](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/15#pullrequestreview-6235210782), inline notes on `app.js`) found two places where data is lost silently. Both match design v1 §4.3 as written, so neither was a defect in v0.1.0. v2 is the right place to close them. Mohanakanna accepted both recommendations on 2026-12-08 (Q2 and Q3).

**A. Unknown-version data is overwritten without a backup on the first add.**
*Decision:* on the first mutation after loading an unrecognised version, write the raw string to `iopexTaskTracker.v1.unsupported-<stamp>`, using the same deduplicating helper and suffix logic as the corrupt backup, generalised to `writeBackup(kind, raw)`. Only then write v1. If the backup fails, keep the stored value, show and announce the notice, and keep the change in memory. The behaviour on load is unchanged: nothing is written.

**B. Loaded entries that are dropped as invalid or duplicate are lost on the next save.**
*Decision:*
1. **Truncate instead of dropping** an otherwise-valid entry whose trimmed title is over 200 or owner is over 100 characters: `slice(0, 200)` / `slice(0, 100)`, then trim again. A `console.warn` reports how many were truncated.
2. **Drop exact-duplicate ids.** The first occurrence is kept, as today (`app.js` 255–266).
3. Entries with no recoverable id, title, owner, date or `done` are still dropped.
4. When anything was truncated or dropped, back up the **raw payload once** to `iopexTaskTracker.v1.dropped-<stamp>` (deduplicated) before the first save that would lose it. If that backup fails, use the `keepStoredRaw` path.

With A and B, no stored byte is lost without a copy. Backups never expire automatically. Cleaning them up is out of scope (Q6).

A cross-tab conflict, or a failed read on load, blocks saving until the page is reloaded, not just for one action (§6.3, §20).

### 6.5 Save

`saveTasks(tasks)` writes `JSON.stringify({version:1, tasks})` and returns `false` instead of throwing. Storage is injected (an interface with `getItem`/`setItem`/`key`/`length`) so tests can simulate quota errors, a throwing getter, and full backup slots, like the existing tests at `test/tracker.test.js` 238–553.

## 7. Overdue logic (#6)

- `isOverdue(task, today) = !task.done && task.dueDate < today`, where `today = todayLocalISO()` is built from the browser's **local** `getFullYear/getMonth/getDate` (ported from `app.js` 36–61). It is a string comparison. Never use `new Date('YYYY-MM-DD')`, which parses as UTC and shifts the day in IST.
- `useToday()` keeps `today` in state. It recomputes on `visibilitychange` (tab shown) and `focus`, and sets a timeout for the next local midnight, so cards update without user action. This replaces v1's "next render" behaviour.
- **Visuals (per v1 Q9, approved):** the card title and due date use `--overdue` text colour, the card gets a red left border, and a visible **"Overdue"** text badge appears, so colour is not the only cue. Done tasks are never overdue.
- Contrast: `--overdue` is `#b00020` in light mode (on `#ffffff`, about 7:1, from `styles.css` 11) and `#ff8a8a` on the dark card `#1b2230` (about 7:1). Both clear 4.5:1. PR C uses the light `#b00020` treatment; the dark overdue colour lands in PR D (§10, §20).

## 8. Filters (#7)

- `<fieldset id="filter"><legend>Show</legend>` with three native radios (`all`/`open`/`done`). All is checked on load. Native radios give arrow-key navigation and the correct semantics for free, with ≥ 44×44px targets. PR C uses the v0.1.0 fieldset. The segmented-control look lands in PR D (§20).
- `filterTasks` and `emptyStateMessage` are ported unchanged (`app.js` 63–78, 173–184). An unknown value is treated as `all`.
- `#task-counts` is hidden while the loading placeholder shows, then appears, including when the list is empty. The line pluralizes the task word, for example "1 task · 1 open · 0 done" and "3 tasks · 1 open · 2 done" (v1 Q5), so a task added while a filter hides it is still accounted for. The filter stays as selected after an add (v1 Q5 default).
- Changing the filter announces nothing. The counts line and the visible list are enough, and this avoids live-region noise.

## 9. Failed-save announcement (#16)

- **One persistence result per action.** Every command returns `{saved}` (§5). The announcement is chosen from that result:

| Action | `saved: true` | `saved: false` |
|---|---|---|
| Add | "Task added" | "Task added for this visit only. Tasks can't be saved in this browser." |
| Delete | "Task deleted" | "Task deleted for this visit only. Tasks can't be saved in this browser." |
| Toggle done | (nothing, as in v0.1.0) | "Change not saved. Tasks can't be saved in this browser." |

- **`<StorageNotice>` is a live region.** It is always rendered as `<div id="storage-notice" role="status" aria-live="polite" aria-atomic="true">`, empty while storage works. When storage fails on load or on save, the text "Tasks can't be saved in this browser." is inserted, so it is announced as well as shown. Because the element exists before its content changes, screen readers pick up the change. The notice clears after the next successful save, as `app.js` 763–768 does.
- **Avoiding double speech:** the action announcement (`#live-status`) carries the full failure sentence. The notice region announces only on a **transition** from hidden to shown. On repeat failures its text doesn't change, so it stays silent, and the action announcement still tells the user.
- `LiveAnnouncer` keeps the v0.1.0 trick: it clears, then sets the text on the next tick, so a repeated identical message is spoken again (`app.js` 704–720).
- On-load failure (storage blocked, or a corrupt backup that couldn't be written) fills the notice after hydration, so it is announced once on page load.
- The cross-tab guard case (§6.3) uses the same notice text, plus "Reload the page to see the latest tasks."

## 10. UI design

- **Layout:** a single centred column with `max-width: 46rem` (the same as `styles.css`). The header holds the title and the theme toggle. Next comes the add form as a card: fields stack below 48rem and form a 4-column grid at ≥ 48rem, as today. Then the filter with the counts line, then the task cards. The segmented-control look for the filter lands in PR D; PR C uses the v0.1.0 fieldset (§8, §20).
- **Cards:** each task is an `<li>` card with a rounded 12px radius, a subtle border and shadow, and padding of 1rem (0.75rem at ≤ 360px). Row 1 holds the Done checkbox and the title, which wraps (`overflow-wrap: anywhere` so 200-character words don't overflow). Row 2 holds Owner · Due and the Overdue badge. The Delete button sits at the end and moves below on narrow screens. Done cards are muted with a struck-through title (not colour alone, as in v1).
- **Design tokens:** CSS custom properties in `globals.css`, starting from the v0.1.0 palette (`styles.css` 3–14), with a dark set added. Light borders are darkened to reach 3:1 contrast: `--line` is `#6b7c8f` (v0.1.0's `#d5dde6` was about 1.4:1), and the notice border is `#8a5a12`. Overdue is `#b00020` in light mode and `#ff8a8a` on the dark card `#1b2230` (about 7:1). The font is the system font stack, because no external fonts are allowed (v1 §10).
- **Dark mode:**
  - The default follows `prefers-color-scheme`.
  - `ThemeToggle` offers Light / Dark / System. The choice is saved to `iopexTaskTracker.theme`, and a failure to save it is ignored silently, because it is cosmetic. The static HTML renders System as the pressed theme button. A saved Light or Dark choice still colours the page before paint, and the pressed state updates on hydration (§20).
  - `public/theme-init.js` is a tiny blocking script loaded from `<head>` with `src` (not inline). It sets `document.documentElement.dataset.theme` before first paint to prevent a flash. CSS uses `:root[data-theme="dark"]`, plus a `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])` fallback when JS is off.
  - `color-scheme: light dark` makes native controls (the date picker, checkboxes) match.
- **360px:** no horizontal scroll at 360×640. All controls are ≥ 44×44px. Text can zoom to 200% without loss (WCAG 1.4.4), and the layout reflows at 320 CSS px (WCAG 1.4.10). An e2e test asserts `scrollWidth <= clientWidth` at 360px. That CI check lands in PR E (T9), not PR D (§20).
- **Animations** use CSS transitions and keyframes only, with no animation library:
  - A card enters with fade plus 8px slide-up, 180ms.
  - Toggling done animates the strike-through and opacity, 150ms.
  - On delete, the card collapses (fade, then height via the `grid-template-rows: 1fr→0fr` trick), 180ms. The task is removed from state **immediately**, so storage, the announcement and focus aren't delayed. The exiting element is a short-lived visual clone kept by `TaskList`.
  - The overdue badge fade-in lands in PR D (§20). The theme switch transitions colours over 200ms.
  - Under `@media (prefers-reduced-motion: reduce)`, all durations become `0.01ms` and transforms are removed.
  - Only `opacity` and `transform` are animated, apart from the collapse.

## 11. Accessibility (target: WCAG 2.1 AA)

| Need | How |
|---|---|
| Semantics | `header`, `main`, `form`, `fieldset/legend`, `ul/li`, a single `h1`, `lang="en"` |
| Labels and names | Visible `<label>` on every input. Checkbox name `Mark "<title>" as done`, Delete name `Delete task <title>` (from v0.1.0). The theme buttons use `aria-pressed`. |
| Errors | Inline errors linked with `aria-describedby`, `aria-invalid`, and focus on the first invalid field (from v0.1.0) |
| Status messages (4.1.3) | `#live-status` (polite, atomic) for action results. `#storage-notice` is `role="status"` (§9). |
| Not colour alone (1.4.1) | Overdue badge text; done is shown with strike-through and a checked box |
| Contrast (1.4.3, 1.4.11) | Text ≥ 4.5:1, UI boundaries and focus ring ≥ 3:1, in **both** themes. `--line` is `#6b7c8f`, the notice border is `#8a5a12`, and overdue is `#b00020` / `#ff8a8a` on `#1b2230` (§10). |
| Keyboard (2.1.1, 2.4.7) | Every control is native and focusable, with a visible 2px focus ring. Focus rules follow §5. No keyboard traps. |
| Reflow and zoom (1.4.10, 1.4.4) | §10 |
| Motion (2.3.3 is AAA; respected anyway) | `prefers-reduced-motion` honoured |
| Target size | ≥ 44×44px (2.5.5 is AAA; we target it for touch at 360px) |
| Forced colors (#31) | `Highlight` / `HighlightText` for the system forced-colors states. A Playwright `forcedColors` check covers them (§20). |
| Verification | `@axe-core/playwright` with WCAG 2.0/2.1 A and AA tags must report **zero violations** in light and dark, with an empty list, with tasks, and with an overdue task and the notice visible. axe lands in PR E (T9), not PR D (§20). A manual screen-reader pass (NVDA + Chrome, VoiceOver + Safari) is a QA step. |

## 12. Tech choices (pinned majors; latest versions checked on npm on 2026-12-08)

| Concern | Choice | Pin | Rationale |
|---|---|---|---|
| Framework | Next.js App Router, `output: 'export'` | `next@16.x` (latest 16.5.1) | Required by #19. App Router is the current default, and static export suits Pages. |
| UI runtime | React | `react@19.x`, `react-dom@19.x` (19.3.1) | A peer of Next 16 |
| Language | TypeScript, `strict: true` | `typescript@~6.0` (**not 7.x**) | npm `latest` is 7.0.2, but `eslint-config-next@16.5.1` and `typescript-eslint@8.75` declare peer `typescript >=4.8.4 <6.1.0`. Pin 6.0 until the toolchain supports 7. |
| Lint | ESLint flat config with `eslint-config-next` | `eslint@9.39.5` | The plugins in `eslint-config-next@16.5.1` only support ESLint 9 (§20). Next's rules plus `react-hooks`. Add a rule banning `dangerouslySetInnerHTML` (§14). |
| Styling | CSS Modules plus global CSS custom properties | built into Next, no dependency | Ports the existing token-based `styles.css` directly. Dark mode is just a token swap. No runtime CSS-in-JS. Fewer dependencies than Tailwind, and the design is small. (Tailwind 4.3 is a reasonable alternative; not chosen to keep the dependency count and learning curve low.) |
| Animation | CSS transitions and keyframes | no dependency | Enough for enter, toggle and exit, keeps the bundle small, and reduced motion is easy to honour |
| Unit and component tests | Vitest with React Testing Library on jsdom | `vitest@5.x` (5.1.2), `@testing-library/react@16.x`, `@testing-library/user-event@14.x`, `jsdom@31.x`, `@vitejs/plugin-react@6.x` | Fast and TS-native without Babel config. The existing 48 `node:test` cases port almost line for line (`describe/test/assert`). Jest would need extra TS/ESM setup. Vitest files are named `*.spec.ts`, because Node 22's `node --test` would also collect `*.test.ts` (§20). |
| E2E and a11y | Playwright with `@axe-core/playwright` | `@playwright/test@1.x` (1.65.2), `@axe-core/playwright@4.x` | Runs the **built static export** under `/grok_bot_testing/`, which catches basePath and asset bugs that unit tests can't. It covers Chromium, WebKit and Firefox, emulates the 360px viewport, `prefers-color-scheme` and `prefers-reduced-motion`, and lets tests pre-seed `localStorage` with v0.1.0 data. |
| Node | Node 24 LTS in CI (`engines: ">=22.12"`) | `.nvmrc` = 24 | Vitest 5 needs `^22.12 \|\| ^24`, and Next 16 needs `>=20.9`. The current workflow uses 22. |
| Package manager | npm with a committed `package-lock.json`, `npm ci` in CI | — | No extra tooling |

Use exact patch versions in the lockfile. Renovate or Dependabot is optional and not in scope.

## 13. CI and deploy

**`ci.yml`** is added alongside `.github/workflows/test.yml`. `test.yml` stays until PR E, so the live v0.1.0 tests keep running (§20). Vitest files are `*.spec.ts`, so `test.yml`'s `node --test` keeps collecting only the v0.1.0 suite.
- Triggers: `pull_request` and `push` to `main`. Permissions: `contents: read`.
- Jobs:
  - `checks`: `npm ci` → `npm run lint` → `npm run typecheck` (`tsc --noEmit`) → `npm test` (Vitest, with a coverage report and a gate of ≥ 90% lines on `lib/`) → `node --test "test/**/*.js"` (the v0.1.0 suite; `node --test test/` fails on Node 22/24 because it loads `test/` as a module, §20) → `npm run build`. The `out/` artifact is uploaded for the next job.
  - `e2e`: needs `checks`. It downloads `out/`, runs `npx playwright install --with-deps`, serves `out/` mounted at `/grok_bot_testing/` (a tiny static server script), and runs the Playwright and axe suites.

**`deploy.yml`:**
- Triggers: `push` to `main` and `workflow_dispatch`.
- Permissions: `contents: read`, `pages: write`, `id-token: write`. `concurrency: {group: pages, cancel-in-progress: false}`.
- Jobs:
  - `build`: `actions/checkout@v7` → `actions/setup-node@v7` (node 24, npm cache) → `actions/configure-pages@v6` → `npm ci && npm run build` → `touch out/.nojekyll` (harmless, guards against Jekyll if the source mode is ever switched back) → `actions/upload-pages-artifact@v5` with `path: out`.
  - `deploy`: `environment: github-pages` with `url: ${{ steps.deployment.outputs.page_url }}`, then `actions/deploy-pages@v5`.
  - Action majors are current as of 2026-12-08: deploy-pages v5.0.1, upload-pages-artifact v5.0.0, configure-pages v6.0.0, checkout v7.0.1, setup-node v7.2.0. Pin them to commit SHAs if the team prefers.

**Repo setting change (an admin must do this; our GitHub access can't):** Mohanakanna changes Settings → Pages → Build and deployment → **Source: GitHub Actions** (it is currently "Deploy from a branch, `main` / root", per `README.md` 23 and design v1 §11).

**Cutover order** (avoids a broken site, because once root `index.html` is gone the branch deploy would publish no tracker):
1. The Next app PR merges with both workflows.
2. Mohanakanna switches the Pages source to GitHub Actions **immediately before or right after** the merge.
3. Re-run `deploy.yml` with `workflow_dispatch` if the push run happened before the switch.
4. Smoke check at `https://mohanakanna-iopex.github.io/grok_bot_testing/`: v0.1.0 data still shows.

**Rollback:** set the Pages source back to branch mode and revert the merge (or redeploy from tag `v0.1.0`). Because the storage format is unchanged, user data survives both ways.

## 14. Security

- **No HTML injection.** User and storage data is rendered only as React text children and attributes, which React escapes. `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` and `document.write` are **banned**. ESLint `react/no-danger` is set to `error`, and a test greps `app/`, `components/` and `lib/` for these sinks, like the existing test at `test/tracker.test.js` line 70.
- **Storage is untrusted:** it is parsed with `JSON.parse` only and validated field by field (§6). `seenIds` uses `Object.create(null)` or a `Set`, which handles `__proto__` ids (noted in the #15 review).
- **No `href` or `src` from user data.** No user data goes into URLs.
- **Theme init** is a static same-origin file, not an inline script.
- **CSP:** GitHub Pages can't set response headers, so only a `<meta http-equiv="Content-Security-Policy">` is possible. The meta CSP lands in PR E (T9), not PR D (§20). The export keeps Next's inline flight scripts, which `script-src 'self' 'unsafe-inline'` allows. `theme-init.js` is loaded as an external `src`. Policy: `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`. **Known limitation:** Next emits 8 same-origin assets before the meta CSP tag, so the meta policy doesn't cover them. This is documented and pinned by an e2e test. Together with `'unsafe-inline'`, that is a known CSP limitation for v0.2.0. A hash-based CSP that drops `'unsafe-inline'` is a recommended follow-up (Q7). `frame-ancestors` can't be set with a meta tag.
- **Supply chain:** use a lockfile and `npm ci`, run `npm audit --omit=dev` as a non-blocking CI step, and keep dependencies minimal (§12).
- **No secrets.** The repo is public, and the Pages deploy uses OIDC (`id-token: write`) with no tokens committed.

## 15. Non-functional requirements

- **Browsers:** current Chrome, Edge, Firefox and Safari on desktop and mobile (as in v1 §10). Playwright runs Chromium, WebKit and Firefox.
- **Performance:** first-load JS ≤ 120 kB gzip (React plus the app). LCP < 2.0s on Fast 3G for the shell. Under 16ms to render 300 cards.
- **Storage:** about 150 bytes per task. Backups can double usage at worst, which is fine for hundreds of tasks against roughly 5 MB.
- **Offline:** after the first load, nothing is fetched from third parties (no CDN fonts or scripts).
- **Maintainability:** domain and storage are pure TS in `lib/` with no React, and ≥ 90% line coverage there.

## 16. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Pages source switch not done, or done at the wrong time | The site 404s or shows the README after the merge | Cutover order in §13. Mohanakanna is the only actor. Call it out in the PR. |
| basePath or asset path mistakes | A blank page on Pages | Playwright runs against `out/` served under `/grok_bot_testing/`. The `withBasePath()` helper. |
| Hydration mismatch (localStorage, date) | Console errors, flicker | Load tasks and "today" only in effects; the shell is static |
| Behaviour regressions in the edge cases (corrupt backup, quota, double-click delete, the 500 ms submit guard) | Data loss, or v0.1.0 bugs #10/#13/#14 return | Port all 48 existing tests as Vitest cases first (task T2), then add v2 cases |
| TS 7 / toolchain peer mismatch | Lint or build breaks | Pin `typescript@~6.0` (§12) |
| CSP breaks the hydrated app | The page doesn't run | Verify against `out/`; keep `'unsafe-inline'` for scripts in v0.2.0 |
| Exit animation delays focus or announcement | A11y regression | State changes immediately; the animation is purely visual (§10) |
| Dark-mode contrast | AA failure | axe in both themes, plus a manual contrast check of the tokens |

## 17. Open questions

Mohanakanna decided Q2 and Q3 on 2026-12-08, accepting the recommended defaults. PR D decided Q11 (§10). For every other question, the default is assumed until Mohanakanna decides otherwise.

1. **Q1: v0.2.0 milestone missing.** Our GitHub access can't create milestones. *Default:* Mohanakanna creates "v0.2.0" and attaches #19. Development doesn't wait on it.
2. **Q2: #15 edge case A (unknown version).** **Decided 2026-12-08 by Mohanakanna:** back up unknown-version data to `.unsupported-<stamp>` before the first overwrite (§6.4 A).
3. **Q3: #15 edge case B (dropped entries).** **Decided 2026-12-08 by Mohanakanna:** truncate overlong titles and owners, drop duplicate ids, and back up the raw payload once to `.dropped-<stamp>` (§6.4 B).
4. **Q4: Storage format.** *Default:* keep writing `{version:1}` to `iopexTaskTracker.v1` with no migration (§6.2).
5. **Q5: Theme toggle shape.** *Default:* three options, Light / Dark / System, saved under `iopexTaskTracker.theme`, defaulting to System. Alternative: a two-state toggle.
6. **Q6: Backup clean-up.** Backup keys accumulate forever. *Default:* no clean-up in v0.2.0.
7. **Q7: CSP strictness.** *Default:* a meta CSP with `'unsafe-inline'` for scripts and styles (§14). A hash-based CSP that drops `'unsafe-inline'` is a recommended follow-up. The meta policy also misses 8 same-origin assets emitted before the tag (§14, §20).
8. **Q8: "Animations" scope.** The AC says only "the UI uses animations". *Default:* the set in §10, all disabled under reduced motion.
9. **Q9: Toggle announcements.** v0.1.0 announces nothing on toggle. *Default:* stay silent on success and announce only a failed save (§9).
10. **Q10: Repo layout.** *Default:* the Next app at the repo root, with v0.1.0 files removed (kept at tag `v0.1.0`). Alternative: `web/` subfolder.
11. **Q11: Overdue colour in dark mode.** **Decided in PR D:** `#ff8a8a` on the dark card `#1b2230` (about 7:1), with `#b00020` in light mode, plus the badge and border (§10, §20).
12. **Q12: Pages source switch.** This needs an admin (Mohanakanna), timed per §13. The deploy AC can't be verified until it's done.

## 18. Acceptance-criteria traceability

| # | Criterion (from #19) | Design sections | Verified by |
|---|---|---|---|
| P1 | Add a task with title, owner and due date | §4 AddTaskForm, §5, §6.1 | RTL + e2e |
| P2 | Mark a task as done | §4 DoneCheckbox, §5 | RTL + e2e |
| P3 | Delete a task | §4 DeleteButton, §5, §10 exit animation | RTL + e2e |
| P4 | Persisted in localStorage, survives refresh | §5, §6 | unit (storage) + e2e reload |
| P5 | Page title "iOPEX Task Tracker" | §3 layout metadata, §4 | e2e `toHaveTitle` |
| P6 | Existing `iopexTaskTracker.v1` data still loads | §6.2, §6.3 | e2e seeded with a v0.1.0 payload, plus unit tests |
| D1 | Tasks shown as cards | §10 | visual check + RTL structure |
| D2 | Dark mode supported | §10, §11 | e2e with `colorScheme: 'dark'` and the toggle, persisted across reload |
| D3 | Works at 360px | §10, §11 | e2e viewport 360×640, no horizontal scroll |
| D4 | UI uses animations | §10 | e2e checks computed transition durations > 0, and 0 under reduced motion |
| D5 | Accessible | §11 | axe zero violations (both themes) + manual SR pass |
| E1 | Tests run in CI | §12, §13 `ci.yml` | CI checks on the PR |
| E2 | Actions deploy of the static export with basePath `/grok_bot_testing` | §3, §13 `deploy.yml` | Deployment run + smoke test (after the admin setting, Q12) |
| #6.1 | Not done and due before today → red | §7 | unit `isOverdue`, RTL class/badge, e2e with a fixed clock |
| #6.2 | Not done and due today or later → not red | §7 | same |
| #6.3 | Done and past due → not red | §7 | same |
| #7.1 | Filter control with All, Open, Done | §8 | RTL |
| #7.2 | All selected on load, every task shown | §5, §8 | RTL + e2e reload |
| #7.3 | Open → only not-done tasks | §8 | unit + RTL |
| #7.4 | Done → only done tasks | §8 | unit + RTL |
| #7.5 | All → every task again | §8 | RTL |
| #16.1 | A failed save tells SR users the task wasn't saved, not only "Task added" | §5, §9 | RTL with a throwing storage asserts the live text; e2e with quota stub |
| #16.2 | Storage notice announced through a live region | §9, §11 | RTL asserts `role="status"` and the text change; axe |

## 19. Task breakdown and build order (for Developer)

Sizes: S ≤ ½ day, M ≈ 1 day, L ≈ 2 days.

| Order | Task | Size | Covers | Depends on |
|---|---|---|---|---|
| T1 | Scaffold Next 16 + TS 6 + ESLint 9.39.5 at the repo root. `next.config.ts` (export, basePath, trailingSlash). Layout with title and lang. Add `ci.yml` (lint, typecheck, test, build) alongside `test.yml`. `test.yml` stays until PR E so the live v0.1.0 tests keep running. The v0.1.0 step in `ci.yml` is `node --test "test/**/*.js"` (§20). | M | P5, E1 (partial) | — |
| T2 | `lib/domain.ts`, `lib/ids.ts`, `lib/storage.ts`: port the v0.1.0 logic and **port all 48 `node:test` cases to Vitest** with injected storage | L | P4, P6 | T1 |
| T3 | Storage changes from §6.3/§6.4: unsupported/dropped backups, truncation, cross-tab guard. Unit tests. Q2 and Q3 are decided, so this implements the §6.4 defaults. | M | P6, #15 notes | T2 |
| T4 | `useTaskStore` + `TaskTrackerApp` + AddTaskForm + TaskList/TaskCard + Done/Delete + LiveAnnouncer + StorageNotice, with focus rules and the save-result announcements | L | P1–P4, #16.1–2 | T2 |
| T5 | Filters + counts + empty states | S | #7.1–5 | T4 |
| T6 | Overdue: `useToday`, the badge and styling | S | #6.1–3 | T4 |
| T7 | Visual design: tokens, cards, dark mode (`theme-init.js`, ThemeToggle), 360px layout, animations with reduced motion. axe, the 360px CI check and the meta CSP are T9, not this task (§20). | L | D1–D4 | T4 |
| T8 | Playwright suite against `out/` under `/grok_bot_testing/`: seeded v0.1.0 data, dark, reduced motion, quota failure. Added to `ci.yml`. axe and the 360px CI check are T9 (§20). | M | D5, E1, P6 | T5–T7 |
| T9 | `deploy.yml` (configure, upload, deploy pages). README rewrite (run, test, deploy, cutover), including that `tests/support/mount.ts` stays. axe, the 360px CI check, and the meta CSP, verified against `out/`. | S | E2 | T8 |
| T10 | Cutover with Mohanakanna: Pages source → GitHub Actions, dispatch the deploy, smoke test | S | E2 | T9 merged |

**Suggested PRs:**
- PR A: T1 + T2
- PR B: T3 + T4
- PR C: T5 + T6
- PR D: T7
- PR E: T8 + T9

Each PR targets `main`, lists the ACs it covers, and keeps CI green. The live site keeps serving v0.1.0 from branch mode until PR E and the T10 cutover. Two caveats:
- Until then, root `index.html` must remain. So the v0.1.0 files are deleted only in **PR E**, and Next writes to `out/`, so the two don't collide.
- In branch mode, the merged Next sources at the repo root are published as plain files too. This is harmless and contains no secrets.

Total is roughly 8–9 developer-days.

## 20. Implementation deviations (agreed)

### PR A (#21)

Developer raised these in PR A ([#21](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/21)), and Mohanakanna approved them. They set sequencing and pins for the build. The target behaviour in the sections above stays as written.

- `test.yml` stays alongside the new `ci.yml` until PR E, so the live v0.1.0 tests keep running.
- In PR A the ported domain functions keep in-place mutation, because the 48 ported tests assert it. They become immutable (return new arrays, per §5) in PR B together with `useTaskStore`.
- `tests/support/mount.ts` ports the v0.1.0 DOM controller. The Next page doesn't use it. It is kept, not removed in PR E, because `tests/unit/tracker.spec.ts` still runs the 48 ported DOM cases through it. The README records this.
- ESLint is pinned at 9.39.5, because the plugins in `eslint-config-next@16.5.1` only support ESLint 9.
- Vitest files are named `*.spec.ts`, because Node 22's `node --test` would also collect `*.test.ts`.
- CI runs `node --test "test/**/*.js"`, because `node --test test/` fails on Node 22/24 (it loads `test/` as a module).

### PR B (#22) / PR C (#24)

Mohanakanna approved these on 2026-12-08.

From PR C ([#24](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/24)):

- The segmented-control filter look, the dark-mode overdue colour and the overdue badge fade are deferred to PR D. PR C uses the v0.1.0 fieldset with 44px targets and a light `#b00020` overdue treatment.
- Focus after a toggle stays on the same checkbox. If that row drops out of the current filter, focus follows the delete order instead: the next visible checkbox, then the previous one, then the Title field.
- `#task-counts` is hidden while the loading placeholder shows, then appears, including when the list is empty.
- The counts line is pluralized, for example "1 task · 1 open · 0 done".

From PR B ([#22](https://github.com/Mohanakanna-iopex/grok_bot_testing/pull/22)), requested by Code Reviewer:

- A cross-tab conflict, or a failed read on load, blocks saving until the page is reloaded, not just for one action (§6.3, §6.4).

### PR D (#26)

Mohanakanna approved these on 2026-12-08.

- Light borders are darkened to reach 3:1 contrast. `--line` is `#6b7c8f` (v0.1.0's `#d5dde6` was about 1.4:1), and the notice border is `#8a5a12`. Overdue is `#b00020` in light mode and `#ff8a8a` on the dark card `#1b2230` (about 7:1).
- axe, the 360px CI check and the meta CSP land in PR E (T9), not PR D. The export keeps Next's inline flight scripts, which `script-src 'self' 'unsafe-inline'` allows. `theme-init.js` is loaded as an external `src`.
- The static HTML renders System as the pressed theme button. A saved Light or Dark choice still colours the page before paint, and the pressed state updates on hydration.
- The favicon from §3 was missing in PR D and is being added.

### PR E (#29)

Mohanakanna approved these on 2026-12-08.

- `tests/support/mount.ts` is kept, not removed in PR E, because `tests/unit/tracker.spec.ts` still runs the 48 ported DOM cases through it. The README records this.
- Next emits 8 same-origin assets before the meta CSP tag, so the meta policy doesn't cover them. This is documented and pinned by an e2e test. Together with `'unsafe-inline'`, this is a known CSP limitation (§14). A hash-based CSP that drops `'unsafe-inline'` is a recommended follow-up.
- Forced-colors support ([#31](https://github.com/Mohanakanna-iopex/grok_bot_testing/issues/31)) is added: `Highlight` / `HighlightText` states and a Playwright `forcedColors` check (§11).
