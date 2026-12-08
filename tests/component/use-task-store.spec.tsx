// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { useState } from 'react';
import type { Task } from '../../lib/domain';
import { STORAGE_KEY, backupKey, type StorageLike } from '../../lib/storage';
import { useTaskStore } from '../../hooks/useTaskStore';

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
    createdAt: 1000,
    ...overrides,
  };
}

function Harness({ storage }: { storage: MemoryStore }) {
  const store = useTaskStore({ storage, now: () => 42 });
  const [saved, setSaved] = useState('');
  return (
    <div>
      <p data-testid="status">{store.status}</p>
      <p data-testid="notice">{store.notice}</p>
      <p data-testid="saved">{saved}</p>
      <ul>
        {store.tasks.map((item) => (
          <li key={item.id}>
            {item.title}:{item.done ? 'done' : 'open'}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          const result = store.add({ title: 'File taxes', owner: 'Amir', dueDate: '2026-04-01' });
          setSaved(result.ok ? String(result.saved) : 'invalid');
        }}
      >
        add
      </button>
      <button
        type="button"
        onClick={() => {
          const result = store.toggle('t1', true);
          setSaved(String(result.saved));
        }}
      >
        toggle
      </button>
      <button
        type="button"
        onClick={() => {
          const result = store.remove('t1');
          setSaved(result.ok ? String(result.saved) : 'missing');
        }}
      >
        remove
      </button>
    </div>
  );
}

afterEach(() => {
  cleanup();
});

test('useTaskStore loads a v1 envelope and persists an added task', () => {
  const store = memoryStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 1, tasks: [task()] }),
  });
  render(<Harness storage={store} />);
  expect(screen.getByTestId('status').textContent).toBe('ready');
  expect(screen.getByText('Prepare Q1 report:open')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'add' }));
  expect(screen.getByTestId('saved').textContent).toBe('true');
  expect(screen.getByText('File taxes:open')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'toggle' }));
  expect(screen.getByText('Prepare Q1 report:done')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'remove' }));
  expect(screen.queryByText(/Prepare Q1 report/)).toBeNull();
  const saved = JSON.parse(store.data[STORAGE_KEY]) as { version: number; tasks: Task[] };
  assertVersion(saved);
  expect(saved.tasks.map((item) => item.title)).toEqual(['File taxes']);
  expect(saved.tasks[0].done).toBe(false);
});

test('useTaskStore keeps an edit in memory when the save throws', () => {
  const store = memoryStorage();
  store.setItem = () => {
    throw new Error('quota');
  };
  render(<Harness storage={store} />);
  fireEvent.click(screen.getByRole('button', { name: 'add' }));
  expect(screen.getByText('File taxes:open')).toBeTruthy();
  expect(screen.getByTestId('saved').textContent).toBe('false');
  expect(screen.getByTestId('notice').textContent).toBe('unavailable');
  expect(store.data[STORAGE_KEY]).toBeUndefined();
});

test('useTaskStore backs up an unknown version and refuses a cross-tab overwrite', () => {
  const raw = JSON.stringify({ version: 3, tasks: [task({ title: 'Future' })] });
  const other = JSON.stringify({ version: 9, tasks: [task({ id: 'other', title: 'Other tab' })] });
  const store = memoryStorage({ [STORAGE_KEY]: raw });
  render(<Harness storage={store} />);
  expect(screen.queryByText(/Future/)).toBeNull();
  store.data[STORAGE_KEY] = other;
  fireEvent.click(screen.getByRole('button', { name: 'add' }));
  fireEvent.click(screen.getByRole('button', { name: 'add' }));
  expect(screen.getByTestId('notice').textContent).toBe('reload');
  expect(screen.getByTestId('saved').textContent).toBe('false');
  expect(store.data[STORAGE_KEY]).toBe(other);
  expect(store.data[STORAGE_KEY]).toContain('Other tab');
  expect(Object.keys(store.data).some((key) => key.includes('unsupported'))).toBe(false);
});

test('useTaskStore still backs up an unknown version on the first edit when the key is unchanged', () => {
  const raw = JSON.stringify({ version: 9, tasks: [task({ title: 'Future' })] });
  const store = memoryStorage({ [STORAGE_KEY]: raw });
  render(<Harness storage={store} />);
  fireEvent.click(screen.getByRole('button', { name: 'add' }));
  expect(screen.getByTestId('saved').textContent).toBe('true');
  expect(screen.getByTestId('notice').textContent).toBe('hidden');
  expect(store.data[backupKey('unsupported', 42)]).toBe(raw);
  const saved = JSON.parse(store.data[STORAGE_KEY]) as { version: number; tasks: Task[] };
  expect(saved.version).toBe(1);
  expect(saved.tasks.map((item) => item.title)).toEqual(['File taxes']);
});

function assertVersion(saved: { version: number; tasks: Task[] }) {
  expect(saved.version).toBe(1);
}
