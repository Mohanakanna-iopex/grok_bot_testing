import {
  applyAddSubmission,
  deleteTask,
  emptyStateMessage,
  filterTasks,
  toggleDone,
  type Task,
} from './domain';
import {
  STORAGE_KEY,
  defaultStorage,
  readStoredState,
  saveTasks,
  writeCorruptBackup,
  type NowFn,
  type StorageLike,
} from './storage';

export type DomNode = {
  tagName?: string;
  id?: string;
  className: string;
  hidden: boolean;
  value?: string;
  textContent: string;
  type?: string;
  checked?: boolean;
  children?: DomNode[];
  parentNode: DomNode | null;
  firstChild?: DomNode | null;
  noValidate?: boolean;
  fragmentChildren?: DomNode[];
  setAttribute?: (name: string, value: string) => void;
  removeAttribute?: (name: string) => void;
  getAttribute?: (name: string) => string | null;
  addEventListener?: (type: string, listener: (event: DomEvent) => void) => void;
  focus?: () => void;
  reset?: () => void;
  appendChild?: (child: DomNode) => DomNode;
  removeChild?: (child: DomNode) => DomNode;
};

export type DomEvent = {
  target?: DomNode | null;
  detail?: number;
  preventDefault?: () => void;
};

export type MountDocument = {
  activeElement?: DomNode | null;
  getElementById: (id: string) => DomNode | null;
  createElement: (tag: string) => DomNode;
  createTextNode: (text: string) => DomNode;
  createDocumentFragment: () => DomNode;
};

export type MountOptions = {
  storage?: StorageLike | null;
  now?: NowFn;
};

type PageState = {
  tasks: Task[];
  currentFilter: string;
  safeToSave: boolean;
  keepStoredRaw: boolean;
};

const FORM_FIELDS = [
  { key: 'title', inputId: 'task-title', errorId: 'task-title-error' },
  { key: 'owner', inputId: 'task-owner', errorId: 'task-owner-error' },
  { key: 'dueDate', inputId: 'task-due', errorId: 'task-due-error' },
] as const;

function taskIdFromNode(node: DomNode | null | undefined): string {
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

function controlFromNode(node: DomNode | null | undefined, action: string): DomNode | null {
  let current = node;
  while (current) {
    if (typeof current.getAttribute === 'function' && current.getAttribute('data-action') === action) {
      return current;
    }
    current = current.parentNode;
  }
  return null;
}

function adjacentRowId(row: DomNode | null, direction: number): string {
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

function findByAction(root: DomNode | null, action: string): DomNode | null {
  const stack: Array<DomNode | null | undefined> = [root];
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

function rowById(list: DomNode | null, id: string): DomNode | null {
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

function labeledValue(doc: MountDocument, parent: DomNode, label: string, className: string, value: string): void {
  const caption = doc.createElement('span');
  caption.className = 'visually-hidden';
  caption.textContent = label;
  const text = doc.createElement('span');
  text.className = className;
  text.textContent = value;
  parent.appendChild?.(caption);
  parent.appendChild?.(text);
}

function createDoneControl(doc: MountDocument, task: Task): DomNode {
  const label = doc.createElement('label');
  label.className = 'task-done';

  const checkbox = doc.createElement('input');
  checkbox.className = 'task-done-input';
  checkbox.type = 'checkbox';
  checkbox.checked = task.done === true;
  checkbox.setAttribute?.('type', 'checkbox');
  checkbox.setAttribute?.('data-action', 'toggle-done');

  const name = doc.createElement('span');
  name.className = 'task-done-name visually-hidden';
  name.textContent = 'Mark "' + task.title + '" as done';

  const visible = doc.createElement('span');
  visible.className = 'task-done-text';
  visible.setAttribute?.('aria-hidden', 'true');
  visible.textContent = 'Done';

  label.appendChild?.(checkbox);
  label.appendChild?.(name);
  label.appendChild?.(visible);
  return label;
}

function createDeleteControl(doc: MountDocument, task: Task): DomNode {
  const button = doc.createElement('button');
  button.className = 'task-delete';
  button.type = 'button';
  button.setAttribute?.('type', 'button');
  button.setAttribute?.('data-action', 'delete');

  const name = doc.createElement('span');
  name.className = 'task-delete-name visually-hidden';
  name.textContent = 'Delete task ' + task.title;

  const visible = doc.createElement('span');
  visible.className = 'task-delete-text';
  visible.setAttribute?.('aria-hidden', 'true');
  visible.textContent = 'Delete';

  button.appendChild?.(name);
  button.appendChild?.(visible);
  return button;
}

function createTaskRow(doc: MountDocument, task: Task): DomNode {
  const item = doc.createElement('li');
  item.className = task.done ? 'task is-done' : 'task';
  item.setAttribute?.('data-id', task.id);

  const body = doc.createElement('div');
  body.className = 'task-body';

  const title = doc.createElement('p');
  title.className = 'task-title';
  title.textContent = task.title;

  const meta = doc.createElement('p');
  meta.className = 'task-meta';
  labeledValue(doc, meta, 'Owner ', 'task-owner', task.owner);
  meta.appendChild?.(doc.createTextNode(' · '));
  labeledValue(doc, meta, 'Due ', 'task-due', task.dueDate);

  body.appendChild?.(title);
  body.appendChild?.(meta);
  item.appendChild?.(createDoneControl(doc, task));
  item.appendChild?.(body);
  item.appendChild?.(createDeleteControl(doc, task));
  return item;
}

// Imperative page controller ported from v0.1.0 so the existing cases keep their
// contracts. React components replace this in a later PR. It is not mounted by
// the Next.js page.
export function mount(doc: MountDocument, options?: MountOptions): void {
  const settings = options && typeof options === 'object' ? options : {};
  const storage = settings.storage;
  const loaded = readStoredState(storage, settings.now);
  const state: PageState = {
    tasks: loaded.tasks,
    currentFilter: 'all',
    safeToSave: loaded.persist,
    keepStoredRaw: loaded.keepStoredRaw === true,
  };
  const list = doc.getElementById('task-list');
  const empty = doc.getElementById('empty-state');
  const form = doc.getElementById('task-form');
  const status = doc.getElementById('live-status');

  function render(): void {
    if (!list || !empty) {
      return;
    }
    const message = emptyStateMessage(state.currentFilter, state.tasks);
    empty.hidden = message === '';
    empty.textContent = message;

    while (list.firstChild && list.removeChild) {
      list.removeChild(list.firstChild);
    }

    const visible = filterTasks(state.tasks, state.currentFilter);
    const fragment = doc.createDocumentFragment();
    for (let i = 0; i < visible.length; i += 1) {
      const row = visible[i];
      if (row) {
        fragment.appendChild?.(createTaskRow(doc, row));
      }
    }
    list.appendChild?.(fragment);
  }

  function showErrors(errors: Partial<Record<(typeof FORM_FIELDS)[number]['key'], string>>): void {
    let focusId = '';
    for (let i = 0; i < FORM_FIELDS.length; i += 1) {
      const field = FORM_FIELDS[i];
      if (!field) {
        continue;
      }
      const input = doc.getElementById(field.inputId);
      const message = (errors && errors[field.key]) || '';
      const error = doc.getElementById(field.errorId);
      if (input) {
        if (message) {
          input.setAttribute?.('aria-invalid', 'true');
        } else {
          input.removeAttribute?.('aria-invalid');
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

  function announce(message: string): void {
    if (!status) {
      return;
    }
    announceToken += 1;
    const token = announceToken;
    status.textContent = '';
    if (!message) {
      return;
    }
    setTimeout(() => {
      if (token === announceToken) {
        status.textContent = message;
      }
    }, 0);
  }

  function fieldValue(id: string): string {
    const input = doc.getElementById(id);
    return input && typeof input.value === 'string' ? input.value : '';
  }

  function setStorageNotice(visible: boolean): void {
    const notice = doc.getElementById('storage-notice');
    if (!notice) {
      return;
    }
    notice.hidden = !visible;
  }

  function copyStoredRaw(): boolean {
    const store = storage || defaultStorage();
    if (!store || typeof store.getItem !== 'function') {
      return false;
    }
    let raw: string | null;
    try {
      raw = store.getItem(STORAGE_KEY);
    } catch {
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

  function persistTasks(): boolean {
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

  function focusTitle(): void {
    const titleInput = doc.getElementById('task-title');
    if (titleInput && typeof titleInput.focus === 'function') {
      titleInput.focus();
    }
  }

  function focusDoneControl(id: string): void {
    const row = rowById(list, id);
    const control = row ? findByAction(row, 'toggle-done') : null;
    if (control && typeof control.focus === 'function') {
      control.focus();
    }
  }

  function focusDeleteControl(id: string): boolean {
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

  function focusAfterDelete(nextId: string, previousId: string): void {
    if (focusDeleteControl(nextId)) {
      return;
    }
    if (focusDeleteControl(previousId)) {
      return;
    }
    focusTitle();
  }

  function onTaskListChange(event: DomEvent): void {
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
    if (!state.keepStoredRaw) {
      state.safeToSave = true;
    }
    persistTasks();
    render();
    focusDoneControl(id);
  }

  function onTaskListClick(event: DomEvent): void {
    if (event && event.detail !== undefined && event.detail > 1) {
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

  form.noValidate = true;
  const repeatSubmitWindowMs = 500;
  let ignoreEmptyUntil = 0;

  form.addEventListener('submit', (event) => {
    if (!event.preventDefault) {
      throw new TypeError('preventDefault is not a function');
    }
    event.preventDefault();
    const values = {
      title: fieldValue('task-title'),
      owner: fieldValue('task-owner'),
      dueDate: fieldValue('task-due'),
    };
    const allEmpty = values.title.trim() === '' && values.owner.trim() === '' && values.dueDate.trim() === '';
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
