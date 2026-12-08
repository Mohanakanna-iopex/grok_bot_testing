// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

function doneBox(title: string): HTMLInputElement {
  return screen.getByRole('checkbox', { name: 'Mark "' + title + '" as done' }) as HTMLInputElement;
}

function doneLabel(title: string): HTMLElement {
  const label = doneBox(title).closest('label');
  if (!label) {
    throw new Error('missing Done label');
  }
  return label;
}

function fourTasks(done: boolean): Task[] {
  return ['A', 'B', 'C', 'D'].map((id, index) => task({ id, title: id, done, createdAt: index + 1 }));
}

function storedDone(store: MemoryStore): Array<[string, boolean]> {
  const saved = JSON.parse(store.data[STORAGE_KEY]) as { tasks: Task[] };
  return saved.tasks.map((item) => [item.id, item.done]);
}

async function flushMicrotask(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function blurActive(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement) {
    active.blur();
  }
}

afterEach(() => {
  cleanup();
});

const filters = ['All', 'Open', 'Done'] as const;
const targets = ['checkbox', 'label'] as const;

for (const filterName of filters) {
  for (const target of targets) {
    test('detail 2 on the ' + target + ' under ' + filterName + ' restores focus', async () => {
      const startedDone = filterName === 'Done';
      const store = memoryStorage({ [STORAGE_KEY]: envelope(fourTasks(startedDone)) });
      render(<TaskTrackerApp storage={store} />);
      fireEvent.click(radio(filterName));

      const first = target === 'checkbox' ? doneBox('B') : doneLabel('B');
      fireEvent.click(first, { detail: 1 });
      blurActive();
      expect(document.activeElement).toBe(document.body);

      const keepsRow = filterName === 'All';
      const secondTitle = keepsRow ? 'B' : 'C';
      const second = target === 'checkbox' ? doneBox(secondTitle) : doneLabel(secondTitle);
      fireEvent.click(second, { detail: 2 });
      await flushMicrotask();

      expect(document.activeElement).toBe(doneBox(secondTitle));
      expect(document.activeElement).not.toBe(document.body);
      if (startedDone) {
        expect(storedDone(store)).toEqual([
          ['A', true],
          ['B', false],
          ['C', true],
          ['D', true],
        ]);
        expect(doneBox('C').checked).toBe(true);
      } else {
        expect(storedDone(store)).toEqual([
          ['A', false],
          ['B', true],
          ['C', false],
          ['D', false],
        ]);
        if (keepsRow) {
          expect(doneBox('B').checked).toBe(true);
        } else {
          expect(screen.queryByText('B')).toBeNull();
          expect(doneBox('C').checked).toBe(false);
        }
      }
    });
  }
}

test('a detail 3 click under Open restores focus on the next checkbox', async () => {
  const store = memoryStorage({ [STORAGE_KEY]: envelope(fourTasks(false)) });
  render(<TaskTrackerApp storage={store} />);
  fireEvent.click(radio('Open'));
  fireEvent.click(doneLabel('B'), { detail: 1 });
  blurActive();
  fireEvent.click(doneLabel('C'), { detail: 2 });
  await flushMicrotask();
  blurActive();
  fireEvent.click(doneBox('C'), { detail: 3 });
  await flushMicrotask();
  expect(document.activeElement).toBe(doneBox('C'));
  expect(doneBox('C').checked).toBe(false);
  expect(storedDone(store)).toEqual([
    ['A', false],
    ['B', true],
    ['C', false],
    ['D', false],
  ]);
});

test('a swallowed click focuses the next checkbox when that row is no longer rendered', async () => {
  render(<TaskTrackerApp storage={memoryStorage({ [STORAGE_KEY]: envelope(fourTasks(false)) })} />);
  fireEvent.click(radio('All'));
  const box = doneBox('B');
  const label = doneLabel('B');
  box.remove();
  blurActive();
  fireEvent.click(label, { detail: 2 });
  await flushMicrotask();
  expect(document.activeElement).toBe(doneBox('C'));
  expect(doneBox('A').checked).toBe(false);
  expect(doneBox('C').checked).toBe(false);
});

test('a swallowed click on the last row focuses the previous checkbox, else Title', async () => {
  render(<TaskTrackerApp storage={memoryStorage({ [STORAGE_KEY]: envelope(fourTasks(false)) })} />);
  const last = doneBox('D');
  const label = doneLabel('D');
  last.remove();
  blurActive();
  fireEvent.click(label, { detail: 2 });
  await flushMicrotask();
  expect(document.activeElement).toBe(doneBox('C'));

  cleanup();
  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: envelope([task({ id: 'only', title: 'Only', done: false })]),
      })}
    />,
  );
  const only = doneBox('Only');
  const onlyLabel = doneLabel('Only');
  only.remove();
  blurActive();
  fireEvent.click(onlyLabel, { detail: 2 });
  await flushMicrotask();
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));
});

test('Space still toggles the focused checkbox', async () => {
  const user = userEvent.setup();
  const store = memoryStorage({
    [STORAGE_KEY]: envelope([task({ id: 'A', title: 'A', done: false })]),
  });
  render(<TaskTrackerApp storage={store} />);
  const box = doneBox('A');
  box.focus();
  await user.keyboard(' ');
  expect(box.checked).toBe(true);
  expect(document.activeElement).toBe(box);
  expect(storedDone(store)).toEqual([['A', true]]);
});
