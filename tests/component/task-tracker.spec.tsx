// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import HomePage from '../../app/page';
import { TaskTrackerApp } from '../../components/TaskTrackerApp';
import styles from '../../components/task-tracker.module.css';
import type { Task } from '../../lib/domain';
import { STORAGE_KEY, STORAGE_NOTICE, STORAGE_RELOAD_NOTICE, backupKey, type StorageLike } from '../../lib/storage';

type MemoryStore = StorageLike & { data: Record<string, string> };

function memoryStorage(initial?: Record<string, string>): MemoryStore {
  const data: Record<string, string> = { ...initial };
  return {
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
    setItem(key: string, value: string) {
      data[key] = String(value);
    },
    removeItem(key: string) {
      delete data[key];
    },
  };
}

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'Prepare Q1 report',
    owner: 'Priya',
    dueDate: '2026-12-15',
    done: false,
    createdAt: 1,
    ...overrides,
  };
}

function envelope(tasks: Task[], version = 1): string {
  return JSON.stringify({ version, tasks });
}

function fill(title: string, owner: string, due: string) {
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('Owner'), { target: { value: owner } });
  fireEvent.change(screen.getByLabelText('Due date'), { target: { value: due } });
}

function addTask() {
  fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
}

function liveText(): string {
  return document.getElementById('live-status')?.textContent || '';
}

function notice(): HTMLElement {
  const node = document.getElementById('storage-notice');
  if (!node) {
    throw new Error('missing storage notice');
  }
  return node;
}

afterEach(() => {
  cleanup();
});

test('the page heading stays iOPEX Task Tracker', () => {
  localStorage.clear();
  render(<HomePage />);
  expect(screen.getByRole('heading', { level: 1, name: 'iOPEX Task Tracker' })).toBeTruthy();
  expect(document.getElementById('task-form')).toBeTruthy();
  expect(document.getElementById('task-list')?.getAttribute('aria-label')).toBe('Tasks');
});

test('P1 adds a task and P4 reloads it from localStorage', async () => {
  const store = memoryStorage();
  const view = render(<TaskTrackerApp storage={store} />);
  expect(document.getElementById('empty-state')?.textContent).toBe('No tasks yet.');
  fill('  File taxes  ', '  Amir  ', '2026-04-01');
  addTask();
  expect(screen.getByText('File taxes')).toBeTruthy();
  expect(screen.getByText('Amir')).toBeTruthy();
  expect(screen.getByText('2026-04-01')).toBeTruthy();
  expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('');
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));
  await waitFor(() => {
    expect(liveText()).toBe('Task added');
  });
  const saved = JSON.parse(store.data[STORAGE_KEY]) as { version: number; tasks: Task[] };
  expect(saved.version).toBe(1);
  expect(saved.tasks[0].title).toBe('File taxes');
  expect(saved.tasks[0].owner).toBe('Amir');
  expect(saved.tasks[0].dueDate).toBe('2026-04-01');
  expect(saved.tasks[0].done).toBe(false);
  view.unmount();
  render(<TaskTrackerApp storage={store} />);
  expect(screen.getByText('File taxes')).toBeTruthy();
  expect(document.getElementById('empty-state')?.hidden).toBe(true);
});

test('invalid fields set aria-invalid and focus moves to the first one', () => {
  render(<TaskTrackerApp storage={memoryStorage()} />);
  addTask();
  const title = screen.getByLabelText('Title');
  const owner = screen.getByLabelText('Owner');
  const due = screen.getByLabelText('Due date');
  expect(title.getAttribute('aria-invalid')).toBe('true');
  expect(owner.getAttribute('aria-invalid')).toBe('true');
  expect(due.getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText('Enter a title.')).toBeTruthy();
  expect(screen.getByText('Enter an owner.')).toBeTruthy();
  expect(screen.getByText('Choose a due date.')).toBeTruthy();
  expect(document.activeElement).toBe(title);
  expect(liveText()).toBe('');

  fill('Report', 'Priya', '2026-12-15');
  fireEvent.change(owner, { target: { value: '   ' } });
  addTask();
  expect(screen.queryByText('Enter a title.')).toBeNull();
  expect(owner.getAttribute('aria-invalid')).toBe('true');
  expect(title.getAttribute('aria-invalid')).toBeNull();
  expect(document.activeElement).toBe(owner);
});

test('a repeated empty submit inside 500 ms is ignored', async () => {
  let now = 1_000_000;
  render(<TaskTrackerApp storage={memoryStorage()} now={() => now} />);
  fill('File taxes', 'Amir', '2026-04-01');
  addTask();
  await waitFor(() => {
    expect(liveText()).toBe('Task added');
  });
  document.body.focus();
  now += 499;
  addTask();
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(screen.queryByText('Enter a title.')).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));
  now += 1;
  addTask();
  expect(screen.getByText('Enter a title.')).toBeTruthy();
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(liveText()).toBe('');
});

test('P2 marks a task done and P3 deletes it with the v0.1.0 names and focus order', async () => {
  const tasks = [
    task({ id: 'a', title: 'Prepare Q1 report' }),
    task({ id: 'b', title: 'File taxes', owner: 'Amir', done: true, createdAt: 2 }),
    task({ id: 'c', title: 'Book the offsite', owner: 'Lina', dueDate: '2026-11-02', createdAt: 3 }),
  ];
  const store = memoryStorage({ [STORAGE_KEY]: envelope(tasks) });
  render(<TaskTrackerApp storage={store} />);
  expect(screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete task File taxes' })).toBeTruthy();
  const openBox = screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' });
  expect((openBox as HTMLInputElement).checked).toBe(false);
  fireEvent.click(openBox);
  expect((screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' }) as HTMLInputElement).checked).toBe(true);
  expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' }));
  expect(screen.getByText('Prepare Q1 report').className).toBe(styles.titleDone);
  const saved = JSON.parse(store.data[STORAGE_KEY]) as { tasks: Task[] };
  expect(saved.tasks[0].done).toBe(true);

  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' }));
  expect((screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' }) as HTMLInputElement).checked).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Delete task Prepare Q1 report' }), { detail: 1 });
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  await waitFor(() => {
    expect(liveText()).toBe('Task deleted');
  });
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete task File taxes' }));

  fireEvent.click(screen.getByRole('button', { name: 'Delete task Book the offsite' }), { detail: 1 });
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete task File taxes' }));

  fireEvent.click(screen.getByRole('button', { name: 'Delete task File taxes' }), { detail: 1 });
  expect(screen.queryByRole('button', { name: /Delete task/ })).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));
  const emptied = JSON.parse(store.data[STORAGE_KEY]) as { version: number; tasks: Task[] };
  expect(emptied).toEqual({ version: 1, tasks: [] });
});

test('hiding a task keeps its control, and deleting a filtered-out task still moves focus', () => {
  const store = memoryStorage({
    [STORAGE_KEY]: envelope([
      task({ id: 'a', title: 'Prepare Q1 report', done: false }),
      task({ id: 'b', title: 'File taxes', owner: 'Amir', done: true, createdAt: 2 }),
      task({ id: 'c', title: 'Book the offsite', owner: 'Lina', done: false, createdAt: 3 }),
    ]),
  });
  render(<TaskTrackerApp storage={store} />);

  fireEvent.click(screen.getByRole('radio', { name: 'Open' }));
  expect(screen.queryByText('File taxes')).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: 'All' }));
  const hiddenBox = screen.getByRole('checkbox', { name: 'Mark "File taxes" as done' });
  hiddenBox.focus();
  expect((hiddenBox as HTMLInputElement).checked).toBe(true);
  expect(document.activeElement).toBe(hiddenBox);

  fireEvent.click(screen.getByRole('radio', { name: 'Done' }));
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Delete task File taxes' }), { detail: 1 });
  expect(screen.queryByText('File taxes')).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));

  fireEvent.click(screen.getByRole('radio', { name: 'Open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete task Prepare Q1 report' }), { detail: 1 });
  expect(screen.queryByText('File taxes')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete task Book the offsite' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "Book the offsite" as done' }));
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));
});

test('a double-click does not delete the task that moves under the pointer', () => {
  const store = memoryStorage({
    [STORAGE_KEY]: envelope([
      task({ id: 'a', title: 'Prepare Q1 report' }),
      task({ id: 'b', title: 'File taxes', owner: 'Amir' }),
    ]),
  });
  render(<TaskTrackerApp storage={store} />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete task Prepare Q1 report' }), { detail: 1 });
  const moved = screen.getByRole('button', { name: 'Delete task File taxes' });
  fireEvent.click(moved, { detail: 2 });
  expect(screen.getByText('File taxes')).toBeTruthy();
  fireEvent.click(moved, { detail: 0 });
  expect(screen.queryByText('File taxes')).toBeNull();
});

test('P6 loads an existing v1 payload, including a truncated title', () => {
  const raw = envelope([
    task({ id: 'kept', title: 'Stored report', owner: 'Priya', dueDate: '2026-12-07' }),
    task({ id: 'long', title: 'z'.repeat(210) }),
  ]);
  const store = memoryStorage({ [STORAGE_KEY]: raw });
  render(<TaskTrackerApp storage={store} now={() => 15} />);
  expect(screen.getByText('Stored report')).toBeTruthy();
  expect(screen.getByText('z'.repeat(200))).toBeTruthy();
  expect(store.data[backupKey('dropped', 15)]).toBeUndefined();
  fill('File taxes', 'Amir', '2026-04-01');
  addTask();
  expect(store.data[backupKey('dropped', 15)]).toBe(raw);
  const saved = JSON.parse(store.data[STORAGE_KEY]) as { version: number; tasks: Task[] };
  expect(saved.version).toBe(1);
  expect(saved.tasks.map((item) => item.title)).toEqual(['Stored report', 'z'.repeat(200), 'File taxes']);
});

test('#16 announces a failed save and the storage notice is a live region', async () => {
  const store = memoryStorage();
  store.setItem = () => {
    throw new Error('quota');
  };
  render(<TaskTrackerApp storage={store} />);
  fill('File taxes', 'Amir', '2026-04-01');
  addTask();
  await waitFor(() => {
    expect(liveText()).toBe("Task added for this visit only. Tasks can't be saved in this browser.");
  });
  expect(liveText()).not.toBe('Task added');
  expect(notice().getAttribute('role')).toBe('status');
  expect(notice().getAttribute('aria-live')).toBe('polite');
  expect(notice().textContent).toBe(STORAGE_NOTICE);
  expect(screen.getByText('File taxes')).toBeTruthy();

  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "File taxes" as done' }));
  await waitFor(() => {
    expect(liveText()).toBe("Change not saved. Tasks can't be saved in this browser.");
  });
  expect(notice().textContent).toBe(STORAGE_NOTICE);

  fireEvent.click(screen.getByRole('button', { name: 'Delete task File taxes' }));
  await waitFor(() => {
    expect(liveText()).toBe("Task deleted for this visit only. Tasks can't be saved in this browser.");
  });
  expect(liveText()).not.toBe('Task deleted');
  expect(screen.queryByText('File taxes')).toBeNull();
  expect(notice().textContent).toBe(STORAGE_NOTICE);
});

test('a cross-tab change blocks the overwrite and asks for a reload', async () => {
  const raw = JSON.stringify({ version: 8, tasks: [task({ title: 'Future' })] });
  const other = JSON.stringify({ version: 9, tasks: [task({ id: 'other', title: 'Other tab' })] });
  const store = memoryStorage({ [STORAGE_KEY]: raw });
  render(<TaskTrackerApp storage={store} now={() => 9} />);
  expect(screen.queryByText('Future')).toBeNull();
  expect(notice().textContent).toBe('');
  store.data[STORAGE_KEY] = other;
  fill('File taxes', 'Amir', '2026-04-01');
  addTask();
  await waitFor(() => {
    expect(notice().textContent).toBe(STORAGE_RELOAD_NOTICE);
    expect(liveText()).toBe("Task added for this visit only. Tasks can't be saved in this browser.");
  });
  expect(store.data[STORAGE_KEY]).toBe(other);

  fill('Second task', 'Priya', '2026-05-02');
  addTask();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "File taxes" as done' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete task Second task' }));
  await waitFor(() => {
    expect(liveText()).toBe("Task deleted for this visit only. Tasks can't be saved in this browser.");
  });
  expect(liveText()).not.toBe('Task added');
  expect(liveText()).not.toBe('Task deleted');
  expect(store.data[STORAGE_KEY]).toBe(other);
  expect(store.data[STORAGE_KEY]).toContain('Other tab');
  expect(Object.keys(store.data).some((key) => key.includes('unsupported'))).toBe(false);
  expect(store.data[backupKey('unsupported', 9)]).toBeUndefined();
  expect(notice().textContent).toBe(STORAGE_RELOAD_NOTICE);
});

test('a failed load stays blocked and a later action does not replace the unread key', async () => {
  const raw = JSON.stringify({ version: 9, tasks: [task({ id: 'secret', title: 'Unread secret' })] });
  const data: Record<string, string> = { [STORAGE_KEY]: raw };
  let blockRead = true;
  const writes: string[] = [];
  const store: MemoryStore = {
    data,
    get length() {
      return Object.keys(data).length;
    },
    key(index: number) {
      const keys = Object.keys(data);
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    getItem() {
      if (blockRead) {
        throw new Error('blocked');
      }
      return Object.prototype.hasOwnProperty.call(data, STORAGE_KEY) ? data[STORAGE_KEY] : null;
    },
    setItem(key: string, value: string) {
      writes.push(String(key));
      data[key] = String(value);
    },
    removeItem(key: string) {
      delete data[key];
    },
  };
  render(<TaskTrackerApp storage={store} />);
  expect(notice().textContent).toBe(STORAGE_NOTICE);
  expect(screen.queryByText('Unread secret')).toBeNull();
  blockRead = false;

  fill('File taxes', 'Amir', '2026-04-01');
  addTask();
  await waitFor(() => {
    expect(liveText()).toBe("Task added for this visit only. Tasks can't be saved in this browser.");
  });
  expect(screen.getByText('File taxes')).toBeTruthy();
  expect(data[STORAGE_KEY]).toBe(raw);

  fill('Second task', 'Priya', '2026-05-02');
  addTask();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "File taxes" as done' }));
  expect(data[STORAGE_KEY]).toBe(raw);
  expect(writes).toEqual([]);
  expect(notice().textContent).toBe(STORAGE_NOTICE);
  expect(screen.queryByText('Unread secret')).toBeNull();
  expect(JSON.parse(data[STORAGE_KEY])).toMatchObject({ version: 9 });
});
