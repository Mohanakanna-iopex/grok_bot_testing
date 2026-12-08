(function (root, factory) {
  'use strict';

  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }

  root.TaskTracker = api;

  if (typeof document === 'undefined') {
    return;
  }

  // --- State ---
  // #5 replaces the empty list with loadTasks(). Filter stays "all" on each load (#7).

  const state = {
    tasks: [],
    currentFilter: 'all',
  };

  // --- View ---
  // User-entered text is assigned with textContent only. #2–#7 add rows inside render().

  function render() {
    const list = document.getElementById('task-list');
    const empty = document.getElementById('empty-state');
    if (!list || !empty) {
      return;
    }

    while (list.firstChild) {
      list.removeChild(list.firstChild);
    }

    const message = api.emptyStateMessage(state.currentFilter, state.tasks);
    empty.hidden = message === '';
    empty.textContent = message;
  }

  // --- Controller ---
  // #2 handles submit (validate, addTask, saveTasks, render).
  // #3/#4 handle list change/click. #7 handles filter change.

  function init() {
    render();

    const form = document.getElementById('task-form');
    if (!form) {
      return;
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STORAGE_KEY = 'iopexTaskTracker.v1';
  const STORAGE_VERSION = 1;
  const TITLE_MAX = 200;
  const OWNER_MAX = 100;
  const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

  // --- Domain ---

  function todayLocalISO(now) {
    const date = now instanceof Date ? now : new Date();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + month + '-' + day;
  }

  function isRealISODate(value) {
    if (typeof value !== 'string') {
      return false;
    }
    const match = ISO_DATE.exec(value);
    if (!match) {
      return false;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function isOverdue(task, today) {
    const day = typeof today === 'string' ? today : todayLocalISO();
    return Boolean(task) && !task.done && typeof task.dueDate === 'string' && task.dueDate < day;
  }

  function filterTasks(tasks, filter) {
    if (!Array.isArray(tasks)) {
      return [];
    }
    if (filter === 'open') {
      return tasks.filter(function (task) {
        return !task.done;
      });
    }
    if (filter === 'done') {
      return tasks.filter(function (task) {
        return task.done;
      });
    }
    return tasks.slice();
  }

  function validateTaskInput(input) {
    const source = input && typeof input === 'object' ? input : {};
    const title = typeof source.title === 'string' ? source.title.trim() : '';
    const owner = typeof source.owner === 'string' ? source.owner.trim() : '';
    const errors = {};

    if (title.length < 1 || title.length > TITLE_MAX) {
      errors.title = 'Enter a title.';
    }
    if (owner.length < 1 || owner.length > OWNER_MAX) {
      errors.owner = 'Enter an owner.';
    }
    if (!isRealISODate(source.dueDate)) {
      errors.dueDate = 'Choose a due date.';
    }

    return {
      ok: Object.keys(errors).length === 0,
      errors: errors,
    };
  }

  function createId() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch (err) {
      // Fall through to the non-secure id used on file:// and older browsers.
    }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function createTask(input, deps) {
    const options = deps || {};
    return {
      id: options.id || createId(),
      title: input.title.trim(),
      owner: input.owner.trim(),
      dueDate: input.dueDate,
      done: false,
      createdAt: typeof options.now === 'number' ? options.now : Date.now(),
    };
  }

  function addTask(tasks, input, deps) {
    if (!validateTaskInput(input).ok) {
      return null;
    }
    const task = createTask(input, deps);
    tasks.push(task);
    return task;
  }

  function toggleDone(tasks, id, done) {
    const task = findTask(tasks, id);
    if (!task) {
      return false;
    }
    task.done = typeof done === 'boolean' ? done : !task.done;
    return true;
  }

  function deleteTask(tasks, id) {
    const index = findTaskIndex(tasks, id);
    if (index === -1) {
      return false;
    }
    tasks.splice(index, 1);
    return true;
  }

  function findTask(tasks, id) {
    const index = findTaskIndex(tasks, id);
    return index === -1 ? null : tasks[index];
  }

  function findTaskIndex(tasks, id) {
    if (!Array.isArray(tasks)) {
      return -1;
    }
    for (let i = 0; i < tasks.length; i += 1) {
      if (tasks[i] && tasks[i].id === id) {
        return i;
      }
    }
    return -1;
  }

  function emptyStateMessage(filter, tasks) {
    if (filterTasks(tasks, filter).length > 0) {
      return '';
    }
    if (filter === 'open') {
      return 'No open tasks.';
    }
    if (filter === 'done') {
      return 'No done tasks.';
    }
    return 'No tasks yet.';
  }

  // --- Storage ---

  function defaultStorage() {
    try {
      if (typeof localStorage === 'undefined') {
        return null;
      }
      return localStorage;
    } catch (err) {
      return null;
    }
  }

  function normalizeTask(value) {
    if (!value || typeof value !== 'object') {
      return null;
    }
    if (typeof value.id !== 'string' || value.id.length === 0) {
      return null;
    }
    if (typeof value.title !== 'string' || value.title.trim().length === 0) {
      return null;
    }
    if (typeof value.owner !== 'string' || value.owner.trim().length === 0) {
      return null;
    }
    if (!isRealISODate(value.dueDate)) {
      return null;
    }
    if (typeof value.done !== 'boolean') {
      return null;
    }
    return {
      id: value.id,
      title: value.title.trim(),
      owner: value.owner.trim(),
      dueDate: value.dueDate,
      done: value.done,
      createdAt: typeof value.createdAt === 'number' && Number.isFinite(value.createdAt) ? value.createdAt : 0,
    };
  }

  function parseStoredEnvelope(raw) {
    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      return corrupt();
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return corrupt();
    }

    if (data.version !== STORAGE_VERSION) {
      return {
        tasks: [],
        warning: 'Ignoring task tracker data from an unsupported version.',
        backup: false,
        persist: false,
      };
    }

    if (!Array.isArray(data.tasks)) {
      return corrupt();
    }

    const tasks = [];
    let dropped = 0;
    for (let i = 0; i < data.tasks.length; i += 1) {
      const task = normalizeTask(data.tasks[i]);
      if (task) {
        tasks.push(task);
      } else {
        dropped += 1;
      }
    }

    return {
      tasks: tasks,
      warning: dropped ? 'Dropped invalid task tracker entries.' : '',
      backup: false,
      persist: true,
    };
  }

  function corrupt() {
    return {
      tasks: [],
      warning: 'Ignoring corrupt task tracker data.',
      backup: true,
      persist: true,
    };
  }

  // Reads STORAGE_KEY and never writes it. An unknown version returns [] with
  // parseStoredEnvelope().persist === false; do not save until the user edits (#5).
  function loadTasks(storage, now) {
    const store = storage || defaultStorage();
    if (!store || typeof store.getItem !== 'function') {
      console.warn('Task tracker storage is unavailable.');
      return [];
    }

    let raw;
    try {
      raw = store.getItem(STORAGE_KEY);
    } catch (err) {
      console.warn('Task tracker storage is unavailable.');
      return [];
    }

    if (raw == null) {
      return [];
    }

    const parsed = parseStoredEnvelope(raw);
    if (parsed.warning) {
      console.warn(parsed.warning);
    }
    if (parsed.backup && typeof store.setItem === 'function') {
      try {
        const stamp = typeof now === 'function' ? now() : Date.now();
        store.setItem(STORAGE_KEY + '.corrupt-' + stamp, raw);
      } catch (err) {
        console.warn('Task tracker storage is unavailable.');
      }
    }
    return parsed.tasks;
  }

  function saveTasks(tasks, storage) {
    const store = storage || defaultStorage();
    if (!store || typeof store.setItem !== 'function') {
      console.warn('Task tracker storage is unavailable.');
      return false;
    }
    try {
      store.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, tasks: tasks }));
      return true;
    } catch (err) {
      console.warn('Task tracker storage is unavailable.');
      return false;
    }
  }

  return Object.freeze({
    STORAGE_KEY: STORAGE_KEY,
    STORAGE_VERSION: STORAGE_VERSION,
    todayLocalISO: todayLocalISO,
    isOverdue: isOverdue,
    filterTasks: filterTasks,
    validateTaskInput: validateTaskInput,
    createTask: createTask,
    addTask: addTask,
    toggleDone: toggleDone,
    deleteTask: deleteTask,
    emptyStateMessage: emptyStateMessage,
    parseStoredEnvelope: parseStoredEnvelope,
    loadTasks: loadTasks,
    saveTasks: saveTasks,
  });
});
