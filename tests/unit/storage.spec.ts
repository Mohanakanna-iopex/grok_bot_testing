import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Task } from '../../lib/domain';
import {
  STORAGE_KEY,
  backupKey,
  commitTasks,
  parseStoredEnvelope,
  readStoredState,
  writeBackup,
  type StorageLike,
} from '../../lib/storage';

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

function envelope(tasks: unknown[], version: number = 1): string {
  return JSON.stringify({ version, tasks });
}

test('overlong titles and owners are truncated and duplicate ids are dropped', () => {
  const raw = envelope([
    task({ id: 'long', title: 't'.repeat(190) + ' '.repeat(20) + 'tail' }),
    task({ id: 'wide', owner: 'o'.repeat(101) }),
    task({ id: 'long', title: 'Duplicate' }),
    task({ id: 'blank', title: '   ', owner: 'Priya' }),
    task({ id: '__proto__', title: 'Keep proto', owner: 'Ada' }),
    task({ id: '__proto__', title: 'Drop proto', owner: 'Ada' }),
    task({ id: 'ok', title: '  Kept  ', owner: '  Owner  ' }),
    { id: 'bad-date', title: 'Nope', owner: 'Priya', dueDate: '2026-02-31', done: false },
    { id: 'nan', title: 'When', owner: 'Priya', dueDate: '2026-12-15', done: false, createdAt: Number.NaN },
  ]);
  const parsed = parseStoredEnvelope(raw);
  assert.deepEqual(parsed.tasks.map((item) => item.id), ['long', 'wide', '__proto__', 'ok', 'nan']);
  assert.equal(parsed.tasks[0].title, 't'.repeat(190));
  assert.equal(parsed.tasks[1].owner, 'o'.repeat(100));
  assert.equal(parsed.tasks[3].title, 'Kept');
  assert.equal(parsed.tasks[3].owner, 'Owner');
  assert.equal(parsed.tasks[4].createdAt, 0);
  assert.equal(parsed.truncated, 2);
  assert.equal(parsed.dropped, 4);
  assert.equal(parsed.pendingKind, 'dropped');
  assert.equal(parsed.backup, false);
  assert.equal(parsed.persist, true);
  assert.equal((Object.prototype as { done?: unknown }).done, undefined);

  const store = memoryStorage({ [STORAGE_KEY]: raw });
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message?: unknown) => {
    warnings.push(String(message));
  };
  let loaded;
  try {
    loaded = readStoredState(store, () => 50);
  } finally {
    console.warn = original;
  }
  assert.equal(store.data[STORAGE_KEY], raw);
  assert.equal(store.data[backupKey('dropped', 50)], undefined);
  assert.equal(loaded.pendingBackup && loaded.pendingBackup.kind, 'dropped');
  assert.equal(loaded.pendingBackup && loaded.pendingBackup.raw, raw);
  assert.equal(loaded.keepStoredRaw, false);
  assert.ok(warnings.some((message) => message.includes('Truncated 2 task tracker entries')));
  assert.ok(warnings.some((message) => message.includes('Dropped invalid')));
});

test('the first save backs up a dropped payload once, then retries if that backup fails', () => {
  const raw = envelope([task({ id: 'a', title: 'x'.repeat(201) }), task({ id: 'a', title: 'Second' })]);
  const store = memoryStorage({ [STORAGE_KEY]: raw });
  const loaded = readStoredState(store, () => 70);
  assert.equal(loaded.tasks.length, 1);
  assert.equal(loaded.tasks[0].title.length, 200);

  const write = store.setItem;
  if (!write) {
    throw new Error('missing setItem');
  }
  let block = true;
  store.setItem = (key, value) => {
    if (block && String(key).startsWith(STORAGE_KEY + '.dropped-')) {
      throw new Error('quota');
    }
    write(key, value);
  };
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = () => {
    warnings.push('warn');
  };
  let blocked;
  try {
    blocked = commitTasks(loaded.tasks, store, {
      keepStoredRaw: loaded.keepStoredRaw,
      pendingBackup: loaded.pendingBackup,
      loadedRaw: loaded.loadedRaw,
      safeToSave: true,
    }, () => 70);
  } finally {
    console.warn = original;
  }
  assert.equal(blocked.saved, false);
  assert.equal(blocked.keepStoredRaw, true);
  assert.equal(blocked.conflict, false);
  assert.equal(store.data[STORAGE_KEY], raw);
  assert.equal(store.data[backupKey('dropped', 70)], undefined);
  assert.ok(warnings.length >= 1);

  block = false;
  const saved = commitTasks(
    loaded.tasks.concat(task({ id: 'b', title: 'Added' })),
    store,
    {
      keepStoredRaw: blocked.keepStoredRaw,
      pendingBackup: blocked.pendingBackup,
      loadedRaw: blocked.loadedRaw,
      safeToSave: blocked.safeToSave,
    },
    () => 70,
  );
  assert.equal(saved.saved, true);
  assert.equal(store.data[backupKey('dropped', 70)], raw);
  const written = JSON.parse(store.data[STORAGE_KEY]) as { version: number; tasks: Task[] };
  assert.equal(written.version, 1);
  assert.deepEqual(written.tasks.map((item) => item.title), ['x'.repeat(200), 'Added']);

  const again = writeBackup(store, 'dropped', raw, () => 80);
  assert.equal(again, true);
  assert.equal(store.data[backupKey('dropped', 80)], undefined);
});

test('an unknown version is backed up before the first overwrite and kept when that backup fails', () => {
  const raw = JSON.stringify({ version: 9, note: 'future', tasks: [task()] });
  const store = memoryStorage({ [STORAGE_KEY]: raw });
  const loaded = readStoredState(store, () => 11);
  assert.deepEqual(loaded.tasks, []);
  assert.equal(loaded.persist, false);
  assert.equal(loaded.pendingBackup && loaded.pendingBackup.kind, 'unsupported');
  assert.equal(store.data[STORAGE_KEY], raw);
  assert.equal(Object.keys(store.data).length, 1);

  const write = store.setItem;
  if (!write) {
    throw new Error('missing setItem');
  }
  store.setItem = (key, value) => {
    if (String(key).startsWith(STORAGE_KEY + '.unsupported-')) {
      throw new Error('quota');
    }
    write(key, value);
  };
  const failed = commitTasks([task({ id: 'new', title: 'File taxes' })], store, {
    keepStoredRaw: false,
    pendingBackup: loaded.pendingBackup,
    loadedRaw: loaded.loadedRaw,
    safeToSave: true,
  }, () => 11);
  assert.equal(failed.saved, false);
  assert.equal(failed.keepStoredRaw, true);
  assert.equal(store.data[STORAGE_KEY], raw);

  store.setItem = write;
  const saved = commitTasks([task({ id: 'new', title: 'File taxes' })], store, {
    keepStoredRaw: failed.keepStoredRaw,
    pendingBackup: failed.pendingBackup,
    loadedRaw: failed.loadedRaw,
    safeToSave: true,
  }, () => 11);
  assert.equal(saved.saved, true);
  assert.equal(store.data[backupKey('unsupported', 11)], raw);
  const written = JSON.parse(store.data[STORAGE_KEY]) as { version: number; tasks: Task[] };
  assert.equal(written.version, 1);
  assert.equal(written.tasks[0].title, 'File taxes');
});

test('a deferred backup does not overwrite a key another tab has changed', () => {
  const raw = JSON.stringify({ version: 4, tasks: [] });
  const store = memoryStorage({ [STORAGE_KEY]: raw });
  const loaded = readStoredState(store, () => 3);
  store.data[STORAGE_KEY] = envelope([task({ id: 'other', title: 'From the other tab' })]);
  const conflict = commitTasks([task({ id: 'local', title: 'Local edit' })], store, {
    keepStoredRaw: loaded.keepStoredRaw,
    pendingBackup: loaded.pendingBackup,
    loadedRaw: loaded.loadedRaw,
    safeToSave: true,
  }, () => 3);
  assert.equal(conflict.saved, false);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.pendingBackup, null);
  assert.equal(store.data[STORAGE_KEY], envelope([task({ id: 'other', title: 'From the other tab' })]));
  assert.equal(Object.keys(store.data).filter((key) => key.includes('unsupported')).length, 0);

  store.data[STORAGE_KEY] = raw;
  const removed = commitTasks([task()], store, {
    keepStoredRaw: false,
    pendingBackup: { kind: 'unsupported', raw },
    loadedRaw: raw,
    safeToSave: true,
  }, () => 4);
  assert.equal(removed.conflict, false);
  store.data[STORAGE_KEY] = '';
  const missing = commitTasks([task()], store, {
    keepStoredRaw: false,
    pendingBackup: { kind: 'dropped', raw },
    loadedRaw: raw,
    safeToSave: true,
  }, () => 5);
  assert.equal(missing.conflict, true);
  assert.equal(store.data[STORAGE_KEY], '');
});

test('backup keys take a suffix, stop after eight slots, and skip unreadable entries', () => {
  const raw = '{bad-unique}';
  const initial: Record<string, string> = { [STORAGE_KEY]: raw };
  initial[backupKey('corrupt', 1000)] = 'other';
  const store = memoryStorage(initial);
  assert.equal(writeBackup(store, 'corrupt', raw, () => 1000), true);
  assert.equal(store.data[backupKey('corrupt', 1000) + '-1'], raw);

  const full = memoryStorage({ [STORAGE_KEY]: raw });
  full.data[backupKey('dropped', 8)] = 'taken';
  for (let attempt = 1; attempt < 8; attempt += 1) {
    full.data[backupKey('dropped', 8) + '-' + attempt] = 'taken-' + attempt;
  }
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = () => {
    warnings.push('full');
  };
  let wrote = true;
  try {
    wrote = writeBackup(full, 'dropped', raw, () => 8);
  } finally {
    console.warn = original;
  }
  assert.equal(wrote, false);
  assert.equal(warnings.length, 1);

  const flaky = memoryStorage({ [STORAGE_KEY]: raw, [backupKey('unsupported', 1)]: raw });
  const read = flaky.getItem;
  if (!read) {
    throw new Error('missing getItem');
  }
  flaky.key = (index: number) => {
    if (index === 0) {
      throw new Error('key');
    }
    const keys = Object.keys(flaky.data);
    return index < keys.length ? keys[index] : null;
  };
  flaky.getItem = (key: string) => {
    if (key === backupKey('unsupported', 1)) {
      throw new Error('read');
    }
    return read(key);
  };
  assert.equal(writeBackup(flaky, 'unsupported', 'different', () => 2), true);
  assert.equal(flaky.data[backupKey('unsupported', 2)], 'different');

  const blocked: StorageLike = {
    getItem() {
      return raw;
    },
  };
  assert.equal(writeBackup(blocked, 'corrupt', raw, () => 1), false);
});

test('commitTasks reports a blocked store and a failed main-key write', () => {
  const missing = commitTasks([task()], null, {
    keepStoredRaw: false,
    pendingBackup: null,
    loadedRaw: null,
    safeToSave: true,
  });
  assert.equal(missing.saved, false);
  assert.equal(missing.available, false);

  const store = memoryStorage();
  const held = commitTasks([task()], store, {
    keepStoredRaw: false,
    pendingBackup: null,
    loadedRaw: null,
    safeToSave: false,
  });
  assert.equal(held.saved, false);
  assert.equal(held.attemptedSave, false);
  assert.equal(store.data[STORAGE_KEY], undefined);

  store.setItem = () => {
    throw new Error('quota');
  };
  const failed = commitTasks([task({ title: 'In memory' })], store, {
    keepStoredRaw: false,
    pendingBackup: null,
    loadedRaw: null,
    safeToSave: true,
  });
  assert.equal(failed.saved, false);
  assert.equal(failed.attemptedSave, true);
  assert.equal(store.data[STORAGE_KEY], undefined);

  const throwing = memoryStorage({ [STORAGE_KEY]: '{raw' });
  throwing.getItem = () => {
    throw new Error('blocked');
  };
  const unreadable = commitTasks([task()], throwing, {
    keepStoredRaw: false,
    pendingBackup: { kind: 'corrupt', raw: '{raw' },
    loadedRaw: '{raw',
    safeToSave: true,
  });
  assert.equal(unreadable.saved, false);
  assert.equal(unreadable.available, false);
});
