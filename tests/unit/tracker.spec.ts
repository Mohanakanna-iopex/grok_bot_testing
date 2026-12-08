// Port of test/tracker.test.js. Assertions keep the v0.1.0 cases.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, vi } from 'vitest';

import {
  addTask,
  applyAddSubmission,
  createTask,
  deleteTask,
  emptyStateMessage,
  filterTasks,
  isOverdue,
  todayLocalISO,
  toggleDone,
  validateTaskInput,
  type Task,
} from '../../lib/domain';
import type { StorageLike } from '../../lib/storage';
import {
  STORAGE_KEY,
  corruptBackupKey,
  loadTasks,
  parseStoredEnvelope,
  readStoredState,
  saveTasks,
} from '../../lib/storage';
import {
  mount,
  type MountChild,
  type MountDocument,
  type MountElement,
  type MountEvent,
  type MountListener,
} from '../support/mount';

const tracker = {
  STORAGE_KEY,
  todayLocalISO,
  isOverdue,
  filterTasks,
  validateTaskInput,
  createTask,
  addTask,
  applyAddSubmission,
  toggleDone,
  deleteTask,
  emptyStateMessage,
  parseStoredEnvelope,
  corruptBackupKey,
  readStoredState,
  loadTasks,
  saveTasks,
  mount,
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function readSourceTree(dir: string) {
  const full = path.join(root, dir);
  const parts: string[] = [];
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const child = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(child);
      } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
        parts.push(fs.readFileSync(child, 'utf8'));
      }
    }
  };
  walk(full);
  return parts.join('\n');
}

const nextSource = [
  readSourceTree('app'),
  readSourceTree('components'),
  readSourceTree('hooks'),
  readSourceTree('lib'),
  fs.readFileSync(path.join(root, 'next.config.ts'), 'utf8'),
].join('\n');

function task(overrides: Partial<Task> = {}): Task {
  return Object.assign(
    {
      id: 't1',
      title: 'Prepare Q1 report',
      owner: 'Priya',
      dueDate: '2026-12-15',
      done: false,
      createdAt: 1000,
    },
    overrides,
  );
}

type MemoryStore = StorageLike & {
  data: Record<string, string>;
  length: number;
  key: (index: number) => string | null;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

function memoryStorage(initial?: Record<string, string>): MemoryStore {
  const data = Object.assign({}, initial);
  return {
    data,
    get length() {
      return Object.keys(data).length;
    },
    key(index) {
      const keys = Object.keys(data);
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

test('page scaffold matches the GitHub Pages shell', () => {
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<title>iOPEX Task Tracker<\/title>/);
  assert.match(html, /<h1>iOPEX Task Tracker<\/h1>/);
  assert.match(html, /<link rel="stylesheet" href="styles\.css">/);
  assert.match(html, /<script src="app\.js" defer><\/script>/);
  assert.doesNotMatch(html, /https?:\/\//);
  assert.doesNotMatch(html, /src="\/|href="\//);
  assert.match(html, /id="task-form"/);
  assert.match(html, /id="filter"/);
  assert.match(html, /id="task-list"/);
  assert.match(html, /id="empty-state"/);
  assert.match(html, /maxlength="200"/);
  assert.match(html, /maxlength="100"/);
  assert.match(html, /value="all" checked/);

  const layout = fs.readFileSync(path.join(root, 'app/layout.tsx'), 'utf8');
  const page = fs.readFileSync(path.join(root, 'app/page.tsx'), 'utf8');
  const nextConfig = fs.readFileSync(path.join(root, 'next.config.ts'), 'utf8');
  assert.match(layout, /lang="en"/);
  assert.match(layout, /title: 'iOPEX Task Tracker'/);
  assert.match(page, /<h1>iOPEX Task Tracker<\/h1>/);
  assert.match(nextConfig, /output: 'export'/);
  assert.match(nextConfig, /\/grok_bot_testing/);
  assert.match(nextConfig, /trailingSlash: true/);
});

test('user data is not written with HTML injection sinks', () => {
  for (const source of [html, css, appSource]) {
    assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|document\.write|\beval\s*\(/);
  }
  assert.doesNotMatch(appSource, /new Date\(\s*(task\.dueDate|value|input\.dueDate|['"])/);
  assert.match(appSource, /getFullYear\(\)/);
  assert.match(appSource, /'use strict'/);
  assert.doesNotMatch(nextSource, /innerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|dangerouslySetInnerHTML|new Function/);
  assert.doesNotMatch(nextSource, /new Date\(\s*(task\.dueDate|value|input\.dueDate|['"])/);
  const themeInit = fs.readFileSync(path.join(root, 'public/theme-init.js'), 'utf8');
  assert.doesNotMatch(themeInit, /innerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|dangerouslySetInnerHTML|new Function/);
  assert.match(fs.readFileSync(path.join(root, 'lib/domain.ts'), 'utf8'), /getFullYear\(\)/);
});

test('todayLocalISO formats the local calendar date', () => {
  assert.equal(tracker.todayLocalISO(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
  assert.equal(tracker.todayLocalISO(new Date(2026, 11, 8, 23, 30)), '2026-12-08');
});

test('isOverdue compares YYYY-MM-DD strings and ignores done tasks', () => {
  const today = '2026-12-08';
  assert.equal(tracker.isOverdue(task({ dueDate: '2026-12-07' }), today), true);
  assert.equal(tracker.isOverdue(task({ dueDate: '2026-12-08' }), today), false);
  assert.equal(tracker.isOverdue(task({ dueDate: '2026-12-09' }), today), false);
  assert.equal(tracker.isOverdue(task({ dueDate: '2026-12-07', done: true }), today), false);
});

test('isOverdue defaults today to the local calendar date', () => {
  const today = tracker.todayLocalISO();
  assert.equal(tracker.isOverdue(task({ dueDate: today })), false);
  assert.equal(tracker.isOverdue(task({ dueDate: today }), undefined), false);
  assert.equal(tracker.isOverdue(task({ dueDate: '1900-01-01' })), true);
  assert.equal(tracker.isOverdue(task({ dueDate: '2999-12-31' })), false);
  assert.equal(tracker.isOverdue(task({ dueDate: '1900-01-01', done: true })), false);
});

test('filterTasks keeps insertion order and treats unknown filters as all', () => {
  const tasks = [
    task({ id: 'a', done: false }),
    task({ id: 'b', done: true }),
    task({ id: 'c', done: false }),
  ];
  assert.deepEqual(tracker.filterTasks(tasks, 'all').map((item: Task) => item.id), ['a', 'b', 'c']);
  assert.deepEqual(tracker.filterTasks(tasks, 'open').map((item: Task) => item.id), ['a', 'c']);
  assert.deepEqual(tracker.filterTasks(tasks, 'done').map((item: Task) => item.id), ['b']);
  assert.deepEqual(tracker.filterTasks(tasks, 'nope').map((item: Task) => item.id), ['a', 'b', 'c']);
  assert.notEqual(tracker.filterTasks(tasks, 'all'), tasks);
});

test('validateTaskInput trims text and checks a real due date', () => {
  assert.deepEqual(
    tracker.validateTaskInput({ title: '  Report  ', owner: '  Priya  ', dueDate: '2026-12-15' }),
    { ok: true, errors: {} },
  );
  assert.equal(tracker.validateTaskInput({ title: '   ', owner: 'Priya', dueDate: '2026-12-15' }).errors.title, 'Enter a title.');
  assert.equal(tracker.validateTaskInput({ title: 'Report', owner: ' ', dueDate: '2026-12-15' }).errors.owner, 'Enter an owner.');
  assert.equal(tracker.validateTaskInput({ title: 'Report', owner: 'Priya', dueDate: '' }).errors.dueDate, 'Choose a due date.');
  assert.equal(tracker.validateTaskInput({ title: 'Report', owner: 'Priya', dueDate: '2026-02-31' }).ok, false);
  assert.equal(tracker.validateTaskInput({ title: 'Report', owner: 'Priya', dueDate: '2023-02-29' }).ok, false);
  assert.equal(tracker.validateTaskInput({ title: 'Report', owner: 'Priya', dueDate: '2024-02-29' }).ok, true);
  assert.equal(tracker.validateTaskInput({ title: 'Report', owner: 'Priya', dueDate: '2020-01-01' }).ok, true);
  assert.equal(tracker.validateTaskInput({ title: 'x'.repeat(200), owner: 'y'.repeat(100), dueDate: '2026-12-15' }).ok, true);
  assert.equal(tracker.validateTaskInput({ title: ' ' + 'x'.repeat(200), owner: 'Priya', dueDate: '2026-12-15' }).ok, true);
  const longTitle = tracker.validateTaskInput({ title: 'x'.repeat(201), owner: 'Priya', dueDate: '2026-12-15' });
  assert.equal(longTitle.ok, false);
  assert.equal(longTitle.errors.title, 'Title must be 200 characters or fewer.');
  assert.equal(longTitle.errors.owner, undefined);
  const longOwner = tracker.validateTaskInput({ title: 'Report', owner: 'y'.repeat(101), dueDate: '2026-12-15' });
  assert.equal(longOwner.ok, false);
  assert.equal(longOwner.errors.owner, 'Owner must be 100 characters or fewer.');
  assert.equal(tracker.validateTaskInput(null).ok, false);
});

test('validateTaskInput rejects non-string title, owner, and due date', () => {
  const result = tracker.validateTaskInput({ title: 12, owner: { name: 'Priya' }, dueDate: 20261215 });
  assert.equal(result.ok, false);
  assert.equal(result.errors.title, 'Enter a title.');
  assert.equal(result.errors.owner, 'Enter an owner.');
  assert.equal(result.errors.dueDate, 'Choose a due date.');
  assert.equal(tracker.validateTaskInput({ title: null, owner: 'Priya', dueDate: '2026-12-15' }).errors.title, 'Enter a title.');
  assert.equal(tracker.validateTaskInput({ title: 'Report', owner: undefined, dueDate: '2026-12-15' }).errors.owner, 'Enter an owner.');
  assert.equal(
    tracker.validateTaskInput({ title: 'Report', owner: 'Priya', dueDate: new Date(2026, 11, 15) }).errors.dueDate,
    'Choose a due date.',
  );
  assert.equal(tracker.validateTaskInput({ title: ['Report'], owner: 'Priya', dueDate: '2026-12-15' }).errors.title, 'Enter a title.');
});

test('createTask and addTask append a trimmed open task or leave the list unchanged', () => {
  const tasks: Task[] = [];
  const created = tracker.addTask(tasks, { title: '  File taxes  ', owner: '  Amir  ', dueDate: '2026-04-01' }, {
    id: 'fixed-id',
    now: 1796705976238,
  });
  assert.ok(created.task);
  assert.equal(created.task.title, 'File taxes');
  assert.equal(created.task.owner, 'Amir');
  assert.equal(created.task.dueDate, '2026-04-01');
  assert.equal(created.task.done, false);
  assert.equal(created.task.id, 'fixed-id');
  assert.equal(created.task.createdAt, 1796705976238);
  assert.equal(tasks.length, 0);
  assert.equal(created.tasks.length, 1);
  assert.equal(created.tasks[0], created.task);
  assert.notEqual(created.tasks, tasks);

  const rejected = tracker.addTask(created.tasks, { title: '   ', owner: 'Amir', dueDate: '2026-04-01' });
  assert.equal(rejected.task, null);
  assert.equal(rejected.tasks.length, 1);
  assert.equal(created.tasks.length, 1);
  assert.equal(created.tasks[0].title, 'File taxes');
});

test('toggleDone flips or sets done, and deleteTask removes by id', () => {
  const tasks = [task({ id: 'a' }), task({ id: 'b', done: true })];
  const missing = tracker.toggleDone(tasks, 'missing', true);
  assert.equal(missing.changed, false);
  assert.equal(tasks[0].done, false);
  assert.equal(missing.tasks[0], tasks[0]);

  const marked = tracker.toggleDone(tasks, 'a', true);
  assert.equal(marked.changed, true);
  assert.equal(marked.tasks[0].done, true);
  assert.notEqual(marked.tasks[0], tasks[0]);
  assert.equal(marked.tasks[1], tasks[1]);
  assert.equal(tasks[0].done, false);

  const reopened = tracker.toggleDone(marked.tasks, 'a');
  assert.equal(reopened.changed, true);
  assert.equal(reopened.tasks[0].done, false);

  const stillThere = tracker.deleteTask(reopened.tasks, 'missing');
  assert.equal(stillThere.removed, false);
  assert.deepEqual(stillThere.tasks.map((item: Task) => item.id), ['a', 'b']);

  const removed = tracker.deleteTask(reopened.tasks, 'a');
  assert.equal(removed.removed, true);
  assert.deepEqual(removed.tasks.map((item: Task) => item.id), ['b']);
  assert.equal(removed.tasks[0], reopened.tasks[1]);
  assert.deepEqual(reopened.tasks.map((item: Task) => item.id), ['a', 'b']);
});

test('deleteTask removes by id, ignores an unknown id, and keeps insertion order', () => {
  const first = task({ id: 'a', title: 'First', createdAt: 1 });
  const second = task({ id: 'b', title: 'Second', createdAt: 2 });
  const third = task({ id: 'c', title: 'Third', createdAt: 3 });
  const tasks = [first, second, third];

  const missing = tracker.deleteTask(tasks, 'missing');
  assert.equal(missing.removed, false);
  assert.deepEqual(tasks.map((item: Task) => item.id), ['a', 'b', 'c']);
  assert.deepEqual(missing.tasks.map((item: Task) => item.id), ['a', 'b', 'c']);
  assert.equal(missing.tasks[0], first);
  assert.equal(missing.tasks[1], second);
  assert.equal(missing.tasks[2], third);

  const removedMiddle = tracker.deleteTask(tasks, 'b');
  assert.equal(removedMiddle.removed, true);
  assert.deepEqual(removedMiddle.tasks.map((item: Task) => item.id), ['a', 'c']);
  assert.equal(removedMiddle.tasks[0], first);
  assert.equal(removedMiddle.tasks[1], third);
  assert.equal(first.title, 'First');
  assert.equal(third.title, 'Third');
  assert.equal(first.createdAt, 1);
  assert.equal(third.createdAt, 3);
  assert.deepEqual(tasks.map((item: Task) => item.id), ['a', 'b', 'c']);

  const again = tracker.deleteTask(removedMiddle.tasks, 'b');
  assert.equal(again.removed, false);
  assert.deepEqual(again.tasks.map((item: Task) => item.id), ['a', 'c']);

  const removedLast = tracker.deleteTask(removedMiddle.tasks, 'c');
  assert.equal(removedLast.removed, true);
  assert.deepEqual(removedLast.tasks.map((item: Task) => item.id), ['a']);
  const removedFirst = tracker.deleteTask(removedLast.tasks, 'a');
  assert.equal(removedFirst.removed, true);
  assert.deepEqual(removedFirst.tasks, []);
  assert.equal(tracker.deleteTask(removedFirst.tasks, 'a').removed, false);
  assert.equal(tracker.deleteTask(null, 'a').removed, false);
  assert.equal(tracker.deleteTask(undefined, 'c').removed, false);
});

test('empty state copy follows the active filter', () => {
  const tasks = [task({ done: true })];
  assert.equal(tracker.emptyStateMessage('all', []), 'No tasks yet.');
  assert.equal(tracker.emptyStateMessage('open', []), 'No open tasks.');
  assert.equal(tracker.emptyStateMessage('done', []), 'No done tasks.');
  assert.equal(tracker.emptyStateMessage('open', tasks), 'No open tasks.');
  assert.equal(tracker.emptyStateMessage('done', tasks), '');
});

test('storage round-trips the versioned envelope', () => {
  const store = memoryStorage();
  const tasks = [task()];
  assert.equal(tracker.saveTasks(tasks, store), true);
  assert.deepEqual(JSON.parse(store.data[tracker.STORAGE_KEY]), {
    version: 1,
    tasks,
  });
  assert.deepEqual(tracker.loadTasks(store), tasks);
});

test('loadTasks returns an empty list when storage is missing or blocked', () => {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  const globalRecord = globalThis as { localStorage?: Storage };
  const previous = globalRecord.localStorage;
  delete globalRecord.localStorage;
  try {
    assert.deepEqual(tracker.loadTasks(memoryStorage()), []);
    assert.deepEqual(tracker.loadTasks({ getItem() { throw new Error('blocked'); } }), []);
    assert.equal(tracker.saveTasks([task()], { setItem() { throw new Error('quota'); } }), false);
    assert.equal(tracker.saveTasks([task()]), false);
    assert.equal(tracker.saveTasks([task()], {}), false);
    assert.equal(tracker.readStoredState().available, false);
    assert.equal(tracker.readStoredState().persist, false);
  } finally {
    console.warn = original;
    if (previous === undefined) {
      delete globalRecord.localStorage;
    } else {
      globalRecord.localStorage = previous;
    }
  }
  assert.ok(warnings.length >= 4);
});

function corruptKeys(store: MemoryStore) {
  return Object.keys(store.data).filter((key) => key.startsWith(tracker.STORAGE_KEY + '.corrupt-'));
}

test('corruptBackupKey builds the timestamped backup id', () => {
  assert.equal(tracker.corruptBackupKey(1000), 'iopexTaskTracker.v1.corrupt-1000');
  assert.equal(tracker.corruptBackupKey('1004'), tracker.STORAGE_KEY + '.corrupt-1004');
});

test('corrupt storage is backed up once and invalid tasks are dropped', () => {
  const store = memoryStorage({ [tracker.STORAGE_KEY]: '{bad' });
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let loaded;
  try {
    let stamp = 1000;
    for (let i = 0; i < 5; i += 1) {
      loaded = tracker.loadTasks(store, () => stamp);
      stamp += 1;
    }
  } finally {
    console.warn = original;
  }
  assert.deepEqual(loaded, []);
  assert.deepEqual(corruptKeys(store), [tracker.STORAGE_KEY + '.corrupt-1000']);
  assert.equal(store.data[tracker.STORAGE_KEY + '.corrupt-1000'], '{bad');
  assert.equal(store.data[tracker.STORAGE_KEY], '{bad');
  assert.ok(warnings.includes('Ignoring corrupt task tracker data.'));

  const other = memoryStorage({ [tracker.STORAGE_KEY]: '{bad' });
  console.warn = (message) => warnings.push(message);
  try {
    tracker.loadTasks(other, () => 1000);
    other.data[tracker.STORAGE_KEY] = '[1,2,3]';
    tracker.loadTasks(other, () => 1005);
  } finally {
    console.warn = original;
  }
  assert.deepEqual(corruptKeys(other).sort(), [
    tracker.STORAGE_KEY + '.corrupt-1000',
    tracker.STORAGE_KEY + '.corrupt-1005',
  ]);
  assert.equal(other.data[tracker.STORAGE_KEY + '.corrupt-1000'], '{bad');
  assert.equal(other.data[tracker.STORAGE_KEY + '.corrupt-1005'], '[1,2,3]');

  const mixed = tracker.parseStoredEnvelope(JSON.stringify({
    version: 1,
    tasks: [
      task(),
      { id: '', title: 'Missing id', owner: 'Priya', dueDate: '2026-12-15', done: false },
      { id: 'x', title: 'Bad date', owner: 'Priya', dueDate: '15-12-2026', done: false },
      { id: 'y', title: 'Bad done', owner: 'Priya', dueDate: '2026-12-15', done: 'false' },
      task({ id: 'long', title: 't'.repeat(201) }),
      task({ id: 'wide', owner: 'o'.repeat(101) }),
      task({ id: 't1', title: 'Duplicate id' }),
      task({ id: 'kept', title: '  Trimmed title  ', owner: '  Trimmed owner  ' }),
      task({ id: 'max', title: 'u'.repeat(200), owner: 'v'.repeat(100) }),
    ],
  }));
  assert.deepEqual(mixed.tasks.map((item: Task) => item.id), ['t1', 'long', 'wide', 'kept', 'max']);
  assert.equal(mixed.tasks[1].title, 't'.repeat(200));
  assert.equal(mixed.tasks[1].title.length, 200);
  assert.equal(mixed.tasks[2].owner, 'o'.repeat(100));
  assert.equal(mixed.tasks[2].owner.length, 100);
  assert.equal(mixed.tasks[3].title, 'Trimmed title');
  assert.equal(mixed.tasks[3].owner, 'Trimmed owner');
  assert.equal(mixed.tasks[4].title.length, 200);
  assert.equal(mixed.tasks[4].owner.length, 100);
  assert.equal(mixed.truncated, 2);
  assert.equal(mixed.dropped, 4);
  assert.equal(mixed.pendingKind, 'dropped');
  assert.equal(mixed.backup, false);
  assert.match(mixed.warning, /invalid/i);
  assert.match(mixed.warning, /Truncated 2 task tracker entries/);
});

test('repeated corrupt loads stay within a tight quota', () => {
  const raw = '{bad'.padEnd(1500000, 'x');
  const limit = 5000000;
  const data: Record<string, string> = { [tracker.STORAGE_KEY]: raw };
  const store: MemoryStore = {
    data,
    get length() {
      return Object.keys(data).length;
    },
    key(index: number) {
      const keys = Object.keys(data);
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    removeItem(key: string) {
      delete data[key];
    },
    setItem(key: string, value: string) {
      const next = String(value);
      const used = Object.keys(data).reduce((sum, name) => {
        if (name === key) {
          return sum;
        }
        return sum + name.length + String(data[name]).length;
      }, 0);
      if (used + key.length + next.length > limit) {
        throw new Error('quota');
      }
      data[key] = next;
    },
  };
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    let stamp = 1000;
    for (let i = 0; i < 5; i += 1) {
      assert.deepEqual(tracker.loadTasks(store, () => stamp), []);
      stamp += 1;
    }
  } finally {
    console.warn = original;
  }
  assert.equal(warnings.length, 5);
  assert.deepEqual(corruptKeys(store), [tracker.STORAGE_KEY + '.corrupt-1000']);
  assert.equal(store.data[tracker.STORAGE_KEY], raw);
});

test('a failed corrupt backup is not overwritten on the next add', () => {
  const raw = '{bad';
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const write = store.setItem.bind(store);
  store.setItem = (key, value) => {
    if (String(key).startsWith(tracker.STORAGE_KEY + '.corrupt-')) {
      throw new Error('quota');
    }
    write(key, value);
  };
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let page!: Page;
  try {
    const loaded = tracker.readStoredState(store, () => 1000);
    assert.equal(loaded.persist, false);
    assert.equal(loaded.keepStoredRaw, true);
    assert.deepEqual(loaded.tasks, []);
    assert.equal(corruptKeys(store).length, 0);
    page = createPage({ storage: store, now: () => 1000 });
    assert.equal(page.notice.hidden, false);
    assert.equal(page.notice.textContent, "Tasks can't be saved in this browser.");
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    page.title.value = 'Second task';
    page.owner.value = 'Priya';
    page.due.value = '2026-12-20';
    page.submit();
  } finally {
    console.warn = original;
  }
  assert.equal(page.list.children.length, 2);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['File taxes', 'Second task'],
  );
  assert.equal(page.notice.hidden, false);
  assert.equal(page.store.data[tracker.STORAGE_KEY], raw);
  assert.equal(corruptKeys(page.store).length, 0);
  assert.ok(warnings.includes('Task tracker storage is unavailable.'));

  console.warn = () => {};
  let reloaded;
  try {
    reloaded = createPage({ storage: store, now: () => 1000 });
  } finally {
    console.warn = original;
  }
  assert.equal(reloaded.list.children.length, 0);
  assert.equal(reloaded.empty.textContent, 'No tasks yet.');
  assert.equal(reloaded.notice.hidden, false);
  assert.equal(reloaded.store.data[tracker.STORAGE_KEY], raw);
});

test('a later add saves once the corrupt backup can be written', () => {
  const raw = '{bad';
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const write = store.setItem.bind(store);
  let blockBackup = true;
  store.setItem = (key, value) => {
    if (blockBackup && String(key).startsWith(tracker.STORAGE_KEY + '.corrupt-')) {
      throw new Error('quota');
    }
    write(key, value);
  };
  const original = console.warn;
  console.warn = () => {};
  let page!: Page;
  try {
    page = createPage({ storage: store, now: () => 1000 });
    assert.equal(page.notice.hidden, false);
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    assert.equal(page.store.data[tracker.STORAGE_KEY], raw);
    assert.equal(page.notice.hidden, false);

    blockBackup = false;
    page.title.value = 'Second task';
    page.owner.value = 'Priya';
    page.due.value = '2026-12-20';
    page.submit();
  } finally {
    console.warn = original;
  }
  assert.equal(page.notice.hidden, true);
  assert.equal(page.store.data[tracker.STORAGE_KEY + '.corrupt-1000'], raw);
  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.equal(saved.version, 1);
  assert.deepEqual(saved.tasks.map((item: Task) => item.title), ['File taxes', 'Second task']);

  const reloaded = createPage({ storage: store });
  assert.equal(reloaded.notice.hidden, true);
  assert.deepEqual(
    findAll(reloaded.list, 'task-title').map((node) => node.textContent),
    ['File taxes', 'Second task'],
  );
});

test('a full set of corrupt backup keys warns and shows the notice', () => {
  const initial = { [tracker.STORAGE_KEY]: '{bad' };
  initial[tracker.STORAGE_KEY + '.corrupt-1000'] = 'other-0';
  for (let attempt = 1; attempt < 8; attempt += 1) {
    initial[tracker.STORAGE_KEY + '.corrupt-1000-' + attempt] = 'other-' + attempt;
  }
  const store = memoryStorage(initial);
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let page!: Page;
  try {
    const loaded = tracker.readStoredState(store, () => 1000);
    assert.equal(loaded.persist, false);
    assert.equal(loaded.keepStoredRaw, true);
    page = createPage({ storage: store, now: () => 1000 });
  } finally {
    console.warn = original;
  }
  assert.ok(warnings.includes('Task tracker storage is unavailable.'));
  assert.equal(page.notice.hidden, false);
  assert.equal(page.notice.textContent, "Tasks can't be saved in this browser.");
  assert.equal(page.store.data[tracker.STORAGE_KEY], '{bad');
  assert.equal(corruptKeys(page.store).length, 8);
});

test('a corrupt backup stamp that is already taken gets a suffix', () => {
  const store = memoryStorage({
    [tracker.STORAGE_KEY]: '{bad',
    [tracker.STORAGE_KEY + '.corrupt-1000']: 'other',
  });
  const original = console.warn;
  console.warn = () => {};
  let state;
  try {
    state = tracker.readStoredState(store, () => 1000);
  } finally {
    console.warn = original;
  }
  assert.equal(state.persist, true);
  assert.equal(state.keepStoredRaw, false);
  assert.equal(store.data[tracker.STORAGE_KEY], '{bad');
  assert.equal(store.data[tracker.STORAGE_KEY + '.corrupt-1000'], 'other');
  assert.equal(store.data[tracker.STORAGE_KEY + '.corrupt-1000-1'], '{bad');
});

test('an unknown storage version is not overwritten on load', () => {
  const raw = JSON.stringify({ version: 2, tasks: [task()] });
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const parsed = tracker.parseStoredEnvelope(raw);
  assert.equal(parsed.persist, false);
  assert.equal(parsed.backup, false);
  assert.deepEqual(parsed.tasks, []);

  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let state;
  try {
    assert.deepEqual(tracker.loadTasks(store, () => 99), []);
    state = tracker.readStoredState(store);
  } finally {
    console.warn = original;
  }
  assert.equal(store.data[tracker.STORAGE_KEY], raw);
  assert.equal(store.data[tracker.STORAGE_KEY + '.corrupt-99'], undefined);
  assert.ok(warnings.includes('Ignoring task tracker data from an unsupported version.'));
  assert.equal(state.persist, false);
  assert.equal(state.available, true);
  assert.deepEqual(state.tasks, []);
  assert.equal(store.data[tracker.STORAGE_KEY], raw);
});

test('the add form keeps required fields and lets script validation run', () => {
  assert.match(html, /<form id="task-form"[^>]*novalidate>/);
  assert.match(html, /<label for="task-title">Title<\/label>/);
  assert.match(html, /<label for="task-owner">Owner<\/label>/);
  assert.match(html, /<label for="task-due">Due date<\/label>/);
  assert.match(html, /id="task-title"[^>]*required[^>]*maxlength="200"/);
  assert.match(html, /id="task-owner"[^>]*required[^>]*maxlength="100"/);
  assert.match(html, /id="task-due"[^>]*type="date"[^>]*required/);
  assert.match(html, />Add task</);
  assert.match(html, /id="live-status"[^>]*aria-live="polite"/);
});

test('applyAddSubmission appends a trimmed task or reports the first invalid field', () => {
  const tasks: Task[] = [];
  const created = tracker.applyAddSubmission(tasks, {
    title: '  File taxes  ',
    owner: '  Amir  ',
    dueDate: '2020-01-01',
  }, { id: 'fixed-id', now: 50 });
  assert.equal(created.ok, true);
  assert.equal(created.announcement, 'Task added');
  assert.equal(created.focus, 'title');
  assert.ok(created.task);
  assert.equal(created.task.title, 'File taxes');
  assert.equal(created.task.owner, 'Amir');
  assert.equal(created.task.dueDate, '2020-01-01');
  assert.equal(created.task.done, false);
  assert.equal(tasks.length, 0);
  assert.equal(created.tasks.length, 1);
  assert.equal(created.tasks[0], created.task);

  const missingOwner = tracker.applyAddSubmission(created.tasks, {
    title: 'File taxes',
    owner: '   ',
    dueDate: '',
  });
  assert.equal(missingOwner.ok, false);
  assert.equal(missingOwner.task, null);
  assert.equal(missingOwner.focus, 'owner');
  assert.equal(missingOwner.errors.owner, 'Enter an owner.');
  assert.equal(missingOwner.errors.dueDate, 'Choose a due date.');
  assert.equal(missingOwner.tasks.length, 1);
  assert.equal(created.tasks.length, 1);
  assert.equal(created.tasks[0].title, 'File taxes');

  const missingTitle = tracker.applyAddSubmission(created.tasks, {
    title: '',
    owner: '',
    dueDate: '2026-12-15',
  });
  assert.equal(missingTitle.focus, 'title');
  assert.equal(missingTitle.tasks.length, 1);
  assert.equal(created.tasks.length, 1);

  const missingDate = tracker.applyAddSubmission(created.tasks, {
    title: 'File taxes',
    owner: 'Amir',
    dueDate: '2026-02-31',
  });
  assert.equal(missingDate.focus, 'dueDate');
  assert.equal(missingDate.errors.dueDate, 'Choose a due date.');

  const longTitle = tracker.applyAddSubmission(created.tasks, {
    title: 'x'.repeat(201),
    owner: 'Amir',
    dueDate: '2026-12-15',
  });
  assert.equal(longTitle.errors.title, 'Title must be 200 characters or fewer.');
  assert.equal(longTitle.tasks.length, 1);
  assert.equal(created.tasks.length, 1);
});

type Page = {
  doc: MountDocument;
  form: MountElement;
  title: MountElement;
  owner: MountElement;
  due: MountElement;
  titleError: MountElement;
  ownerError: MountElement;
  dueError: MountElement;
  list: MountElement;
  empty: MountElement;
  status: MountElement;
  notice: MountElement;
  store: MemoryStore;
  submit: () => { defaultPrevented: boolean };
};

function createPage(options?: { storage?: StorageLike | null; now?: () => number }): Page {
  const settings = options || {};
  const ids = new Map<string, MountElement>();

  function appendChild(this: MountElement, child: MountChild | { fragmentChildren: MountChild[] }): MountChild {
    const fragment = child as { fragmentChildren?: MountChild[] };
    if (Array.isArray(fragment.fragmentChildren)) {
      const pending = fragment.fragmentChildren;
      let next = pending.shift();
      while (next) {
        appendChild.call(this, next);
        next = pending.shift();
      }
      return { className: '', hidden: false, textContent: '', parentNode: null };
    }
    const node = child as MountChild;
    if (node.parentNode && node.parentNode.removeChild) {
      node.parentNode.removeChild(node);
    }
    node.parentNode = this;
    this.children.push(node);
    return node;
  }

  function removeChild(this: MountElement, child: MountChild): MountChild {
    const index = this.children.indexOf(child);
    if (index === -1) {
      throw new Error('child not found');
    }
    this.children.splice(index, 1);
    child.parentNode = null;
    return child;
  }

  function make(tag: string): MountElement {
    const node: MountElement = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      hidden: false,
      value: '',
      textContent: '',
      children: [] as MountChild[],
      parentNode: null,
      attributes: {} as Record<string, string>,
      listeners: {} as Record<string, MountListener[]>,
      noValidate: false,
      appendChild,
      removeChild,
      setAttribute(name: string, value: string) {
        node.attributes = node.attributes || {};
        node.attributes[name] = String(value);
      },
      removeAttribute(name: string) {
        if (node.attributes) {
          delete node.attributes[name];
        }
      },
      getAttribute(name: string) {
        const attributes = node.attributes || {};
        return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null;
      },
      addEventListener(type: string, fn: MountListener) {
        node.listeners = node.listeners || {};
        const bucket = node.listeners[type] || [];
        bucket.push(fn);
        node.listeners[type] = bucket;
      },
      focus() {
        doc.activeElement = this;
      },
      reset() {
        const walk = (current: MountChild) => {
          if (current.tagName === 'INPUT') {
            current.value = '';
          }
          (current.children || []).forEach(walk);
        };
        walk(this);
      },
    };
    Object.defineProperty(node, 'firstChild', {
      get() {
        return this.children[0] || null;
      },
    });
    return node;
  }

  function register(node: MountElement, id: string) {
    node.id = id;
    ids.set(id, node);
    return node;
  }

  const doc: MountDocument = {
    activeElement: null,
    getElementById(id) {
      return ids.get(id) || null;
    },
    createElement(tag) {
      return make(tag);
    },
    createTextNode(text: string): MountChild {
      return {
        textContent: String(text),
        className: '',
        hidden: false,
        children: [],
        parentNode: null,
        tagName: '#text',
      };
    },
    createDocumentFragment() {
      return {
        fragmentChildren: [],
        appendChild(child) {
          this.fragmentChildren.push(child);
          return child;
        },
      };
    },
  };

  const form = register(make('form'), 'task-form');
  const title = register(make('input'), 'task-title');
  const titleError = register(make('p'), 'task-title-error');
  const owner = register(make('input'), 'task-owner');
  const ownerError = register(make('p'), 'task-owner-error');
  const due = register(make('input'), 'task-due');
  const dueError = register(make('p'), 'task-due-error');
  titleError.hidden = true;
  ownerError.hidden = true;
  dueError.hidden = true;
  form.appendChild(title);
  form.appendChild(titleError);
  form.appendChild(owner);
  form.appendChild(ownerError);
  form.appendChild(due);
  form.appendChild(dueError);

  const list = register(make('ul'), 'task-list');
  const empty = register(make('p'), 'empty-state');
  const status = register(make('p'), 'live-status');
  const notice = register(make('p'), 'storage-notice');
  notice.hidden = true;
  notice.textContent = "Tasks can't be saved in this browser.";
  const store = (settings.storage || memoryStorage()) as MemoryStore;

  function submit() {
    const event = {
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
    };
    for (const fn of (form.listeners && form.listeners.submit) || []) {
      fn(event);
    }
    return event;
  }

  tracker.mount(doc, { storage: store, now: settings.now });
  return {
    doc,
    form,
    title,
    owner,
    due,
    titleError,
    ownerError,
    dueError,
    list,
    empty,
    status,
    notice,
    store,
    submit,
  };
}

function findAll(node: MountChild | null | undefined, className: string, acc?: MountElement[]): MountElement[] {
  const found = acc || [];
  if (!node) {
    return found;
  }
  if (typeof node.className === 'string' && node.className.split(/\s+/).includes(className)) {
    found.push(node as MountElement);
  }
  for (const child of node.children || []) {
    findAll(child, className, found);
  }
  return found;
}

test('submitting the add form shows inline errors and leaves the list unchanged', () => {
  const page = createPage();
  assert.equal(page.form.noValidate, true);
  assert.equal(page.empty.hidden, false);
  assert.equal(page.empty.textContent, 'No tasks yet.');

  const blocked = page.submit();
  assert.equal(blocked.defaultPrevented, true);
  assert.equal(page.list.children.length, 0);
  assert.equal(page.titleError.hidden, false);
  assert.equal(page.titleError.textContent, 'Enter a title.');
  assert.equal(page.ownerError.textContent, 'Enter an owner.');
  assert.equal(page.dueError.textContent, 'Choose a due date.');
  assert.equal(page.title.getAttribute('aria-invalid'), 'true');
  assert.equal(page.owner.getAttribute('aria-invalid'), 'true');
  assert.equal(page.due.getAttribute('aria-invalid'), 'true');
  assert.equal(page.doc.activeElement, page.title);
  assert.equal(page.status.textContent, '');

  page.title.value = '   ';
  page.owner.value = 'Priya';
  page.due.value = '2026-12-15';
  page.submit();
  assert.equal(page.list.children.length, 0);
  assert.equal(page.titleError.textContent, 'Enter a title.');
  assert.equal(page.ownerError.hidden, true);
  assert.equal(page.owner.getAttribute('aria-invalid'), null);
  assert.equal(page.dueError.hidden, true);

  page.title.value = 'x'.repeat(201);
  page.owner.value = 'y'.repeat(101);
  page.due.value = '2026-12-15';
  page.submit();
  assert.equal(page.titleError.textContent, 'Title must be 200 characters or fewer.');
  assert.equal(page.ownerError.textContent, 'Owner must be 100 characters or fewer.');
  assert.equal(page.doc.activeElement, page.title);
  assert.equal(page.list.children.length, 0);
});

function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

test('a valid submit adds the task in insertion order and resets the form', async () => {
  const page = createPage();
  page.title.value = '  Prepare Q1 report  ';
  page.owner.value = '  Priya  ';
  page.due.value = '2026-12-07';
  page.submit();

  assert.equal(page.list.children.length, 1);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'Prepare Q1 report');
  assert.equal(findAll(page.list, 'task-owner')[0].textContent, 'Priya');
  assert.equal(findAll(page.list, 'task-due')[0].textContent, '2026-12-07');
  assert.equal(page.empty.hidden, true);
  assert.equal(page.title.value, '');
  assert.equal(page.owner.value, '');
  assert.equal(page.due.value, '');
  assert.equal(page.title.getAttribute('aria-invalid'), null);
  assert.equal(page.titleError.hidden, true);
  await nextTask();
  assert.equal(page.status.textContent, 'Task added');
  assert.equal(page.doc.activeElement, page.title);

  page.title.value = '<img src=x onerror=alert(1)>';
  page.owner.value = '<script>alert(1)</script>';
  page.due.value = '2026-12-20';
  page.submit();

  assert.equal(page.list.children.length, 2);
  const titles = findAll(page.list, 'task-title').map((node) => node.textContent);
  const owners = findAll(page.list, 'task-owner').map((node) => node.textContent);
  assert.deepEqual(titles, ['Prepare Q1 report', '<img src=x onerror=alert(1)>']);
  assert.deepEqual(owners, ['Priya', '<script>alert(1)</script>']);
  assert.equal(findAll(page.list, 'task-due')[1].textContent, '2026-12-20');
  await nextTask();
  assert.equal(page.status.textContent, 'Task added');

  page.title.value = '';
  page.owner.value = 'Priya';
  page.due.value = '2026-12-20';
  page.submit();
  await nextTask();
  assert.equal(page.list.children.length, 2);
  assert.equal(page.titleError.textContent, 'Enter a title.');
  assert.equal(page.status.textContent, '');
});

test('a second submit inside the repeat window keeps the task and returns focus to Title', async () => {
  const page = createPage();
  page.title.value = 'File taxes';
  page.owner.value = 'Amir';
  page.due.value = '2026-04-01';
  page.submit();
  const button = { id: 'add-task' };
  page.doc.activeElement = button;
  page.submit();
  await nextTask();

  assert.equal(page.list.children.length, 1);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'File taxes');
  assert.equal(page.titleError.hidden, true);
  assert.equal(page.ownerError.hidden, true);
  assert.equal(page.dueError.hidden, true);
  assert.equal(page.title.getAttribute('aria-invalid'), null);
  assert.equal(page.doc.activeElement, page.title);
  assert.equal(page.status.textContent, 'Task added');
  await nextTask();
  assert.equal(page.status.textContent, 'Task added');
});

test('an empty submit after the repeat window shows the required errors', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000_000);
  try {
    const page = createPage();
    page.title.value = 'Single';
    page.owner.value = 'Asha';
    page.due.value = '2026-12-20';
    page.submit();

    const button = { id: 'add-task' };
    page.doc.activeElement = button;
    vi.advanceTimersByTime(499);
    page.submit();
    assert.equal(page.list.children.length, 1);
    assert.equal(page.titleError.hidden, true);
    assert.equal(page.doc.activeElement, page.title);

    page.doc.activeElement = button;
    vi.advanceTimersByTime(1);
    page.submit();
    await nextTask();
    assert.equal(page.list.children.length, 1);
    assert.equal(page.titleError.hidden, false);
    assert.equal(page.titleError.textContent, 'Enter a title.');
    assert.equal(page.ownerError.textContent, 'Enter an owner.');
    assert.equal(page.dueError.textContent, 'Choose a due date.');
    assert.equal(page.title.getAttribute('aria-invalid'), 'true');
    assert.equal(page.owner.getAttribute('aria-invalid'), 'true');
    assert.equal(page.due.getAttribute('aria-invalid'), 'true');
    assert.equal(page.doc.activeElement, page.title);
    assert.equal(page.status.textContent, '');
  } finally {
    vi.useRealTimers();
  }
});

test('saved tasks load on mount and a new task is written before render', () => {
  const storedTask = task({ id: 'stored', title: 'Stored report', owner: 'Priya', dueDate: '2026-12-07', done: true });
  const store = memoryStorage({
    [tracker.STORAGE_KEY]: JSON.stringify({ version: 1, tasks: [storedTask] }),
  });
  const page = createPage({ storage: store });
  assert.equal(page.notice.hidden, true);
  assert.equal(page.list.children.length, 1);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'Stored report');
  assert.equal(findAll(page.list, 'task-owner')[0].textContent, 'Priya');
  assert.equal(findAll(page.list, 'task-due')[0].textContent, '2026-12-07');
  assert.equal(page.empty.hidden, true);

  page.title.value = 'File taxes';
  page.owner.value = 'Amir';
  page.due.value = '2026-04-01';
  page.submit();
  assert.equal(page.list.children.length, 2);
  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.equal(saved.version, 1);
  assert.equal(saved.tasks[0].done, true);
  assert.equal(saved.tasks[1].title, 'File taxes');
  assert.equal(saved.tasks[1].owner, 'Amir');
  assert.equal(saved.tasks[1].dueDate, '2026-04-01');
  assert.equal(saved.tasks[1].done, false);

  const reloaded = createPage({ storage: store });
  assert.deepEqual(
    findAll(reloaded.list, 'task-title').map((node) => node.textContent),
    ['Stored report', 'File taxes'],
  );
  assert.equal(reloaded.list.children.length, 2);
});

test('done and deleted tasks stay that way after save and load', () => {
  const tasks = [task({ id: 'a' }), task({ id: 'b' })];
  const toggled = tracker.toggleDone(tasks, 'a', true);
  assert.equal(toggled.changed, true);
  assert.equal(tasks[0].done, false);
  const removed = tracker.deleteTask(toggled.tasks, 'b');
  assert.equal(removed.removed, true);
  assert.equal(tasks.length, 2);
  const store = memoryStorage();
  assert.equal(tracker.saveTasks(removed.tasks, store), true);
  const loaded = tracker.loadTasks(store);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, 'a');
  assert.equal(loaded[0].done, true);
  assert.equal(loaded[0].title, 'Prepare Q1 report');
});

test('an unknown storage version is not overwritten until the user adds a task', () => {
  const raw = JSON.stringify({ version: 2, tasks: [task({ title: 'Future' })] });
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  const page = createPage({ storage: store });
  console.warn = original;
  assert.ok(warnings.includes('Ignoring task tracker data from an unsupported version.'));
  assert.equal(page.list.children.length, 0);
  assert.equal(page.empty.textContent, 'No tasks yet.');
  assert.equal(page.store.data[tracker.STORAGE_KEY], raw);
  assert.equal(page.notice.hidden, true);

  page.submit();
  assert.equal(page.store.data[tracker.STORAGE_KEY], raw);
  assert.equal(page.list.children.length, 0);

  page.title.value = 'File taxes';
  page.owner.value = 'Amir';
  page.due.value = '2026-04-01';
  page.submit();
  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.equal(saved.version, 1);
  assert.equal(saved.tasks.length, 1);
  assert.equal(saved.tasks[0].title, 'File taxes');
});

test('a blocked store shows the notice and still keeps the task in memory', () => {
  const blocked = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let page!: Page;
  try {
    page = createPage({ storage: blocked });
    assert.equal(page.notice.hidden, false);
    assert.equal(page.notice.textContent, "Tasks can't be saved in this browser.");
    assert.equal(page.list.children.length, 0);
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
  } finally {
    console.warn = original;
  }
  assert.equal(page.list.children.length, 1);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'File taxes');
  assert.equal(page.notice.hidden, false);
  assert.ok(warnings.includes('Task tracker storage is unavailable.'));
});

function findAction(node: MountChild | null | undefined, action: string): MountElement[] {
  const found: MountElement[] = [];
  const walk = (current: MountChild | null | undefined) => {
    if (!current) {
      return;
    }
    if (typeof current.getAttribute === 'function' && current.getAttribute('data-action') === action) {
      found.push(current as MountElement);
    }
    for (const child of current.children || []) {
      walk(child);
    }
  };
  walk(node);
  return found;
}

function rowOf(node: MountChild | { id?: string } | null | undefined): MountElement | null {
  let current: MountChild | { id?: string } | null | undefined = node;
  while (current) {
    if ('getAttribute' in current && typeof current.getAttribute === 'function' && current.getAttribute('data-id')) {
      return current as MountElement;
    }
    current = 'parentNode' in current ? current.parentNode : null;
  }
  return null;
}

function row(node: MountChild | { id?: string } | null | undefined): MountElement {
  const found = rowOf(node);
  if (!found) {
    throw new Error('missing row');
  }
  return found;
}

function focused(page: Page): MountElement {
  const node = page.doc.activeElement;
  if (!node || !('getAttribute' in node) || typeof node.getAttribute !== 'function') {
    throw new Error('missing active element');
  }
  return node as MountElement;
}

function dispatchChange(page: Page, box: MountEvent['target']) {
  for (const fn of (page.list.listeners && page.list.listeners.change) || []) {
    fn({ target: box });
  }
}

function dispatchClick(page: Page, target: MountEvent['target'], detail?: number) {
  for (const fn of (page.list.listeners && page.list.listeners.click) || []) {
    fn({ target: target, detail: detail });
  }
}

test('each task has a Done checkbox and a done task is visibly distinct', () => {
  assert.match(css, /\.task\.is-done \.task-title\s*\{[^}]*text-decoration:\s*line-through/);
  assert.match(css, /\.task\.is-done \.task-title\s*\{[^}]*color:\s*var\(--muted\)/);

  const openTask = task({ id: 'open', title: 'Prepare Q1 report', done: false });
  const doneTask = task({ id: 'done', title: 'File taxes', owner: 'Amir', done: true });
  const store = memoryStorage({
    [tracker.STORAGE_KEY]: JSON.stringify({ version: 1, tasks: [openTask, doneTask] }),
  });
  const page = createPage({ storage: store });
  const rows = page.list.children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].className, 'task');
  assert.equal(rows[1].className, 'task is-done');

  const boxes = findAction(page.list, 'toggle-done');
  assert.equal(boxes.length, 2);
  for (const box of boxes) {
    assert.equal(box.tagName, 'INPUT');
    assert.equal(box.type, 'checkbox');
    assert.equal(box.getAttribute('type'), 'checkbox');
    assert.equal(box.getAttribute('disabled'), null);
    assert.equal(box.hidden, false);
    assert.ok(box.parentNode);
    assert.equal(box.parentNode.className, 'task-done');
  }
  assert.equal(boxes[0].checked, false);
  assert.equal(boxes[1].checked, true);
  assert.deepEqual(
    findAll(page.list, 'task-done-text').map((node) => node.textContent),
    ['Done', 'Done'],
  );
  assert.deepEqual(
    findAll(page.list, 'task-done-text').map((node) => node.getAttribute('aria-hidden')),
    ['true', 'true'],
  );
  assert.deepEqual(
    findAll(page.list, 'task-done-name').map((node) => node.textContent),
    ['Mark "Prepare Q1 report" as done', 'Mark "File taxes" as done'],
  );
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['Prepare Q1 report', 'File taxes'],
  );
});

test('checking Done marks the task, saves it, and keeps focus on that checkbox', () => {
  const store = memoryStorage();
  const page = createPage({ storage: store });
  page.title.value = 'Prepare Q1 report';
  page.owner.value = 'Priya';
  page.due.value = '2026-12-15';
  page.submit();
  page.title.value = 'File taxes';
  page.owner.value = 'Amir';
  page.due.value = '2026-04-01';
  page.submit();

  const before = findAction(page.list, 'toggle-done');
  assert.equal(before.length, 2);
  assert.equal(before[1].checked, false);
  before[1].checked = true;
  page.doc.activeElement = before[1];
  dispatchChange(page, before[1]);

  assert.equal(page.list.children.length, 2);
  assert.equal(page.list.children[0].className, 'task');
  assert.equal(page.list.children[1].className, 'task is-done');
  assert.equal(row(before[1]).parentNode, null);
  const after = findAction(page.list, 'toggle-done');
  assert.equal(after[0].checked, false);
  assert.equal(after[1].checked, true);
  assert.equal(page.doc.activeElement, after[1]);
  const savedRow = page.list.children[1] as MountElement;
  assert.equal(row(page.doc.activeElement).getAttribute('data-id'), savedRow.getAttribute('data-id'));
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['Prepare Q1 report', 'File taxes'],
  );
  assert.equal(page.title.value, '');
  assert.equal(page.empty.hidden, true);
  assert.equal(page.notice.hidden, true);

  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.equal(saved.version, 1);
  assert.equal(saved.tasks[0].done, false);
  assert.equal(saved.tasks[0].title, 'Prepare Q1 report');
  assert.equal(saved.tasks[0].owner, 'Priya');
  assert.equal(saved.tasks[0].dueDate, '2026-12-15');
  assert.equal(saved.tasks[1].done, true);
  assert.equal(saved.tasks[1].title, 'File taxes');
  assert.equal(saved.tasks[1].owner, 'Amir');
  assert.equal(saved.tasks[1].dueDate, '2026-04-01');
  assert.deepEqual(Object.keys(page.store.data), [tracker.STORAGE_KEY]);

  const reloaded = createPage({ storage: store });
  assert.equal(reloaded.list.children[0].className, 'task');
  assert.equal(reloaded.list.children[1].className, 'task is-done');
  assert.equal(findAction(reloaded.list, 'toggle-done')[0].checked, false);
  assert.equal(findAction(reloaded.list, 'toggle-done')[1].checked, true);
  assert.equal(findAll(reloaded.list, 'task-title')[0].textContent, 'Prepare Q1 report');
  assert.equal(findAll(reloaded.list, 'task-title')[1].textContent, 'File taxes');
});

test('unchecking Done reopens the task and the open state survives reload', () => {
  const stored = task({ id: 'a', title: 'Prepare Q1 report', done: true });
  const other = task({ id: 'b', title: 'File taxes', done: false });
  const store = memoryStorage({
    [tracker.STORAGE_KEY]: JSON.stringify({ version: 1, tasks: [stored, other] }),
  });
  const page = createPage({ storage: store });
  const boxes = findAction(page.list, 'toggle-done');
  boxes[0].checked = false;
  dispatchChange(page, boxes[0]);

  assert.equal(page.list.children[0].className, 'task');
  assert.equal(page.list.children[1].className, 'task');
  const after = findAction(page.list, 'toggle-done');
  assert.equal(after[0].checked, false);
  assert.equal(after[1].checked, false);
  assert.equal(page.doc.activeElement, after[0]);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['Prepare Q1 report', 'File taxes'],
  );

  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.equal(saved.tasks[0].done, false);
  assert.equal(saved.tasks[1].done, false);
  assert.equal(saved.tasks[0].id, 'a');
  assert.equal(saved.tasks[1].id, 'b');

  const reloaded = createPage({ storage: store });
  assert.equal(reloaded.list.children[0].className, 'task');
  assert.equal(findAction(reloaded.list, 'toggle-done')[0].checked, false);
  assert.equal(findAll(reloaded.list, 'task-done-name')[0].textContent, 'Mark "Prepare Q1 report" as done');
});

test('the Done name keeps user text as text, and a stray change does not save', () => {
  const page = createPage();
  page.title.value = '<img src=x onerror=alert(1)>';
  page.owner.value = '<script>alert(1)</script>';
  page.due.value = '2026-12-20';
  page.submit();

  assert.equal(
    findAll(page.list, 'task-done-name')[0].textContent,
    'Mark "<img src=x onerror=alert(1)>" as done',
  );
  assert.equal(findAll(page.list, 'task-title')[0].textContent, '<img src=x onerror=alert(1)>');
  assert.equal(page.list.children[0].className, 'task');
  const savedBefore = page.store.data[tracker.STORAGE_KEY];

  dispatchChange(page, { checked: true });
  dispatchChange(page, {
    checked: true,
    parentNode: null,
    getAttribute(name) {
      if (name === 'data-action') {
        return 'toggle-done';
      }
      if (name === 'data-id') {
        return 'missing';
      }
      return null;
    },
  });

  assert.equal(page.list.children[0].className, 'task');
  assert.equal(findAction(page.list, 'toggle-done')[0].checked, false);
  assert.equal(page.store.data[tracker.STORAGE_KEY], savedBefore);
  assert.equal(JSON.parse(savedBefore).tasks[0].done, false);
});

test('marking done still shows the task when storage cannot be written', () => {
  const blocked = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let page!: Page;
  try {
    page = createPage({ storage: blocked });
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    const box = findAction(page.list, 'toggle-done')[0];
    box.checked = true;
    dispatchChange(page, box);
  } finally {
    console.warn = original;
  }
  assert.equal(page.list.children.length, 1);
  assert.equal(page.list.children[0].className, 'task is-done');
  assert.equal(findAction(page.list, 'toggle-done')[0].checked, true);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'File taxes');
  assert.equal(page.notice.hidden, false);
  assert.equal(page.notice.textContent, "Tasks can't be saved in this browser.");
  assert.ok(warnings.includes('Task tracker storage is unavailable.'));
});

test('marking done does not replace a corrupt payload whose backup failed', () => {
  const raw = '{bad';
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const write = store.setItem.bind(store);
  store.setItem = (key, value) => {
    if (String(key).startsWith(tracker.STORAGE_KEY + '.corrupt-')) {
      throw new Error('quota');
    }
    write(key, value);
  };
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let page!: Page;
  try {
    page = createPage({ storage: store, now: () => 1000 });
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    const box = findAction(page.list, 'toggle-done')[0];
    box.checked = true;
    dispatchChange(page, box);
  } finally {
    console.warn = original;
  }
  assert.equal(page.list.children.length, 1);
  assert.equal(page.list.children[0].className, 'task is-done');
  assert.equal(findAction(page.list, 'toggle-done')[0].checked, true);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'File taxes');
  assert.equal(page.notice.hidden, false);
  assert.equal(page.notice.textContent, "Tasks can't be saved in this browser.");
  assert.equal(page.store.data[tracker.STORAGE_KEY], raw);
  assert.equal(corruptKeys(page.store).length, 0);
  assert.ok(warnings.includes('Task tracker storage is unavailable.'));

  console.warn = (message) => warnings.push(message);
  try {
    const reopen = findAction(page.list, 'toggle-done')[0];
    reopen.checked = false;
    dispatchChange(page, reopen);
  } finally {
    console.warn = original;
  }
  assert.equal(page.list.children[0].className, 'task');
  assert.equal(findAction(page.list, 'toggle-done')[0].checked, false);
  assert.equal(page.notice.hidden, false);
  assert.equal(page.store.data[tracker.STORAGE_KEY], raw);
  assert.equal(corruptKeys(page.store).length, 0);
});

test('marking done saves and hides the notice once a corrupt backup can be written', () => {
  const raw = '{bad';
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const write = store.setItem.bind(store);
  let blockBackup = true;
  store.setItem = (key, value) => {
    if (blockBackup && String(key).startsWith(tracker.STORAGE_KEY + '.corrupt-')) {
      throw new Error('quota');
    }
    write(key, value);
  };
  const original = console.warn;
  console.warn = () => {};
  let page!: Page;
  try {
    page = createPage({ storage: store, now: () => 1000 });
    assert.equal(page.notice.hidden, false);
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    assert.equal(page.notice.hidden, false);
    assert.equal(page.store.data[tracker.STORAGE_KEY], raw);

    blockBackup = false;
    const box = findAction(page.list, 'toggle-done')[0];
    box.checked = true;
    dispatchChange(page, box);
  } finally {
    console.warn = original;
  }
  assert.equal(page.notice.hidden, true);
  assert.equal(page.list.children[0].className, 'task is-done');
  assert.equal(page.store.data[tracker.STORAGE_KEY + '.corrupt-1000'], raw);
  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.equal(saved.version, 1);
  assert.equal(saved.tasks.length, 1);
  assert.equal(saved.tasks[0].title, 'File taxes');
  assert.equal(saved.tasks[0].done, true);

  const reloaded = createPage({ storage: store });
  assert.equal(reloaded.notice.hidden, true);
  assert.equal(reloaded.list.children[0].className, 'task is-done');
  assert.equal(findAction(reloaded.list, 'toggle-done')[0].checked, true);

  const again = findAction(reloaded.list, 'toggle-done')[0];
  again.checked = false;
  dispatchChange(reloaded, again);
  assert.equal(reloaded.notice.hidden, true);
  assert.equal(reloaded.list.children[0].className, 'task');
  const reopened = JSON.parse(reloaded.store.data[tracker.STORAGE_KEY]);
  assert.equal(reopened.tasks[0].done, false);
  assert.equal(reopened.tasks[0].title, 'File taxes');
});

function threeTasks() {
  return [
    task({ id: 'a', title: 'Prepare Q1 report', owner: 'Priya', dueDate: '2026-12-15', done: false, createdAt: 1 }),
    task({ id: 'b', title: 'File taxes', owner: 'Amir', dueDate: '2026-04-01', done: true, createdAt: 2 }),
    task({ id: 'c', title: 'Book the offsite', owner: 'Lina', dueDate: '2026-11-02', done: false, createdAt: 3 }),
  ];
}

test('each task row has a Delete button named with that task title', () => {
  assert.match(css, /\.task-delete\s*\{/);
  assert.doesNotMatch(appSource, /\bconfirm\s*\(/);
  assert.doesNotMatch(appSource, /\bprompt\s*\(/);
  assert.doesNotMatch(nextSource, /\bconfirm\s*\(/);
  assert.doesNotMatch(nextSource, /\bprompt\s*\(/);

  const page = createPage({
    storage: memoryStorage({
      [tracker.STORAGE_KEY]: JSON.stringify({ version: 1, tasks: threeTasks() }),
    }),
  });
  const buttons = findAction(page.list, 'delete');
  assert.equal(buttons.length, 3);
  assert.equal(page.list.children.length, 3);
  for (const button of buttons) {
    assert.equal(button.tagName, 'BUTTON');
    assert.equal(button.type, 'button');
    assert.equal(button.getAttribute('type'), 'button');
    assert.equal(button.getAttribute('data-action'), 'delete');
    assert.equal(button.hidden, false);
    assert.equal(row(button), button.parentNode);
    assert.equal(JSON.stringify(button.attributes).includes('Prepare'), false);
  }
  assert.deepEqual(
    findAll(page.list, 'task-delete-text').map((node) => node.textContent),
    ['Delete', 'Delete', 'Delete'],
  );
  assert.deepEqual(
    findAll(page.list, 'task-delete-text').map((node) => node.getAttribute('aria-hidden')),
    ['true', 'true', 'true'],
  );
  assert.deepEqual(
    findAll(page.list, 'task-delete-name').map((node) => node.textContent),
    ['Delete task Prepare Q1 report', 'Delete task File taxes', 'Delete task Book the offsite'],
  );
  assert.equal(page.list.children[0].className, 'task');
  assert.equal(page.list.children[1].className, 'task is-done');
  assert.equal(findAction(page.list, 'toggle-done')[1].checked, true);
});

test('deleting a task removes it immediately, keeps order, and stays gone after reload', async () => {
  const store = memoryStorage({
    [tracker.STORAGE_KEY]: JSON.stringify({ version: 1, tasks: threeTasks() }),
  });
  const page = createPage({ storage: store });
  const clicked = findAll(page.list, 'task-delete-text')[1];
  dispatchClick(page, clicked);

  assert.equal(page.list.children.length, 2);
  assert.equal(row(clicked).parentNode, null);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['Prepare Q1 report', 'Book the offsite'],
  );
  assert.deepEqual(
    findAll(page.list, 'task-owner').map((node) => node.textContent),
    ['Priya', 'Lina'],
  );
  assert.deepEqual(
    findAll(page.list, 'task-due').map((node) => node.textContent),
    ['2026-12-15', '2026-11-02'],
  );
  assert.equal(page.list.children[0].className, 'task');
  assert.equal(page.list.children[1].className, 'task');
  assert.equal(findAction(page.list, 'toggle-done')[0].checked, false);
  assert.equal(findAction(page.list, 'toggle-done')[1].checked, false);
  assert.equal(page.empty.hidden, true);
  assert.equal(page.notice.hidden, true);
  assert.equal(focused(page).getAttribute('data-action'), 'delete');
  assert.equal(row(page.doc.activeElement).getAttribute('data-id'), 'c');
  await nextTask();
  assert.equal(page.status.textContent, 'Task deleted');

  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.equal(saved.version, 1);
  assert.deepEqual(saved.tasks.map((item: Task) => item.id), ['a', 'c']);
  assert.equal(saved.tasks[0].title, 'Prepare Q1 report');
  assert.equal(saved.tasks[0].owner, 'Priya');
  assert.equal(saved.tasks[0].dueDate, '2026-12-15');
  assert.equal(saved.tasks[0].done, false);
  assert.equal(saved.tasks[1].title, 'Book the offsite');
  assert.equal(saved.tasks[1].done, false);
  assert.equal(saved.tasks.some((item: Task) => item.id === 'b'), false);

  const reloaded = createPage({ storage: store });
  assert.deepEqual(
    findAll(reloaded.list, 'task-title').map((node) => node.textContent),
    ['Prepare Q1 report', 'Book the offsite'],
  );
  assert.deepEqual(
    findAll(reloaded.list, 'task-delete-name').map((node) => node.textContent),
    ['Delete task Prepare Q1 report', 'Delete task Book the offsite'],
  );
  assert.equal(reloaded.notice.hidden, true);
});

test('delete moves focus to the next Delete button, else the previous, else Title', () => {
  const store = memoryStorage({
    [tracker.STORAGE_KEY]: JSON.stringify({ version: 1, tasks: threeTasks() }),
  });
  const page = createPage({ storage: store });

  dispatchClick(page, findAction(page.list, 'delete')[0]);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['File taxes', 'Book the offsite'],
  );
  assert.equal(row(page.doc.activeElement).getAttribute('data-id'), 'b');
  assert.equal(focused(page).getAttribute('data-action'), 'delete');
  assert.equal(page.list.children[0].className, 'task is-done');

  dispatchClick(page, findAction(page.list, 'delete')[1]);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['File taxes'],
  );
  assert.equal(row(page.doc.activeElement).getAttribute('data-id'), 'b');
  assert.equal(focused(page).getAttribute('data-action'), 'delete');

  dispatchClick(page, findAction(page.list, 'delete')[0]);
  assert.equal(page.list.children.length, 0);
  assert.equal(page.empty.hidden, false);
  assert.equal(page.empty.textContent, 'No tasks yet.');
  assert.equal(page.doc.activeElement, page.title);

  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.deepEqual(saved, { version: 1, tasks: [] });
  const reloaded = createPage({ storage: store });
  assert.equal(reloaded.list.children.length, 0);
  assert.equal(reloaded.empty.textContent, 'No tasks yet.');
});

test('a double-click does not delete the task that moves under the pointer', () => {
  const store = memoryStorage({
    [tracker.STORAGE_KEY]: JSON.stringify({ version: 1, tasks: threeTasks() }),
  });
  const page = createPage({ storage: store });

  dispatchClick(page, findAction(page.list, 'delete')[0], 1);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['File taxes', 'Book the offsite'],
  );
  assert.deepEqual(
    JSON.parse(page.store.data[tracker.STORAGE_KEY]).tasks.map((item: Task) => item.id),
    ['b', 'c'],
  );

  const movedUp = focused(page);
  assert.equal(movedUp.getAttribute('data-action'), 'delete');
  assert.equal(row(movedUp).getAttribute('data-id'), 'b');
  dispatchClick(page, movedUp, 2);
  assert.equal(page.list.children.length, 2);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['File taxes', 'Book the offsite'],
  );
  assert.deepEqual(
    JSON.parse(page.store.data[tracker.STORAGE_KEY]).tasks.map((item: Task) => item.id),
    ['b', 'c'],
  );
  assert.equal(page.doc.activeElement, movedUp);

  dispatchClick(page, findAction(page.list, 'delete')[1], 0);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['File taxes'],
  );
  assert.deepEqual(
    JSON.parse(page.store.data[tracker.STORAGE_KEY]).tasks.map((item: Task) => item.id),
    ['b'],
  );
  assert.equal(row(page.doc.activeElement).getAttribute('data-id'), 'b');
});

test('a click that is not Delete does not remove a task', () => {
  const store = memoryStorage({
    [tracker.STORAGE_KEY]: JSON.stringify({ version: 1, tasks: threeTasks().slice(0, 2) }),
  });
  const page = createPage({ storage: store });
  const before = page.store.data[tracker.STORAGE_KEY];
  dispatchClick(page, findAction(page.list, 'toggle-done')[0]);
  dispatchClick(page, findAll(page.list, 'task-title')[0]);
  dispatchClick(page, {
    parentNode: null,
    getAttribute(name) {
      if (name === 'data-action') {
        return 'delete';
      }
      if (name === 'data-id') {
        return 'missing';
      }
      return null;
    },
  });

  assert.equal(page.list.children.length, 2);
  assert.deepEqual(
    findAll(page.list, 'task-title').map((node) => node.textContent),
    ['Prepare Q1 report', 'File taxes'],
  );
  assert.equal(page.list.children[1].className, 'task is-done');
  assert.equal(page.store.data[tracker.STORAGE_KEY], before);
  assert.equal(page.status.textContent, '');
  assert.equal(page.doc.activeElement, page.title);
});

test('the Delete name keeps user text as text', () => {
  const page = createPage();
  page.title.value = '<img src=x onerror=alert(1)>';
  page.owner.value = '<script>alert(1)</script>';
  page.due.value = '2026-12-20';
  page.submit();

  const button = findAction(page.list, 'delete')[0];
  assert.equal(button.getAttribute('aria-label'), null);
  assert.equal(JSON.stringify(button.attributes).includes('<img'), false);
  assert.equal(JSON.stringify(button.attributes).includes('<script'), false);
  assert.equal(
    findAll(page.list, 'task-delete-name')[0].textContent,
    'Delete task <img src=x onerror=alert(1)>',
  );
  assert.equal(findAll(page.list, 'task-title')[0].textContent, '<img src=x onerror=alert(1)>');
  assert.equal(findAll(page.list, 'task-delete-text')[0].textContent, 'Delete');
});

test('deleting still removes the task when storage cannot be written', () => {
  const blocked = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let page!: Page;
  try {
    page = createPage({ storage: blocked });
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    page.title.value = 'Second task';
    page.owner.value = 'Priya';
    page.due.value = '2026-12-20';
    page.submit();
    dispatchClick(page, findAction(page.list, 'delete')[0]);
  } finally {
    console.warn = original;
  }
  assert.equal(page.list.children.length, 1);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'Second task');
  assert.equal(findAll(page.list, 'task-delete-name')[0].textContent, 'Delete task Second task');
  assert.equal(page.notice.hidden, false);
  assert.equal(page.notice.textContent, "Tasks can't be saved in this browser.");
  assert.equal(focused(page).getAttribute('data-action'), 'delete');
  assert.ok(warnings.includes('Task tracker storage is unavailable.'));
});

test('deleting does not replace a corrupt payload whose backup failed', () => {
  const raw = '{bad';
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const write = store.setItem.bind(store);
  store.setItem = (key, value) => {
    if (String(key).startsWith(tracker.STORAGE_KEY + '.corrupt-')) {
      throw new Error('quota');
    }
    write(key, value);
  };
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let page!: Page;
  try {
    page = createPage({ storage: store, now: () => 1000 });
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    page.title.value = 'Second task';
    page.owner.value = 'Priya';
    page.due.value = '2026-12-20';
    page.submit();
    dispatchClick(page, findAll(page.list, 'task-delete-text')[0]);
  } finally {
    console.warn = original;
  }
  assert.equal(page.list.children.length, 1);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'Second task');
  assert.equal(page.notice.hidden, false);
  assert.equal(page.notice.textContent, "Tasks can't be saved in this browser.");
  assert.equal(page.store.data[tracker.STORAGE_KEY], raw);
  assert.equal(corruptKeys(page.store).length, 0);
  assert.ok(warnings.includes('Task tracker storage is unavailable.'));

  console.warn = (message) => warnings.push(message);
  try {
    dispatchClick(page, findAction(page.list, 'delete')[0]);
  } finally {
    console.warn = original;
  }
  assert.equal(page.list.children.length, 0);
  assert.equal(page.empty.textContent, 'No tasks yet.');
  assert.equal(page.notice.hidden, false);
  assert.equal(page.store.data[tracker.STORAGE_KEY], raw);
  assert.equal(corruptKeys(page.store).length, 0);
  assert.equal(page.doc.activeElement, page.title);
});

test('deleting saves and hides the notice once a corrupt backup can be written', () => {
  const raw = '{bad';
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const write = store.setItem.bind(store);
  let blockBackup = true;
  store.setItem = (key, value) => {
    if (blockBackup && String(key).startsWith(tracker.STORAGE_KEY + '.corrupt-')) {
      throw new Error('quota');
    }
    write(key, value);
  };
  const original = console.warn;
  console.warn = () => {};
  let page!: Page;
  try {
    page = createPage({ storage: store, now: () => 1000 });
    assert.equal(page.notice.hidden, false);
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    page.title.value = 'Second task';
    page.owner.value = 'Priya';
    page.due.value = '2026-12-20';
    page.submit();
    assert.equal(page.notice.hidden, false);
    assert.equal(page.store.data[tracker.STORAGE_KEY], raw);

    blockBackup = false;
    dispatchClick(page, findAction(page.list, 'delete')[0]);
  } finally {
    console.warn = original;
  }
  assert.equal(page.notice.hidden, true);
  assert.equal(page.list.children.length, 1);
  assert.equal(findAll(page.list, 'task-title')[0].textContent, 'Second task');
  assert.equal(page.store.data[tracker.STORAGE_KEY + '.corrupt-1000'], raw);
  const saved = JSON.parse(page.store.data[tracker.STORAGE_KEY]);
  assert.equal(saved.version, 1);
  assert.deepEqual(saved.tasks.map((item: Task) => item.title), ['Second task']);
  assert.equal(saved.tasks[0].owner, 'Priya');
  assert.equal(saved.tasks[0].dueDate, '2026-12-20');
  assert.equal(saved.tasks[0].done, false);

  const reloaded = createPage({ storage: store });
  assert.equal(reloaded.notice.hidden, true);
  assert.deepEqual(
    findAll(reloaded.list, 'task-title').map((node) => node.textContent),
    ['Second task'],
  );
  assert.equal(findAll(reloaded.list, 'task-delete-name')[0].textContent, 'Delete task Second task');
});
