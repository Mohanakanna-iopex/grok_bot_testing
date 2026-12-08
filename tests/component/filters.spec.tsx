// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { TaskTrackerApp } from '../../components/TaskTrackerApp';
import type { Task } from '../../lib/domain';
import { STORAGE_KEY, type StorageLike } from '../../lib/storage';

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

function envelope(tasks: Task[]): string {
  return JSON.stringify({ version: 1, tasks });
}

function radio(name: 'All' | 'Open' | 'Done'): HTMLInputElement {
  return screen.getByRole('radio', { name }) as HTMLInputElement;
}

function liveText(): string {
  return document.getElementById('live-status')?.textContent || '';
}

const seeded = [
  task({ id: 'a', title: 'Prepare Q1 report', done: false }),
  task({ id: 'b', title: 'File taxes', owner: 'Amir', done: true, createdAt: 2 }),
  task({ id: 'c', title: 'Book the offsite', owner: 'Lina', dueDate: '2026-11-02', done: false, createdAt: 3 }),
];

afterEach(() => {
  cleanup();
});

test('#7.1 the filter is a Show fieldset of All, Open and Done radios', () => {
  render(<TaskTrackerApp storage={memoryStorage()} />);
  const filter = document.getElementById('filter');
  expect(filter?.tagName).toBe('FIELDSET');
  expect(filter?.querySelector('legend')?.textContent).toBe('Show');
  expect(screen.getByRole('group', { name: 'Show' })).toBe(filter);
  expect(radio('All').value).toBe('all');
  expect(radio('Open').value).toBe('open');
  expect(radio('Done').value).toBe('done');
  expect(radio('All').name).toBe('filter');
  expect(radio('Open').name).toBe('filter');
  expect(radio('Done').name).toBe('filter');
  const counts = document.getElementById('task-counts');
  expect(counts?.getAttribute('aria-live')).toBeNull();
  expect(counts?.getAttribute('role')).toBeNull();
});

test('#7.2 All is selected on load and every task is shown, and a reload returns to All', () => {
  const store = memoryStorage({ [STORAGE_KEY]: envelope(seeded) });
  const view = render(<TaskTrackerApp storage={store} />);
  expect(radio('All').checked).toBe(true);
  expect(radio('Open').checked).toBe(false);
  expect(screen.getByText('Prepare Q1 report')).toBeTruthy();
  expect(screen.getByText('File taxes')).toBeTruthy();
  expect(screen.getByText('Book the offsite')).toBeTruthy();
  expect(document.getElementById('task-counts')?.textContent).toBe('3 tasks · 2 open · 1 done');
  expect(document.getElementById('empty-state')?.hidden).toBe(true);
  expect(liveText()).toBe('');

  fireEvent.click(radio('Done'));
  expect(radio('Done').checked).toBe(true);
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  expect(screen.getByText('File taxes')).toBeTruthy();
  expect(liveText()).toBe('');
  expect(document.getElementById('task-counts')?.textContent).toBe('3 tasks · 2 open · 1 done');

  view.unmount();
  render(<TaskTrackerApp storage={store} />);
  expect(radio('All').checked).toBe(true);
  expect(screen.getByText('Prepare Q1 report')).toBeTruthy();
  expect(screen.getByText('File taxes')).toBeTruthy();
  expect(screen.getByText('Book the offsite')).toBeTruthy();
  expect(Object.keys(store.data).some((key) => key.toLowerCase().includes('filter'))).toBe(false);
});

test('#7.3 Open shows only tasks that are not done', () => {
  render(<TaskTrackerApp storage={memoryStorage({ [STORAGE_KEY]: envelope(seeded) })} />);
  fireEvent.click(radio('Open'));
  expect(screen.getByText('Prepare Q1 report')).toBeTruthy();
  expect(screen.getByText('Book the offsite')).toBeTruthy();
  expect(screen.queryByText('File taxes')).toBeNull();
  expect(document.getElementById('empty-state')?.hidden).toBe(true);
  expect(liveText()).toBe('');
});

test('#7.4 Done shows only done tasks, and an empty Done list says so', () => {
  const openOnly = [task({ id: 'a', title: 'Prepare Q1 report', done: false })];
  render(<TaskTrackerApp storage={memoryStorage({ [STORAGE_KEY]: envelope(openOnly) })} />);
  fireEvent.click(radio('Done'));
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  expect(document.getElementById('empty-state')?.hidden).toBe(false);
  expect(document.getElementById('empty-state')?.textContent).toBe('No done tasks.');
  expect(document.getElementById('task-counts')?.textContent).toBe('1 task · 1 open · 0 done');
});

test('#7.5 All shows every task again', () => {
  render(<TaskTrackerApp storage={memoryStorage({ [STORAGE_KEY]: envelope(seeded) })} />);
  fireEvent.click(radio('Open'));
  expect(screen.queryByText('File taxes')).toBeNull();
  fireEvent.click(radio('All'));
  expect(radio('All').checked).toBe(true);
  expect(screen.getByText('Prepare Q1 report')).toBeTruthy();
  expect(screen.getByText('File taxes')).toBeTruthy();
  expect(screen.getByText('Book the offsite')).toBeTruthy();
});

test('an empty list says there are no tasks yet, and Open with only done tasks says there are none open', () => {
  const store = memoryStorage();
  const view = render(<TaskTrackerApp storage={store} />);
  expect(document.getElementById('empty-state')?.textContent).toBe('No tasks yet.');
  expect(document.getElementById('task-counts')?.textContent).toBe('0 tasks · 0 open · 0 done');
  view.unmount();

  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: envelope([task({ id: 'b', title: 'File taxes', done: true })]),
      })}
    />,
  );
  fireEvent.click(radio('Open'));
  expect(document.getElementById('empty-state')?.textContent).toBe('No open tasks.');
  expect(screen.queryByRole('checkbox')).toBeNull();
});

test('adding while Done stays selected keeps the task, hides it, and still counts it', async () => {
  const store = memoryStorage({
    [STORAGE_KEY]: envelope([task({ id: 'b', title: 'File taxes', done: true })]),
  });
  render(<TaskTrackerApp storage={store} />);
  fireEvent.click(radio('Done'));
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Book the offsite' } });
  fireEvent.change(screen.getByLabelText('Owner'), { target: { value: 'Lina' } });
  fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-11-02' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

  expect(radio('Done').checked).toBe(true);
  expect(screen.queryByText('Book the offsite')).toBeNull();
  expect(screen.getByText('File taxes')).toBeTruthy();
  expect(document.getElementById('task-counts')?.textContent).toBe('2 tasks · 1 open · 1 done');
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));
  await waitFor(() => {
    expect(liveText()).toBe('Task added');
  });
  const saved = JSON.parse(store.data[STORAGE_KEY]) as { tasks: Task[] };
  expect(saved.tasks.map((item) => item.title)).toEqual(['File taxes', 'Book the offsite']);

  fireEvent.click(radio('All'));
  expect(screen.getByText('Book the offsite')).toBeTruthy();
});

test('marking the last open task done moves focus to Title', () => {
  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: envelope([
          task({ id: 'a', title: 'Prepare Q1 report', done: false }),
          task({ id: 'b', title: 'File taxes', done: true }),
        ]),
      })}
    />,
  );
  fireEvent.click(radio('Open'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' }));
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  expect(document.getElementById('empty-state')?.textContent).toBe('No open tasks.');
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));
  expect(liveText()).toBe('');
});

test('marking a task done under Open moves focus to the next visible checkbox, else the previous', () => {
  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: envelope([
          task({ id: 'a', title: 'Prepare Q1 report', done: false }),
          task({ id: 'b', title: 'File taxes', done: false, createdAt: 2 }),
          task({ id: 'c', title: 'Book the offsite', done: false, createdAt: 3 }),
        ]),
      })}
    />,
  );
  fireEvent.click(radio('Open'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "File taxes" as done' }));
  expect(screen.queryByText('File taxes')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Mark "Book the offsite" as done' }));

  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "Book the offsite" as done' }));
  expect(screen.queryByText('Book the offsite')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' }));
});

test('reopening a task under Done moves focus to the next visible checkbox', () => {
  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: envelope([
          task({ id: 'a', title: 'Prepare Q1 report', done: true }),
          task({ id: 'b', title: 'File taxes', done: true, createdAt: 2 }),
        ]),
      })}
    />,
  );
  fireEvent.click(radio('Done'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark "Prepare Q1 report" as done' }));
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Mark "File taxes" as done' }));
  expect(liveText()).toBe('');
});

test('delete under a filter moves focus to the next visible Delete button', () => {
  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: envelope([
          task({ id: 'a', title: 'Prepare Q1 report', done: false }),
          task({ id: 'b', title: 'File taxes', done: true, createdAt: 2 }),
          task({ id: 'c', title: 'Book the offsite', done: false, createdAt: 3 }),
        ]),
      })}
    />,
  );
  fireEvent.click(radio('Open'));
  fireEvent.click(screen.getByRole('button', { name: 'Delete task Prepare Q1 report' }), { detail: 1 });
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  expect(screen.queryByText('File taxes')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete task Book the offsite' }));
});

function doneBox(title: string): HTMLInputElement {
  return screen.getByRole('checkbox', { name: 'Mark "' + title + '" as done' }) as HTMLInputElement;
}

function storedDone(store: MemoryStore): Array<[string, boolean]> {
  const saved = JSON.parse(store.data[STORAGE_KEY]) as { tasks: Task[] };
  return saved.tasks.map((item) => [item.id, item.done]);
}

function fourTasks(done: boolean): Task[] {
  return ['A', 'B', 'C', 'D'].map((id, index) => task({ id, title: id, done, createdAt: index + 1 }));
}

test('a detail 2 click under Open does not toggle the task that moved under the pointer', async () => {
  const store = memoryStorage({ [STORAGE_KEY]: envelope(fourTasks(false)) });
  render(<TaskTrackerApp storage={store} />);
  fireEvent.click(radio('Open'));
  fireEvent.click(doneBox('B'), { detail: 1 });
  fireEvent.click(doneBox('C'), { detail: 2 });
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.queryByText('B')).toBeNull();
  expect(doneBox('A').checked).toBe(false);
  expect(doneBox('C').checked).toBe(false);
  expect(doneBox('D').checked).toBe(false);
  expect(storedDone(store)).toEqual([
    ['A', false],
    ['B', true],
    ['C', false],
    ['D', false],
  ]);
});

test('a detail 2 click under Done does not toggle the task that moved under the pointer', async () => {
  const store = memoryStorage({ [STORAGE_KEY]: envelope(fourTasks(true)) });
  render(<TaskTrackerApp storage={store} />);
  fireEvent.click(radio('Done'));
  const labelB = doneBox('B').closest('label');
  const labelC = doneBox('C').closest('label');
  if (!labelB || !labelC) {
    throw new Error('missing Done label');
  }
  fireEvent.click(labelB, { detail: 1 });
  fireEvent.click(labelC, { detail: 2 });
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.queryByText('B')).toBeNull();
  expect(doneBox('A').checked).toBe(true);
  expect(doneBox('C').checked).toBe(true);
  expect(doneBox('D').checked).toBe(true);
  expect(storedDone(store)).toEqual([
    ['A', true],
    ['B', false],
    ['C', true],
    ['D', true],
  ]);
});

test('a detail 0 click still marks a task done', () => {
  const store = memoryStorage({ [STORAGE_KEY]: envelope([task({ id: 'A', title: 'A', done: false })]) });
  render(<TaskTrackerApp storage={store} />);
  fireEvent.click(doneBox('A'), { detail: 0 });
  expect(doneBox('A').checked).toBe(true);
  expect(storedDone(store)).toEqual([['A', true]]);
});
