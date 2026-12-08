const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { mock, test } = require('node:test');

const tracker = require('../app.js');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function task(overrides) {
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

function memoryStorage(initial) {
  const data = Object.assign({}, initial);
  return {
    data,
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
});

test('user data is not written with HTML injection sinks', () => {
  for (const source of [html, css, appSource]) {
    assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|document\.write|\beval\s*\(/);
  }
  assert.doesNotMatch(appSource, /new Date\(\s*(task\.dueDate|value|input\.dueDate|['"])/);
  assert.match(appSource, /getFullYear\(\)/);
  assert.match(appSource, /'use strict'/);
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
  assert.deepEqual(tracker.filterTasks(tasks, 'all').map((item) => item.id), ['a', 'b', 'c']);
  assert.deepEqual(tracker.filterTasks(tasks, 'open').map((item) => item.id), ['a', 'c']);
  assert.deepEqual(tracker.filterTasks(tasks, 'done').map((item) => item.id), ['b']);
  assert.deepEqual(tracker.filterTasks(tasks, 'nope').map((item) => item.id), ['a', 'b', 'c']);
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
  const tasks = [];
  const created = tracker.addTask(tasks, { title: '  File taxes  ', owner: '  Amir  ', dueDate: '2026-04-01' }, {
    id: 'fixed-id',
    now: 1796705976238,
  });
  assert.equal(created.title, 'File taxes');
  assert.equal(created.owner, 'Amir');
  assert.equal(created.dueDate, '2026-04-01');
  assert.equal(created.done, false);
  assert.equal(created.id, 'fixed-id');
  assert.equal(created.createdAt, 1796705976238);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0], created);

  const rejected = tracker.addTask(tasks, { title: '   ', owner: 'Amir', dueDate: '2026-04-01' });
  assert.equal(rejected, null);
  assert.equal(tasks.length, 1);
});

test('toggleDone flips or sets done, and deleteTask removes by id', () => {
  const tasks = [task({ id: 'a' }), task({ id: 'b', done: true })];
  assert.equal(tracker.toggleDone(tasks, 'missing', true), false);
  assert.equal(tracker.toggleDone(tasks, 'a', true), true);
  assert.equal(tasks[0].done, true);
  assert.equal(tracker.toggleDone(tasks, 'a'), true);
  assert.equal(tasks[0].done, false);
  assert.equal(tracker.deleteTask(tasks, 'missing'), false);
  assert.equal(tracker.deleteTask(tasks, 'a'), true);
  assert.deepEqual(tasks.map((item) => item.id), ['b']);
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
  const warnings = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    assert.deepEqual(tracker.loadTasks(memoryStorage()), []);
    assert.deepEqual(tracker.loadTasks({ getItem() { throw new Error('blocked'); } }), []);
    assert.equal(tracker.saveTasks([task()], { setItem() { throw new Error('quota'); } }), false);
  } finally {
    console.warn = original;
  }
  assert.ok(warnings.length >= 2);
});

test('corrupt storage is backed up and invalid tasks are dropped', () => {
  const store = memoryStorage({ [tracker.STORAGE_KEY]: '{bad' });
  const warnings = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  let loaded;
  try {
    loaded = tracker.loadTasks(store, () => 1234);
  } finally {
    console.warn = original;
  }
  assert.deepEqual(loaded, []);
  assert.equal(store.data[tracker.STORAGE_KEY + '.corrupt-1234'], '{bad');
  assert.equal(store.data[tracker.STORAGE_KEY], '{bad');
  assert.ok(warnings.includes('Ignoring corrupt task tracker data.'));

  const mixed = tracker.parseStoredEnvelope(JSON.stringify({
    version: 1,
    tasks: [
      task(),
      { id: '', title: 'Missing id', owner: 'Priya', dueDate: '2026-12-15', done: false },
      { id: 'x', title: 'Bad date', owner: 'Priya', dueDate: '15-12-2026', done: false },
      { id: 'y', title: 'Bad done', owner: 'Priya', dueDate: '2026-12-15', done: 'false' },
    ],
  }));
  assert.equal(mixed.tasks.length, 1);
  assert.equal(mixed.tasks[0].id, 't1');
  assert.equal(mixed.backup, false);
  assert.match(mixed.warning, /invalid/i);
});

test('an unknown storage version is not overwritten on load', () => {
  const raw = JSON.stringify({ version: 2, tasks: [task()] });
  const store = memoryStorage({ [tracker.STORAGE_KEY]: raw });
  const parsed = tracker.parseStoredEnvelope(raw);
  assert.equal(parsed.persist, false);
  assert.equal(parsed.backup, false);
  assert.deepEqual(parsed.tasks, []);

  const warnings = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    assert.deepEqual(tracker.loadTasks(store, () => 99), []);
  } finally {
    console.warn = original;
  }
  assert.equal(store.data[tracker.STORAGE_KEY], raw);
  assert.equal(store.data[tracker.STORAGE_KEY + '.corrupt-99'], undefined);
  assert.ok(warnings.includes('Ignoring task tracker data from an unsupported version.'));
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
  const tasks = [];
  const created = tracker.applyAddSubmission(tasks, {
    title: '  File taxes  ',
    owner: '  Amir  ',
    dueDate: '2020-01-01',
  }, { id: 'fixed-id', now: 50 });
  assert.equal(created.ok, true);
  assert.equal(created.announcement, 'Task added');
  assert.equal(created.focus, 'title');
  assert.equal(created.task.title, 'File taxes');
  assert.equal(created.task.owner, 'Amir');
  assert.equal(created.task.dueDate, '2020-01-01');
  assert.equal(created.task.done, false);
  assert.equal(tasks.length, 1);

  const missingOwner = tracker.applyAddSubmission(tasks, {
    title: 'File taxes',
    owner: '   ',
    dueDate: '',
  });
  assert.equal(missingOwner.ok, false);
  assert.equal(missingOwner.task, null);
  assert.equal(missingOwner.focus, 'owner');
  assert.equal(missingOwner.errors.owner, 'Enter an owner.');
  assert.equal(missingOwner.errors.dueDate, 'Choose a due date.');
  assert.equal(tasks.length, 1);

  const missingTitle = tracker.applyAddSubmission(tasks, {
    title: '',
    owner: '',
    dueDate: '2026-12-15',
  });
  assert.equal(missingTitle.focus, 'title');
  assert.equal(tasks.length, 1);

  const missingDate = tracker.applyAddSubmission(tasks, {
    title: 'File taxes',
    owner: 'Amir',
    dueDate: '2026-02-31',
  });
  assert.equal(missingDate.focus, 'dueDate');
  assert.equal(missingDate.errors.dueDate, 'Choose a due date.');

  const longTitle = tracker.applyAddSubmission(tasks, {
    title: 'x'.repeat(201),
    owner: 'Amir',
    dueDate: '2026-12-15',
  });
  assert.equal(longTitle.errors.title, 'Title must be 200 characters or fewer.');
  assert.equal(tasks.length, 1);
});

function createPage() {
  const ids = new Map();

  function appendChild(child) {
    if (child && Array.isArray(child.fragmentChildren)) {
      while (child.fragmentChildren.length > 0) {
        appendChild.call(this, child.fragmentChildren.shift());
      }
      return child;
    }
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  function removeChild(child) {
    const index = this.children.indexOf(child);
    if (index === -1) {
      throw new Error('child not found');
    }
    this.children.splice(index, 1);
    child.parentNode = null;
    return child;
  }

  function make(tag) {
    const node = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      hidden: false,
      value: '',
      textContent: '',
      children: [],
      parentNode: null,
      attributes: {},
      listeners: {},
      noValidate: false,
      appendChild,
      removeChild,
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      },
      removeAttribute(name) {
        delete this.attributes[name];
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
      },
      addEventListener(type, fn) {
        if (!this.listeners[type]) {
          this.listeners[type] = [];
        }
        this.listeners[type].push(fn);
      },
      focus() {
        doc.activeElement = this;
      },
      reset() {
        const walk = (current) => {
          if (current.tagName === 'INPUT') {
            current.value = '';
          }
          current.children.forEach(walk);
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

  function register(node, id) {
    node.id = id;
    ids.set(id, node);
    return node;
  }

  const doc = {
    activeElement: null,
    getElementById(id) {
      return ids.get(id) || null;
    },
    createElement(tag) {
      return make(tag);
    },
    createTextNode(text) {
      return {
        textContent: String(text),
        className: '',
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

  function submit() {
    const event = {
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
    };
    for (const fn of form.listeners.submit || []) {
      fn(event);
    }
    return event;
  }

  tracker.mount(doc);
  return { doc, form, title, owner, due, titleError, ownerError, dueError, list, empty, status, submit };
}

function findAll(node, className, acc) {
  const found = acc || [];
  if (!node) {
    return found;
  }
  if (typeof node.className === 'string' && node.className.split(/\s+/).includes(className)) {
    found.push(node);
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

function nextTask() {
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
  mock.timers.enable({ apis: ['Date'] });
  mock.timers.setTime(1_000_000);
  try {
    const page = createPage();
    page.title.value = 'Single';
    page.owner.value = 'Asha';
    page.due.value = '2026-12-20';
    page.submit();

    const button = { id: 'add-task' };
    page.doc.activeElement = button;
    mock.timers.tick(499);
    page.submit();
    assert.equal(page.list.children.length, 1);
    assert.equal(page.titleError.hidden, true);
    assert.equal(page.doc.activeElement, page.title);

    page.doc.activeElement = button;
    mock.timers.tick(1);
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
    mock.timers.reset();
  }
});

test('adding a task does not read or write localStorage', () => {
  const stored = JSON.stringify({ version: 1, tasks: [task({ title: 'Stored' })] });
  const store = memoryStorage({ [tracker.STORAGE_KEY]: stored });
  const previous = global.localStorage;
  global.localStorage = store;
  try {
    const page = createPage();
    assert.equal(page.list.children.length, 0);
    assert.equal(page.empty.textContent, 'No tasks yet.');
    page.title.value = 'File taxes';
    page.owner.value = 'Amir';
    page.due.value = '2026-04-01';
    page.submit();
    assert.equal(findAll(page.list, 'task-title')[0].textContent, 'File taxes');
    assert.equal(store.data[tracker.STORAGE_KEY], stored);
    assert.equal(Object.keys(store.data).length, 1);
  } finally {
    if (previous === undefined) {
      delete global.localStorage;
    } else {
      global.localStorage = previous;
    }
  }
});
