import {
  applyAddSubmission,
  deleteTask,
  emptyStateMessage,
  filterTasks,
  toggleDone,
  type FieldErrors,
  type Task,
} from '../../lib/domain';
import {
  STORAGE_NOTICE,
  STORAGE_RELOAD_NOTICE,
  commitTasks,
  readStoredState,
  type NowFn,
  type PendingBackup,
  type StorageLike,
} from '../../lib/storage';

export type MountListener = (event: MountEvent) => void;

export type MountEventTarget = {
  tagName?: string;
  id?: string;
  className?: string;
  hidden?: boolean;
  value?: string;
  textContent?: string;
  type?: string;
  checked?: boolean;
  children?: MountEventTarget[];
  parentNode?: MountEventTarget | null;
  getAttribute?: (name: string) => string | null;
  focus?: () => void;
};

export type MountEvent = {
  target?: MountEventTarget | null;
  detail?: number;
  preventDefault?: () => void;
};

export type MountChild = {
  tagName?: string;
  id?: string;
  className: string;
  hidden: boolean;
  value?: string;
  textContent: string;
  type?: string;
  checked?: boolean;
  children?: MountChild[];
  parentNode: MountChild | null;
  firstChild?: MountChild | null;
  noValidate?: boolean;
  fragmentChildren?: MountChild[];
  attributes?: Record<string, string>;
  listeners?: Record<string, MountListener[]>;
  setAttribute?: (name: string, value: string) => void;
  removeAttribute?: (name: string) => void;
  getAttribute?: (name: string) => string | null;
  addEventListener?: (type: string, listener: MountListener) => void;
  focus?: () => void;
  reset?: () => void;
  appendChild?: (child: MountChild | MountFragment) => MountChild;
  removeChild?: (child: MountChild) => MountChild;
};

export type MountElement = MountChild & {
  children: MountChild[];
  setAttribute: (name: string, value: string) => void;
  removeAttribute: (name: string) => void;
  getAttribute: (name: string) => string | null;
  addEventListener: (type: string, listener: MountListener) => void;
  focus: () => void;
  reset: () => void;
  appendChild: (child: MountChild | MountFragment) => MountChild;
  removeChild: (child: MountChild) => MountChild;
};

export type MountFragment = {
  fragmentChildren: MountChild[];
  appendChild: (child: MountChild) => MountChild;
};

export type MountDocument = {
  activeElement: MountChild | { id?: string } | null;
  getElementById: (id: string) => MountElement | null;
  createElement: (tag: string) => MountElement;
  createTextNode: (text: string) => MountChild;
  createDocumentFragment: () => MountFragment;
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
  pendingBackup: PendingBackup | null;
  loadedRaw: string | null;
};

type NoticeMode = 'hidden' | 'unavailable' | 'reload';

const FORM_FIELDS = [
  { key: 'title', inputId: 'task-title', errorId: 'task-title-error' },
  { key: 'owner', inputId: 'task-owner', errorId: 'task-owner-error' },
  { key: 'dueDate', inputId: 'task-due', errorId: 'task-due-error' },
] as const;

function taskIdFromNode(node: MountEventTarget | null | undefined): string {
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

function controlFromNode(node: MountEventTarget | null | undefined, action: string): MountEventTarget | null {
  let current = node;
  while (current) {
    if (typeof current.getAttribute === 'function' && current.getAttribute('data-action') === action) {
      return current;
    }
    current = current.parentNode;
  }
  return null;
}

function adjacentRowId(row: MountChild | null, direction: number): string {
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
  const neighbor = index < 0 ? undefined : siblings[index + direction];
  if (!neighbor || typeof neighbor.getAttribute !== 'function') {
    return '';
  }
  return neighbor.getAttribute('data-id') || '';
}

function findByAction(root: MountChild | null, action: string): MountChild | null {
  const stack: Array<MountChild | null | undefined> = [root];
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

function rowById(list: MountElement | null, id: string): MountChild | null {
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

function labeledValue(doc: MountDocument, parent: MountElement, label: string, className: string, value: string): void {
  const caption = doc.createElement('span');
  caption.className = 'visually-hidden';
  caption.textContent = label;
  const text = doc.createElement('span');
  text.className = className;
  text.textContent = value;
  parent.appendChild(caption);
  parent.appendChild(text);
}

function createDoneControl(doc: MountDocument, task: Task): MountElement {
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

function createDeleteControl(doc: MountDocument, task: Task): MountElement {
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

function createTaskRow(doc: MountDocument, task: Task): MountElement {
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

// Test harness for the ported v0.1.0 cases. The Next.js page does not mount it.
// Methods are called directly so a missing DOM method fails instead of being skipped.
export function mount(doc: MountDocument, options?: MountOptions): void {
  const settings = options && typeof options === 'object' ? options : {};
  const storage = settings.storage;
  const loaded = readStoredState(storage, settings.now);
  const state: PageState = {
    tasks: loaded.tasks,
    currentFilter: 'all',
    safeToSave: loaded.persist,
    keepStoredRaw: loaded.keepStoredRaw,
    pendingBackup: loaded.pendingBackup,
    loadedRaw: loaded.loadedRaw,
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

    let child = list.firstChild;
    while (child) {
      list.removeChild(child);
      child = list.firstChild;
    }

    const visible = filterTasks(state.tasks, state.currentFilter);
    const fragment = doc.createDocumentFragment();
    for (let i = 0; i < visible.length; i += 1) {
      const row = visible[i];
      if (row) {
        fragment.appendChild(createTaskRow(doc, row));
      }
    }
    list.appendChild(fragment);
  }

  function showErrors(errors: FieldErrors): void {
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
    if (target) {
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

  function setStorageNotice(mode: NoticeMode): void {
    const notice = doc.getElementById('storage-notice');
    if (!notice) {
      return;
    }
    if (mode === 'hidden') {
      notice.hidden = true;
      return;
    }
    notice.hidden = false;
    notice.textContent = mode === 'reload' ? STORAGE_RELOAD_NOTICE : STORAGE_NOTICE;
  }

  function persistTasks(): boolean {
    const outcome = commitTasks(
      state.tasks,
      storage,
      {
        keepStoredRaw: state.keepStoredRaw,
        pendingBackup: state.pendingBackup,
        loadedRaw: state.loadedRaw,
        safeToSave: state.safeToSave,
      },
      settings.now,
    );
    state.keepStoredRaw = outcome.keepStoredRaw;
    state.pendingBackup = outcome.pendingBackup;
    state.loadedRaw = outcome.loadedRaw;
    state.safeToSave = outcome.safeToSave;
    if (outcome.saved) {
      setStorageNotice('hidden');
      return true;
    }
    if (outcome.conflict) {
      setStorageNotice('reload');
      return false;
    }
    if (!outcome.available || outcome.keepStoredRaw || outcome.attemptedSave) {
      setStorageNotice('unavailable');
    }
    return false;
  }

  if (!loaded.available || state.keepStoredRaw) {
    setStorageNotice('unavailable');
  }

  function focusTitle(): void {
    const titleInput = doc.getElementById('task-title');
    if (titleInput) {
      titleInput.focus();
    }
  }

  function focusDoneControl(id: string): void {
    const row = list ? rowById(list, id) : null;
    const control = row ? findByAction(row, 'toggle-done') : null;
    if (control && typeof control.focus === 'function') {
      control.focus();
    }
  }

  function focusDeleteControl(id: string): boolean {
    if (!id || !list) {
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

  function onTaskListChange(event: MountEvent): void {
    const target = event && event.target;
    if (!target || typeof target.getAttribute !== 'function' || target.getAttribute('data-action') !== 'toggle-done') {
      return;
    }
    const id = taskIdFromNode(target);
    if (!id) {
      return;
    }
    const done = target.checked === true;
    const toggled = toggleDone(state.tasks, id, done);
    if (!toggled.changed) {
      render();
      focusDoneControl(id);
      return;
    }
    state.tasks = toggled.tasks;
    if (!state.keepStoredRaw) {
      state.safeToSave = true;
    }
    persistTasks();
    render();
    focusDoneControl(id);
  }

  function onTaskListClick(event: MountEvent): void {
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
    const row = list ? rowById(list, id) : null;
    const nextId = adjacentRowId(row, 1);
    const previousId = adjacentRowId(row, -1);
    const removed = deleteTask(state.tasks, id);
    if (!removed.removed) {
      render();
      if (!focusDeleteControl(id)) {
        focusTitle();
      }
      return;
    }
    state.tasks = removed.tasks;
    if (!state.keepStoredRaw) {
      state.safeToSave = true;
    }
    persistTasks();
    render();
    announce('Task deleted');
    focusAfterDelete(nextId, previousId);
  }

  if (list) {
    list.addEventListener('change', onTaskListChange);
    list.addEventListener('click', onTaskListClick);
  }

  render();

  if (!form) {
    return;
  }

  form.noValidate = true;
  const repeatSubmitWindowMs = 500;
  let ignoreEmptyUntil = 0;

  form.addEventListener('submit', (event) => {
    if (typeof event.preventDefault !== 'function') {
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
    state.tasks = result.tasks;
    ignoreEmptyUntil = Date.now() + repeatSubmitWindowMs;
    if (!state.keepStoredRaw) {
      state.safeToSave = true;
    }
    persistTasks();
    render();
    form.reset();
    announce(result.announcement);
    focusTitle();
  });
}
