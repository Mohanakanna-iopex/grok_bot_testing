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

  function boot() {
    api.mount(document);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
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

    if (typeof source.title !== 'string' || title.length < 1) {
      errors.title = 'Enter a title.';
    } else if (title.length > TITLE_MAX) {
      errors.title = 'Title must be 200 characters or fewer.';
    }
    if (typeof source.owner !== 'string' || owner.length < 1) {
      errors.owner = 'Enter an owner.';
    } else if (owner.length > OWNER_MAX) {
      errors.owner = 'Owner must be 100 characters or fewer.';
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
    const title = typeof value.title === 'string' ? value.title.trim() : '';
    const owner = typeof value.owner === 'string' ? value.owner.trim() : '';
    if (title.length < 1 || title.length > TITLE_MAX) {
      return null;
    }
    if (owner.length < 1 || owner.length > OWNER_MAX) {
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
      title: title,
      owner: owner,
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
    const seenIds = Object.create(null);
    let dropped = 0;
    for (let i = 0; i < data.tasks.length; i += 1) {
      const task = normalizeTask(data.tasks[i]);
      if (!task || seenIds[task.id]) {
        dropped += 1;
      } else {
        seenIds[task.id] = true;
        tasks.push(task);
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

  // Backup keys stay `iopexTaskTracker.v1.corrupt-<stamp>` (§4.3). The same raw
  // payload is stored once so reloads do not fill the quota (#10).
  function corruptBackupKey(stamp) {
    return STORAGE_KEY + '.corrupt-' + stamp;
  }

  function storageKeys(store) {
    if (!store || typeof store.key !== 'function' || typeof store.length !== 'number') {
      return [];
    }
    const keys = [];
    const count = store.length;
    for (let i = 0; i < count; i += 1) {
      let key = null;
      try {
        key = store.key(i);
      } catch (err) {
        key = null;
      }
      if (typeof key === 'string') {
        keys.push(key);
      }
    }
    return keys;
  }

  function hasIdenticalCorruptBackup(store, raw) {
    const prefix = STORAGE_KEY + '.corrupt-';
    const keys = storageKeys(store);
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i].indexOf(prefix) !== 0) {
        continue;
      }
      try {
        if (store.getItem(keys[i]) === raw) {
          return true;
        }
      } catch (err) {
        // Skip a backup that cannot be read and keep looking.
      }
    }
    return false;
  }

  // Returns true when a copy of raw is stored. A failed write returns false so the
  // caller can refuse to replace the main key (§4.3).
  function writeCorruptBackup(store, raw, now) {
    if (!store || typeof store.setItem !== 'function') {
      return false;
    }
    if (hasIdenticalCorruptBackup(store, raw)) {
      return true;
    }
    const stamp = typeof now === 'function' ? now() : Date.now();
    const baseKey = corruptBackupKey(stamp);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const key = attempt === 0 ? baseKey : baseKey + '-' + attempt;
      try {
        if (typeof store.getItem === 'function') {
          const existing = store.getItem(key);
          if (existing === raw) {
            return true;
          }
          if (existing != null) {
            continue;
          }
        }
        store.setItem(key, raw);
        return true;
      } catch (err) {
        console.warn('Task tracker storage is unavailable.');
        return false;
      }
    }
    console.warn('Task tracker storage is unavailable.');
    return false;
  }

  // Reads STORAGE_KEY and never writes it. An unknown version keeps persist false
  // so the page does not save until the user edits (#5).
  function readStoredState(storage, now) {
    const store = storage || defaultStorage();
    if (!store || typeof store.getItem !== 'function') {
      console.warn('Task tracker storage is unavailable.');
      return { tasks: [], persist: false, available: false };
    }

    let raw;
    try {
      raw = store.getItem(STORAGE_KEY);
    } catch (err) {
      console.warn('Task tracker storage is unavailable.');
      return { tasks: [], persist: false, available: false };
    }

    if (raw == null) {
      return { tasks: [], persist: true, available: true };
    }

    const parsed = parseStoredEnvelope(raw);
    if (parsed.warning) {
      console.warn(parsed.warning);
    }
    let backedUp = true;
    if (parsed.backup) {
      backedUp = writeCorruptBackup(store, raw, now);
    }
    return {
      tasks: parsed.tasks,
      persist: parsed.persist && backedUp,
      available: true,
      // The main key still holds data we could not copy. Do not replace it on edit.
      keepStoredRaw: parsed.backup && !backedUp,
    };
  }

  function loadTasks(storage, now) {
    return readStoredState(storage, now).tasks;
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

  const FIELD_ORDER = ['title', 'owner', 'dueDate'];

  const FORM_FIELDS = [
    { key: 'title', inputId: 'task-title', errorId: 'task-title-error' },
    { key: 'owner', inputId: 'task-owner', errorId: 'task-owner-error' },
    { key: 'dueDate', inputId: 'task-due', errorId: 'task-due-error' },
  ];

  function firstInvalidField(errors) {
    for (let i = 0; i < FIELD_ORDER.length; i += 1) {
      const field = FIELD_ORDER[i];
      if (errors && errors[field]) {
        return field;
      }
    }
    return '';
  }

  function applyAddSubmission(tasks, input, deps) {
    const validation = validateTaskInput(input);
    if (!validation.ok) {
      return {
        ok: false,
        task: null,
        errors: validation.errors,
        focus: firstInvalidField(validation.errors),
        announcement: '',
      };
    }
    const task = addTask(tasks, input, deps);
    if (!task) {
      return {
        ok: false,
        task: null,
        errors: validation.errors,
        focus: '',
        announcement: '',
      };
    }
    return {
      ok: true,
      task: task,
      errors: {},
      focus: 'title',
      announcement: 'Task added',
    };
  }

  function taskIdFromNode(node) {
    let current = node;
    while (current) {
      if (typeof current.getAttribute === 'function') {
        const id = current.getAttribute('data-id');
        if (id) {
          return id;
        }
      }
      current = current.parentNode;
    }
    return '';
  }

  function controlFromNode(node, action) {
    let current = node;
    while (current) {
      if (typeof current.getAttribute === 'function' && current.getAttribute('data-action') === action) {
        return current;
      }
      current = current.parentNode;
    }
    return null;
  }

  function adjacentRowId(row, direction) {
    if (!row || !row.parentNode || !row.parentNode.children) {
      return '';
    }
    const siblings = row.parentNode.children;
    let index = -1;
    for (let i = 0; i < siblings.length; i += 1) {
      if (siblings[i] === row) {
        index = i;
        break;
      }
    }
    const neighbor = index < 0 ? null : siblings[index + direction];
    if (!neighbor || typeof neighbor.getAttribute !== 'function') {
      return '';
    }
    return neighbor.getAttribute('data-id') || '';
  }

  function findByAction(root, action) {
    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) {
        continue;
      }
      if (typeof node.getAttribute === 'function' && node.getAttribute('data-action') === action) {
        return node;
      }
      const children = node.children;
      if (!children) {
        continue;
      }
      for (let i = children.length - 1; i >= 0; i -= 1) {
        stack.push(children[i]);
      }
    }
    return null;
  }

  function rowById(list, id) {
    if (!list || !list.children) {
      return null;
    }
    for (let i = 0; i < list.children.length; i += 1) {
      const row = list.children[i];
      if (row && typeof row.getAttribute === 'function' && row.getAttribute('data-id') === id) {
        return row;
      }
    }
    return null;
  }

  function labeledValue(doc, parent, label, className, value) {
    const caption = doc.createElement('span');
    caption.className = 'visually-hidden';
    caption.textContent = label;
    const text = doc.createElement('span');
    text.className = className;
    text.textContent = value;
    parent.appendChild(caption);
    parent.appendChild(text);
  }

  function createDoneControl(doc, task) {
    const label = doc.createElement('label');
    label.className = 'task-done';

    const checkbox = doc.createElement('input');
    checkbox.className = 'task-done-input';
    checkbox.type = 'checkbox';
    checkbox.checked = task.done === true;
    checkbox.setAttribute('type', 'checkbox');
    checkbox.setAttribute('data-action', 'toggle-done');

    const name = doc.createElement('span');
    name.className = 'task-done-name visually-hidden';
    name.textContent = 'Mark "' + task.title + '" as done';

    const visible = doc.createElement('span');
    visible.className = 'task-done-text';
    visible.setAttribute('aria-hidden', 'true');
    visible.textContent = 'Done';

    label.appendChild(checkbox);
    label.appendChild(name);
    label.appendChild(visible);
    return label;
  }

  // Visible text is "Delete". The accessible name is the design string
  // "Delete task <title>", and the title is written only with textContent.
  function createDeleteControl(doc, task) {
    const button = doc.createElement('button');
    button.className = 'task-delete';
    button.type = 'button';
    button.setAttribute('type', 'button');
    button.setAttribute('data-action', 'delete');

    const name = doc.createElement('span');
    name.className = 'task-delete-name visually-hidden';
    name.textContent = 'Delete task ' + task.title;

    const visible = doc.createElement('span');
    visible.className = 'task-delete-text';
    visible.setAttribute('aria-hidden', 'true');
    visible.textContent = 'Delete';

    button.appendChild(name);
    button.appendChild(visible);
    return button;
  }

  function createTaskRow(doc, task) {
    const item = doc.createElement('li');
    item.className = task.done ? 'task is-done' : 'task';
    item.setAttribute('data-id', task.id);

    const body = doc.createElement('div');
    body.className = 'task-body';

    const title = doc.createElement('p');
    title.className = 'task-title';
    title.textContent = task.title;

    const meta = doc.createElement('p');
    meta.className = 'task-meta';
    labeledValue(doc, meta, 'Owner ', 'task-owner', task.owner);
    meta.appendChild(doc.createTextNode(' · '));
    labeledValue(doc, meta, 'Due ', 'task-due', task.dueDate);

    body.appendChild(title);
    body.appendChild(meta);
    item.appendChild(createDoneControl(doc, task));
    item.appendChild(body);
    item.appendChild(createDeleteControl(doc, task));
    return item;
  }

  // mount() loads saved tasks before the first render. Add, Done, and Delete each
  // call persistTasks() and keep the in-memory change when that returns false.
  function mount(doc, options) {
    const settings = options && typeof options === 'object' ? options : {};
    const storage = settings.storage;
    const loaded = readStoredState(storage, settings.now);
    const state = {
      tasks: loaded.tasks,
      currentFilter: 'all',
      // False for an unknown storage version until the user changes something.
      // Also stays false when a corrupt payload could not be backed up.
      safeToSave: loaded.persist,
      keepStoredRaw: loaded.keepStoredRaw === true,
    };
    const list = doc.getElementById('task-list');
    const empty = doc.getElementById('empty-state');
    const form = doc.getElementById('task-form');
    const status = doc.getElementById('live-status');

    function render() {
      if (!list || !empty) {
        return;
      }
      const message = emptyStateMessage(state.currentFilter, state.tasks);
      empty.hidden = message === '';
      empty.textContent = message;

      while (list.firstChild) {
        list.removeChild(list.firstChild);
      }

      const visible = filterTasks(state.tasks, state.currentFilter);
      const fragment = doc.createDocumentFragment();
      for (let i = 0; i < visible.length; i += 1) {
        fragment.appendChild(createTaskRow(doc, visible[i]));
      }
      list.appendChild(fragment);
    }

    function showErrors(errors) {
      let focusId = '';
      for (let i = 0; i < FORM_FIELDS.length; i += 1) {
        const field = FORM_FIELDS[i];
        const input = doc.getElementById(field.inputId);
        const message = errors && errors[field.key] ? errors[field.key] : '';
        const error = doc.getElementById(field.errorId);
        if (input) {
          if (message) {
            input.setAttribute('aria-invalid', 'true');
          } else {
            input.removeAttribute('aria-invalid');
          }
        }
        if (error) {
          error.hidden = message === '';
          error.textContent = message;
        }
        if (message && !focusId) {
          focusId = field.inputId;
        }
      }
      if (!focusId) {
        return;
      }
      const target = doc.getElementById(focusId);
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    }

    let announceToken = 0;

    function announce(message) {
      if (!status) {
        return;
      }
      announceToken += 1;
      const token = announceToken;
      status.textContent = '';
      if (!message) {
        return;
      }
      // A later turn lets a repeated "Task added" be announced again.
      setTimeout(function () {
        if (token === announceToken) {
          status.textContent = message;
        }
      }, 0);
    }

    function fieldValue(id) {
      const input = doc.getElementById(id);
      return input && typeof input.value === 'string' ? input.value : '';
    }

    function setStorageNotice(visible) {
      const notice = doc.getElementById('storage-notice');
      if (!notice) {
        return;
      }
      notice.hidden = !visible;
    }

    function copyStoredRaw() {
      const store = storage || defaultStorage();
      if (!store || typeof store.getItem !== 'function') {
        return false;
      }
      let raw;
      try {
        raw = store.getItem(STORAGE_KEY);
      } catch (err) {
        console.warn('Task tracker storage is unavailable.');
        return false;
      }
      if (raw == null || writeCorruptBackup(store, raw, settings.now)) {
        state.keepStoredRaw = false;
        state.safeToSave = true;
        return true;
      }
      return false;
    }

    function persistTasks() {
      if (state.keepStoredRaw && !copyStoredRaw()) {
        setStorageNotice(true);
        return false;
      }
      if (!state.safeToSave) {
        return false;
      }
      const saved = saveTasks(state.tasks, storage);
      if (!saved) {
        setStorageNotice(true);
      } else {
        setStorageNotice(false);
      }
      return saved;
    }

    if (!loaded.available || state.keepStoredRaw) {
      setStorageNotice(true);
    }

    function focusTitle() {
      const titleInput = doc.getElementById('task-title');
      if (titleInput && typeof titleInput.focus === 'function') {
        titleInput.focus();
      }
    }

    function focusDoneControl(id) {
      const row = rowById(list, id);
      const control = row ? findByAction(row, 'toggle-done') : null;
      if (control && typeof control.focus === 'function') {
        control.focus();
      }
    }

    function focusDeleteControl(id) {
      if (!id) {
        return false;
      }
      const row = rowById(list, id);
      const control = row ? findByAction(row, 'delete') : null;
      if (!control || typeof control.focus !== 'function') {
        return false;
      }
      control.focus();
      return true;
    }

    // Next row's Delete button, otherwise the previous one, otherwise Title.
    function focusAfterDelete(nextId, previousId) {
      if (focusDeleteControl(nextId)) {
        return;
      }
      if (focusDeleteControl(previousId)) {
        return;
      }
      focusTitle();
    }

    // Checking Done sets done true; unchecking reopens the task. persistTasks
    // writes that change, or returns false and shows the storage notice. The row
    // still updates in memory. Focus returns to the checkbox render replaces.
    function onTaskListChange(event) {
      const target = event && event.target;
      if (!target || typeof target.getAttribute !== 'function' || target.getAttribute('data-action') !== 'toggle-done') {
        return;
      }
      const id = taskIdFromNode(target);
      if (!id) {
        return;
      }
      const done = target.checked === true;
      if (!toggleDone(state.tasks, id, done)) {
        render();
        focusDoneControl(id);
        return;
      }
      // Same rule as add: a corrupt payload that could not be backed up stays put
      // until persistTasks can copy it. Do not clear the notice on a false return.
      if (!state.keepStoredRaw) {
        state.safeToSave = true;
      }
      persistTasks();
      render();
      focusDoneControl(id);
    }

    // Delete removes the row immediately, with no confirm dialog. persistTasks
    // writes that change, or returns false and leaves the storage notice up.
    // The row stays gone in memory either way.
    function onTaskListClick(event) {
      // A double-click's later click lands on the row that moved up under the
      // pointer. Keyboard activation reports detail 0, so Enter and Space still delete.
      if (event && event.detail > 1) {
        return;
      }
      const control = controlFromNode(event && event.target, 'delete');
      if (!control) {
        return;
      }
      const id = taskIdFromNode(control);
      if (!id) {
        return;
      }
      const row = rowById(list, id);
      const nextId = adjacentRowId(row, 1);
      const previousId = adjacentRowId(row, -1);
      if (!deleteTask(state.tasks, id)) {
        render();
        if (!focusDeleteControl(id)) {
          focusTitle();
        }
        return;
      }
      if (!state.keepStoredRaw) {
        state.safeToSave = true;
      }
      persistTasks();
      render();
      announce('Task deleted');
      focusAfterDelete(nextId, previousId);
    }

    if (list && typeof list.addEventListener === 'function') {
      list.addEventListener('change', onTaskListChange);
      list.addEventListener('click', onTaskListClick);
    }

    render();

    if (!form || typeof form.addEventListener !== 'function') {
      return;
    }

    // Inline errors cover every invalid field, including empty ones.
    form.noValidate = true;
    const repeatSubmitWindowMs = 500;
    let ignoreEmptyUntil = 0;

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const values = {
        title: fieldValue('task-title'),
        owner: fieldValue('task-owner'),
        dueDate: fieldValue('task-due'),
      };
      const allEmpty = values.title.trim() === '' && values.owner.trim() === '' && values.dueDate.trim() === '';
      // A double-click or second Enter lands after reset, with every field empty.
      // The window is short so a later empty submit still shows the inline errors.
      if (allEmpty && Date.now() < ignoreEmptyUntil) {
        focusTitle();
        return;
      }
      const result = applyAddSubmission(state.tasks, values);
      showErrors(result.errors);
      if (!result.ok) {
        ignoreEmptyUntil = 0;
        announce('');
        return;
      }
      ignoreEmptyUntil = Date.now() + repeatSubmitWindowMs;
      if (!state.keepStoredRaw) {
        state.safeToSave = true;
      }
      persistTasks();
      render();
      if (typeof form.reset === 'function') {
        form.reset();
      }
      announce(result.announcement);
      focusTitle();
    });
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
    applyAddSubmission: applyAddSubmission,
    toggleDone: toggleDone,
    deleteTask: deleteTask,
    emptyStateMessage: emptyStateMessage,
    parseStoredEnvelope: parseStoredEnvelope,
    corruptBackupKey: corruptBackupKey,
    readStoredState: readStoredState,
    loadTasks: loadTasks,
    saveTasks: saveTasks,
    mount: mount,
  });
});
