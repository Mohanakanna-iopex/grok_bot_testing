// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { TaskTrackerApp } from '../../components/TaskTrackerApp';
import styles from '../../components/task-tracker.module.css';
import type { Task } from '../../lib/domain';
import { STORAGE_KEY, type StorageLike } from '../../lib/storage';

type MemoryStore = StorageLike & { data: Record<string, string> };

const noonOnEighth = () => new Date(2026, 11, 8, 12, 0, 0);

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

function row(title: string): HTMLElement {
  const item = screen.getByText(title).closest('li');
  if (!item) {
    throw new Error('missing row for ' + title);
  }
  return item;
}

afterEach(() => {
  cleanup();
});

test('#6 overdue is red text plus an Overdue badge, and due today, later, or done are not', () => {
  const tasks = [
    task({ id: 'late', title: 'Late report', dueDate: '2026-12-07', done: false }),
    task({ id: 'today', title: 'Due today', dueDate: '2026-12-08', done: false, createdAt: 2 }),
    task({ id: 'later', title: 'Due later', dueDate: '2026-12-09', done: false, createdAt: 3 }),
    task({ id: 'finished', title: 'Finished late', dueDate: '2026-12-01', done: true, createdAt: 4 }),
  ];
  render(
    <TaskTrackerApp
      storage={memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 1, tasks }) })}
      clock={noonOnEighth}
    />,
  );

  const late = row('Late report');
  expect(late.getAttribute('data-overdue')).toBe('true');
  expect(late.className).toContain(styles.taskOverdue);
  expect(late.querySelector('p')?.className).toContain(styles.titleOverdue);
  expect(screen.getByText('2026-12-07').className).toContain(styles.dueOverdue);
  expect(late.textContent).toContain('2026-12-07 Overdue');
  expect(late.textContent).not.toMatch(/2026-12-07Overdue/);
  expect(late.querySelector('.' + styles.badge)?.textContent).toBe('Overdue');
  expect(late.querySelector('.' + styles.badge)?.className).toContain(styles.badge);

  const today = row('Due today');
  expect(today.getAttribute('data-overdue')).toBe('false');
  expect(today.className).not.toContain(styles.taskOverdue);
  expect(today.textContent).not.toContain('Overdue');
  expect(screen.getByText('2026-12-08').className).not.toContain(styles.dueOverdue);

  const later = row('Due later');
  expect(later.getAttribute('data-overdue')).toBe('false');
  expect(later.className).not.toContain(styles.taskOverdue);
  expect(later.textContent).not.toContain('Overdue');

  const finished = row('Finished late');
  expect(finished.getAttribute('data-overdue')).toBe('false');
  expect(finished.className).not.toContain(styles.taskOverdue);
  expect(finished.querySelector('p')?.className).toContain(styles.titleDone);
  expect(finished.textContent).not.toContain('Overdue');
  expect(screen.getAllByText('Overdue')).toHaveLength(1);
});
