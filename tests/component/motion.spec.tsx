// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { TaskTrackerApp } from '../../components/TaskTrackerApp';
import styles from '../../components/task-tracker.module.css';
import type { Task } from '../../lib/domain';
import { MOTION } from '../../lib/motion';
import { STORAGE_KEY, type StorageLike } from '../../lib/storage';

function memoryStorage(initial?: Record<string, string>): StorageLike {
  const data: Record<string, string> = { ...initial };
  return {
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

function installMatchMedia(reduced: boolean) {
  window.matchMedia = (query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reduced : false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  });
}

function rowMarks(): string[] {
  const list = document.getElementById('task-list');
  if (!list) {
    return [];
  }
  return [...list.children].map((child) => child.getAttribute('data-exiting') || child.getAttribute('data-id') || '');
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(window, 'matchMedia');
});

test('delete keeps a hidden exit clone, then drops it, and a filter does not', () => {
  installMatchMedia(false);
  vi.useFakeTimers();
  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: JSON.stringify({
          version: 1,
          tasks: [
            task({ id: 'a', title: 'Prepare Q1 report' }),
            task({ id: 'b', title: 'File taxes', owner: 'Amir', createdAt: 2 }),
          ],
        }),
      })}
    />,
  );

  fireEvent.click(screen.getByRole('radio', { name: 'Done' }));
  expect(document.querySelector('[data-exiting]')).toBeNull();
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: 'All' }));

  fireEvent.click(screen.getByRole('button', { name: 'Delete task Prepare Q1 report' }), { detail: 1 });
  const exiting = document.querySelector('[data-exiting]');
  expect(exiting?.getAttribute('data-exiting')).toBe('a');
  expect(rowMarks()).toEqual(['a', 'b']);
  expect(exiting?.getAttribute('aria-hidden')).toBe('true');
  expect(exiting?.hasAttribute('inert')).toBe(true);
  expect(exiting?.className).toContain(styles.exitSlot);
  expect(screen.getByRole('button', { name: 'Delete task File taxes' })).toBeTruthy();
  expect(exiting?.contains(document.activeElement)).toBe(false);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete task File taxes' }));

  act(() => {
    vi.advanceTimersByTime(MOTION.exitMs);
  });
  expect(document.querySelector('[data-exiting]')).toBeNull();
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
});

test('a deleted card collapses where it was, not after the last card', () => {
  installMatchMedia(false);
  vi.useFakeTimers();
  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: JSON.stringify({
          version: 1,
          tasks: ['a', 'b', 'c', 'd'].map((id, index) =>
            task({ id, title: id.toUpperCase(), createdAt: index + 1 }),
          ),
        }),
      })}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Delete task B' }), { detail: 1 });
  expect(rowMarks()).toEqual(['a', 'b', 'c', 'd']);
  expect(document.getElementById('task-list')?.children[1]?.getAttribute('data-exiting')).toBe('b');
  expect(screen.getByRole('button', { name: 'Delete task C' })).toBeTruthy();
});

test('reduced motion removes the card immediately', () => {
  installMatchMedia(true);
  render(
    <TaskTrackerApp
      storage={memoryStorage({
        [STORAGE_KEY]: JSON.stringify({
          version: 1,
          tasks: [task({ id: 'a', title: 'Prepare Q1 report' })],
        }),
      })}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Delete task Prepare Q1 report' }), { detail: 1 });
  expect(document.querySelector('[data-exiting]')).toBeNull();
  expect(screen.queryByText('Prepare Q1 report')).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText('Title'));
});
