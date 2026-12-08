# Solution Design: iOPEX Task Tracker v1

| | |
|---|---|
| Status | **Draft – awaiting Mohanakanna's approval before development** |
| Repo | `Mohanakanna-iopex/grok_bot_testing` (default branch `main`; currently contains only `README.md`) |
| Issues | #1 scaffold + Pages, #2 add task, #3 mark done, #4 delete, #5 localStorage, #6 overdue in red, #7 filter |
| Author | Solution Architect (SDLC bot team, step 2) |
| Date | 2026-12-08 |

---

## 1. Overview and scope

A single static web page, **iOPEX Task Tracker**, where a team member can add tasks (title, owner, due date), mark them done, delete them, see overdue tasks in red and filter All / Open / Done. Tasks are saved in the browser's `localStorage`.

**In scope (v1)**
- Plain HTML, CSS and JavaScript only. No framework, no build step, no backend, no external dependencies (#1).
- `<title>` and visible `<h1>` exactly `iOPEX Task Tracker` (#1).
- Hosted on GitHub Pages from this repository (#1).
- Features in #2–#7.

**Out of scope (v1)**
- Sharing tasks between people or devices. Data lives only in the browser that created it (see Open question Q1).
- Editing an existing task, un-marking a task (see Q3), sorting options, search, user accounts, notifications.

## 2. Architecture and file layout

Pure client-side app. The browser loads three static files; all state is in memory plus `localStorage`.

```
/ (repo root, served by GitHub Pages from branch main, folder /)
├── index.html      # markup: header, add-task form, filter control, task list
├── styles.css      # layout, done style, overdue (red) style, focus styles
├── app.js          # all behaviour (storage, state, rendering, events)
├── README.md       # existing; add a short "how to run / Pages URL" section
└── docs/
    └── design/
        └── task-tracker-v1.md   # this document
```

**Why the repo root:** GitHub Pages "Deploy from a branch" supports only `/` (root) or `/docs`. `/docs` is already used for design documentation, so the app goes at the root of `main`. That way `https://mohanakanna-iopex.github.io/grok_bot_testing/` serves `index.html` directly with no build or Actions workflow. All asset paths must be **relative** (`styles.css`, `app.js`, not `/styles.css`) because the site is served from the `/grok_bot_testing/` sub-path.

`app.js` is loaded with `<script src="app.js" defer></script>` (a classic script, not an ES module, so the page also works when opened from `file://` during local testing).

## 3. Components / modules

`app.js` is one file, split into clearly separated sections (no globals beyond one IIFE or top-level `const`s):

| Section | Responsibility |
|---|---|
| **Storage** | `loadTasks()`, `saveTasks()`: read/write/validate the `localStorage` payload |
| **State** | `tasks` array (source of truth) and `currentFilter` (`'all' \| 'open' \| 'done'`) |
| **Domain** | `createTask()`, `addTask()`, `toggleDone()`, `deleteTask()`, `isOverdue()`, `filterTasks()`, `todayLocalISO()` – pure or near-pure functions |
| **View** | `render()`: rebuilds the list from state using DOM APIs (`createElement` / `textContent`) |
| **Controller** | Event wiring: form `submit`, filter `change`, delegated `click`/`change` on the list |

Data flow (one direction): **event → domain function mutates `tasks` → `saveTasks()` → `render()`**.

## 4. Data model

### 4.1 Task object

```js
{
  id: "k3x9f2a1-…",        // string, unique; crypto.randomUUID() with fallback
  title: "Prepare Q1 report", // string, trimmed, 1–200 chars
  owner: "Priya",          // string, trimmed, 1–100 chars (free text in v1)
  dueDate: "2026-12-15",   // string, "YYYY-MM-DD" (value of <input type="date">), no time, no zone
  done: false,             // boolean
  createdAt: 1796705976238 // number, ms since epoch (Date.now()); used for stable ordering
}
```

- **id strategy:** `crypto.randomUUID()` when available (all modern browsers in secure contexts; GitHub Pages is HTTPS). Fallback: `Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)`. IDs are never reused or shown to users.
- **Date format:** `dueDate` is stored exactly as the date input gives it (`YYYY-MM-DD`). It is **never** parsed with `new Date("YYYY-MM-DD")` for comparisons (that parses as UTC midnight and shifts the day in IST and other zones). Comparison is a string comparison against today's local date in the same format (see §7).
- **Display:** due date shown as stored (`YYYY-MM-DD`) in v1 to avoid locale ambiguity (see Q6).

### 4.2 localStorage

- **Key:** `iopexTaskTracker.v1`
- **Value:** JSON string of a versioned envelope:

```json
{ "version": 1, "tasks": [ /* Task objects */ ] }
```

- **Versioning:** if a future release changes the shape, it bumps `version` and adds a migration in `loadTasks()` (read old → transform → save new). v1 recognises only `version === 1`.

### 4.3 Missing or corrupt storage

`loadTasks()` never throws to the caller:

| Situation | Behaviour |
|---|---|
| Key absent | Return `[]` (first run). |
| `JSON.parse` fails, or envelope isn't an object, or `tasks` isn't an array | Copy the raw string to `iopexTaskTracker.v1.corrupt-<timestamp>` (best effort), log `console.warn`, return `[]`. Do not silently overwrite without keeping the backup. |
| Unknown `version` (e.g. newer) | Log warning, return `[]` **and do not save** until the user changes something, so a newer app's data isn't clobbered by just opening an old tab. |
| Individual task invalid (missing id/title/owner, bad dueDate format, non-boolean done) | Drop that task, keep the rest, `console.warn`. |
| `localStorage` unavailable (private mode, disabled, quota) | App works in memory for the session; show a small non-blocking notice "Tasks can't be saved in this browser." `saveTasks()` catches and reports the error. |

## 5. Internal function contracts

There's no API; these are the contracts developers and QA can rely on. "Mutating" functions change `tasks`, then the controller calls `saveTasks()` and `render()`.

| Function | Signature | Contract |
|---|---|---|
| `loadTasks` | `() → Task[]` | Reads `iopexTaskTracker.v1`, validates per §4.3. Never throws. |
| `saveTasks` | `(tasks: Task[]) → boolean` | Writes `{version:1,tasks}`. Returns `false` (and shows the storage notice) on failure. Never throws. |
| `validateTaskInput` | `({title, owner, dueDate}) → {ok: boolean, errors: {field: message}}` | Applies §8 rules after trimming. Pure. |
| `createTask` | `({title, owner, dueDate}) → Task` | Assumes valid input; returns a new task with `id`, `done:false`, `createdAt`. Pure apart from id/time. |
| `addTask` | `(input) → Task \| null` | Validates; on success appends to `tasks` and returns the task; on failure returns `null` and adds nothing (#2 AC3). |
| `toggleDone` | `(id: string, done?: boolean) → boolean` | Sets `done` to the given value (or flips it). Returns `false` if id isn't found. |
| `deleteTask` | `(id: string) → boolean` | Removes the task with that id. Returns `false` if not found. |
| `todayLocalISO` | `(now = new Date()) → "YYYY-MM-DD"` | Built from `getFullYear()/getMonth()+1/getDate()` (local time, zero-padded). Pure given `now`. |
| `isOverdue` | `(task: Task, today = todayLocalISO()) → boolean` | `!task.done && task.dueDate < today`. Pure. |
| `filterTasks` | `(tasks, filter: 'all'\|'open'\|'done') → Task[]` | `all` → all; `open` → `!done`; `done` → `done`. Unknown filter → treat as `all`. Pure. |
| `render` | `() → void` | Clears and rebuilds `#task-list` from `filterTasks(tasks, currentFilter)`; updates the empty-state message and counts. Uses only `textContent` for user data. |

Pure functions (`validateTaskInput`, `todayLocalISO`, `isOverdue`, `filterTasks`) take their inputs as parameters so QA can test them from the browser console without touching the DOM. For that, `app.js` exposes them read-only as `window.TaskTracker = { … }` (no other globals).

## 6. UI behaviour per issue

Page structure (`index.html`):

```
<header><h1>iOPEX Task Tracker</h1></header>
<main>
  <form id="task-form">  Title | Owner | Due date | [Add task]
  <fieldset id="filter"> (•) All  ( ) Open  ( ) Done </fieldset>
  <p id="storage-notice" hidden>
  <ul id="task-list"> … <li class="task [is-done] [is-overdue]"> … </ul>
  <p id="empty-state">No tasks yet.</p>
</main>
```

### #1 Page scaffold + GitHub Pages
- `index.html` with `<!doctype html>`, `<html lang="en">`, `<meta charset="utf-8">`, `<meta name="viewport" content="width=device-width, initial-scale=1">`, `<title>iOPEX Task Tracker</title>`, `<h1>iOPEX Task Tracker</h1>`, relative links to `styles.css` and `app.js`.
- AC mapping: plain HTML/CSS/JS ✔; exact `<title>` ✔; exact `<h1>` ✔; Pages enabled + URL loads → **manual step by Mohanakanna** (§11).

### #2 Add task (title, owner, due date)
- Form with three labelled inputs: `Title` (`type="text"`, `required`, `maxlength=200`), `Owner` (`type="text"`, `required`, `maxlength=100`), `Due date` (`type="date"`, `required`), and an "Add task" submit button.
- On submit: `preventDefault()`; run `validateTaskInput` (trimmed values, so whitespace-only counts as empty). If invalid: add nothing, mark invalid fields with `aria-invalid="true"`, show an inline message next to each field, focus the first invalid field. If valid: `addTask` → `saveTasks` → `render` → reset the form and return focus to Title.
- The native `required` attributes give a first line of defence; JS validation is the source of truth (covers whitespace-only input, which native `required` lets through).
- New task row shows title, owner and due date (AC4).
- **Position of new tasks:** list order is by `createdAt` ascending (oldest first, newest at the bottom); see Q4.

### #3 Mark done
- Each row has a checkbox `<input type="checkbox">` labelled "Mark "<title>" as done" (visually: "Done").
- Checking it: `toggleDone(id, true)` → save → render. Row gets class `is-done`: strikethrough title, muted colour, and the checkbox is checked, so it's distinct without relying on colour alone (AC3).
- Unchecking sets it back to open (v1 allows undo; see Q3).

### #4 Delete
- Each row has a "Delete" `<button type="button">` with `aria-label="Delete task <title>"`.
- Click: `deleteTask(id)` → `saveTasks` → `render`. Task disappears from the list and from storage, so it doesn't return after refresh (AC2, AC3).
- **No confirmation dialog in v1** (none is in the ACs; see Q2). After deleting, focus moves to the next row's delete button, or the Title field if the list is empty.

### #5 Persist in localStorage
- `tasks = loadTasks()` on `DOMContentLoaded`, then `render()`.
- Every mutation (add, toggle, delete) calls `saveTasks()` synchronously before `render()`.
- AC mapping: added task survives refresh with same title/owner/due date ✔; done state survives ✔; deleted task stays gone ✔.
- Filter selection is **not** persisted (it resets to All on load, required by #7 AC2).

### #6 Overdue in red
- During render each row gets class `is-overdue` when `isOverdue(task)` is true.
- `.is-overdue` sets the row text (title and due date) to red (`#b00020`, contrast ≥ 4.5:1 on white) and also adds a visible text badge "Overdue" so it isn't colour-only (accessibility).
- Due today → not red. Done → never red, even if past due (AC1–AC3).
- "Today" is evaluated at each render. If the page stays open past midnight, the next render (any user action) updates it. Optional nice-to-have: re-render on `visibilitychange` when the tab becomes visible.

### #7 Filter All / Open / Done
- A `<fieldset>` with `<legend>Show</legend>` and three radio buttons (`name="filter"`, values `all`/`open`/`done`). `all` is `checked` in the HTML, so it's selected on load (AC2).
- On `change`: set `currentFilter`, `render()`. Filtering is a view concern only; it never changes stored data.
- If the current filter hides a newly added task (e.g. adding while "Done" is selected), the task is saved but not shown; the counts line ("3 tasks · 1 open · 2 done") makes this visible. See Q5.
- Empty state text adapts: "No tasks yet." / "No open tasks." / "No done tasks."

## 7. Overdue definition

A task is **overdue** if and only if:

```
task.done === false  AND  task.dueDate < todayLocalISO()
```

where `todayLocalISO()` is the current date **in the user's browser local time zone**, formatted `YYYY-MM-DD`. Because both sides use `YYYY-MM-DD`, string comparison equals date comparison. No time-of-day: a task due today is not overdue at any time today.

## 8. Validation rules

| Field | Rule | Error message |
|---|---|---|
| Title | Required; trimmed length 1–200 | "Enter a title." |
| Owner | Required; trimmed length 1–100; free text | "Enter an owner." |
| Due date | Required; must match `^\d{4}-\d{2}-\d{2}$` and be a real calendar date | "Choose a due date." |

- Values are trimmed before validating and before saving.
- Past due dates **are allowed** (the ACs don't forbid them, and #6 needs them to exist); such tasks show as overdue immediately. See Q7.
- Duplicate titles are allowed.

## 9. Security

- **XSS:** all user-entered data (title, owner, due date) is written to the DOM with `textContent` or `setAttribute` only. **`innerHTML`, `insertAdjacentHTML`, `document.write` and `eval` must not be used** with any user or storage data. Data read back from `localStorage` is treated as untrusted too (it could have been edited by hand).
- Optional hardening: a `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'">` in `index.html` (no inline scripts or styles are needed).
- **No secrets:** the app has no keys, tokens or config. Nothing secret may be committed.
- **Data stays in the browser:** no network requests except loading the three static files. Note for users: anyone using the same browser profile can see the tasks; clearing site data deletes them.
- Public repo: Mohanakanna is making the repo public for Pages, so nothing confidential should go into code, docs or example data.

## 10. Non-functional requirements

- **Browsers:** current versions of Chrome, Edge, Firefox and Safari (desktop and mobile). No IE.
- **Accessibility basics:** semantic HTML (`header`, `main`, `form`, `fieldset`/`legend`, `ul`/`li`); every input has a visible `<label>`; all controls reachable and usable by keyboard; visible focus outline; done and overdue states not conveyed by colour alone; inline errors linked via `aria-describedby`; a polite `aria-live` region announces "Task added" / "Task deleted"; colour contrast ≥ 4.5:1.
- **Responsive:** usable at 360 px wide; form fields stack on narrow screens.
- **Performance:** a few hundred tasks. Full re-render via a `DocumentFragment` on each change is well under 16 ms at that size; no virtualisation needed. localStorage use is ~100–200 bytes per task, far below the ~5 MB limit.
- **No external dependencies:** no CDN fonts, scripts or CSS; works offline after first load.
- **Code style:** `'use strict'`, `const`/`let`, small functions, comments only where intent isn't obvious.

## 11. GitHub Pages deployment notes

Manual steps (our GitHub access can't change repo settings; **Mohanakanna** does these):
1. Repo → Settings → General → change visibility to **Public** (Pages on a private repo needs a paid plan).
2. Settings → Pages → Source: **Deploy from a branch** → Branch: `main`, folder: `/ (root)` → Save.
3. After the first deploy (usually 1–2 minutes), the site is at `https://mohanakanna-iopex.github.io/grok_bot_testing/`. The URL is shown on the Pages settings screen. Add it to `README.md` and the repo "About" website field.

Notes:
- No GitHub Actions workflow and no `.nojekyll` file are required (the site has no files or folders starting with `_`). Jekyll will also render `README.md`/`docs/*.md` as pages; that's harmless. Add an empty `.nojekyll` if we want to skip Jekyll processing entirely.
- Every merge to `main` redeploys automatically.
- Relative asset paths are required (sub-path hosting).
- Moving to a custom domain later doesn't change the code.

## 12. Test approach (for QA)

**Manual acceptance tests** (one checklist per issue, mapped 1:1 to the ACs), run on Chrome + Firefox (desktop) and one mobile browser, against both `file://`/local server and the live Pages URL:

| Issue | Key checks |
|---|---|
| #1 | Tab title and `<h1>` exactly `iOPEX Task Tracker`; view-source shows no framework/CDN; Pages URL loads with styles and script (no 404s in DevTools Network). |
| #2 | Submit with each field empty in turn, and with whitespace-only Title/Owner → nothing added, error shown; all filled → row shows title, owner, due date; form resets. |
| #3 | Check "Done" → row styled done (strikethrough + checked); visibly different from open rows. |
| #4 | Delete → row gone; refresh → still gone; delete the only task → empty state shown. |
| #5 | Add 3, mark 1 done, delete 1, refresh → exactly 2 remain with same data and done state. |
| #6 | Tasks due yesterday (open) → red + "Overdue"; due today (open) → not red; due tomorrow → not red; due yesterday + done → not red. Repeat with OS time zone set to e.g. Asia/Kolkata and America/Los_Angeles (catches UTC parsing bugs). |
| #7 | On load All selected, all shown; Open → only not-done; Done → only done; All → all again; reload → back to All. |

**Edge/robustness tests**
- XSS: Title `<img src=x onerror=alert(1)>` and Owner `<script>alert(1)</script>` → shown as literal text, no alert.
- Corrupt storage: in DevTools set `localStorage['iopexTaskTracker.v1'] = '{bad'` → page loads empty without errors; backup key created.
- Storage blocked (Safari private mode / disabled cookies) → app usable, notice shown.
- Keyboard-only: add, mark done, delete, change filter without a mouse.
- 300 tasks (seed via console) → interactions remain instant.

**Unit-level checks (no tooling):** pure functions are exposed on `window.TaskTracker`. QA/dev can run a small `tests.html` (optional, not linked from the page) that calls `isOverdue`, `filterTasks`, `validateTaskInput`, `todayLocalISO` with fixed inputs and prints pass/fail. No test framework or build step.

## 13. Task breakdown and implementation order

Dependencies: **#1 first**; **#5 built alongside #2** (storage layer is needed for the first real add); #3 and #4 depend on #2/#5; #6 and #7 depend on the list rendering.

| Order | Issue | Tasks | Est. |
|---|---|---|---|
| 1 | **#1** Scaffold + Pages | `index.html` (title, h1, landmarks, form/filter/list containers), `styles.css` base, empty `app.js` with `'use strict'` + section skeleton; README "Run locally / Live URL"; Mohanakanna enables Pages (§11); verify live URL. | 0.5 d |
| 2 | **#5** Persistence (with #2) | Storage key + envelope, `loadTasks`/`saveTasks` with corrupt/missing/unavailable handling, storage notice. | 0.5 d |
| 2 | **#2** Add task | Form markup + labels, `validateTaskInput`, `createTask`/`addTask`, inline errors, `render()` basic row (title, owner, due date), empty state, aria-live. | 0.5 d |
| 3 | **#3** Mark done | Checkbox per row, `toggleDone`, `.is-done` styles. | 0.25 d |
| 3 | **#4** Delete | Delete button per row, `deleteTask`, focus management. | 0.25 d |
| 4 | **#6** Overdue | `todayLocalISO`, `isOverdue`, `.is-overdue` + "Overdue" badge, optional `visibilitychange` re-render. | 0.25 d |
| 4 | **#7** Filter | Radio group, `currentFilter`, `filterTasks`, filter-aware empty state, counts line. | 0.25 d |
| 5 | All | Cross-browser + a11y pass, XSS/corrupt-storage checks, optional `tests.html`. | 0.5 d |

Suggested PR plan: PR A = #1; PR B = #5 + #2; PR C = #3 + #4; PR D = #6 + #7. Each PR lists the ACs it satisfies.

## 14. Open questions / requirement gaps

Defaults below are what this design assumes unless Mohanakanna decides otherwise.

1. **Q1 – "Team" tracker vs per-browser storage.** The story says "track the team's tasks", but localStorage means each person sees only the tasks added in their own browser; nothing is shared. *Default:* accept for v1 (as specified in #5); shared storage would need a backend and is out of scope. Please confirm this is understood.
2. **Q2 – Delete confirmation.** #4 doesn't mention confirming or undoing a delete. *Default:* delete immediately, no confirm.
3. **Q3 – Un-marking done.** #3 only covers open → done. *Default:* the checkbox can be unchecked to reopen a task.
4. **Q4 – Sort order.** Not specified anywhere. *Default:* order added (oldest first). Alternatives: by due date ascending, or open tasks before done.
5. **Q5 – Filter persistence and add-while-filtered.** #7 requires All on load, so the filter isn't persisted across reloads. Not specified: what happens if a task is added while "Done" is selected (it won't be visible). *Default:* keep the filter; counts line shows the task exists. Alternative: switch back to All after adding.
6. **Q6 – Due date display format.** Not specified. *Default:* `YYYY-MM-DD`. Alternative: localised (e.g. `15 Dec 2026`).
7. **Q7 – Past due dates when adding.** Not specified whether a due date in the past is allowed. *Default:* allowed (shown as overdue immediately).
8. **Q8 – Owner field.** Free text or a fixed team list? *Default:* free text, max 100 chars. Field length limits (200/100) are also design assumptions, not in the ACs.
9. **Q9 – What exactly turns red (#6).** "Shown in red" could mean the whole row, the text, or just the date. *Default:* title and due date text in red plus an "Overdue" badge.
10. **Q10 – Editing tasks.** No issue covers editing title/owner/date. *Default:* out of scope for v1.
11. **Q11 – GitHub Pages acceptance (#1 AC4–AC5).** These depend on repo settings our bots can't change; #1 can't be fully closed until Mohanakanna makes the repo public and enables Pages (§11).
12. **Q12 – Time zone for "today".** #6 says "before today" without saying whose today. *Default:* the viewing browser's local date.
