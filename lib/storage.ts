import { isRealISODate, OWNER_MAX, TITLE_MAX, type Task } from './domain';

export const STORAGE_KEY = 'iopexTaskTracker.v1';
export const STORAGE_VERSION = 1;

export type StorageLike = {
  length?: number;
  key?: (index: number) => string | null;
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
};

export type NowFn = () => number;

export type ParsedEnvelope = {
  tasks: Task[];
  warning: string;
  backup: boolean;
  persist: boolean;
};

export type StoredState = {
  tasks: Task[];
  persist: boolean;
  available: boolean;
  keepStoredRaw?: boolean;
};

export function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    return localStorage;
  } catch {
    return null;
  }
}

export function normalizeTask(value: unknown): Task | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id.length === 0) {
    return null;
  }
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  const owner = typeof record.owner === 'string' ? record.owner.trim() : '';
  if (title.length < 1 || title.length > TITLE_MAX) {
    return null;
  }
  if (owner.length < 1 || owner.length > OWNER_MAX) {
    return null;
  }
  if (!isRealISODate(record.dueDate)) {
    return null;
  }
  if (typeof record.done !== 'boolean') {
    return null;
  }
  return {
    id: record.id,
    title,
    owner,
    dueDate: record.dueDate,
    done: record.done,
    createdAt: typeof record.createdAt === 'number' && Number.isFinite(record.createdAt) ? record.createdAt : 0,
  };
}

export function parseStoredEnvelope(raw: string): ParsedEnvelope {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return corrupt();
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return corrupt();
  }

  const record = data as Record<string, unknown>;
  if (record.version !== STORAGE_VERSION) {
    return {
      tasks: [],
      warning: 'Ignoring task tracker data from an unsupported version.',
      backup: false,
      persist: false,
    };
  }

  if (!Array.isArray(record.tasks)) {
    return corrupt();
  }

  const tasks: Task[] = [];
  const seenIds = Object.create(null) as Record<string, boolean>;
  let dropped = 0;
  for (let i = 0; i < record.tasks.length; i += 1) {
    const task = normalizeTask(record.tasks[i]);
    if (!task || seenIds[task.id]) {
      dropped += 1;
    } else {
      seenIds[task.id] = true;
      tasks.push(task);
    }
  }

  return {
    tasks,
    warning: dropped ? 'Dropped invalid task tracker entries.' : '',
    backup: false,
    persist: true,
  };
}

function corrupt(): ParsedEnvelope {
  return {
    tasks: [],
    warning: 'Ignoring corrupt task tracker data.',
    backup: true,
    persist: true,
  };
}

export function corruptBackupKey(stamp: number | string): string {
  return STORAGE_KEY + '.corrupt-' + stamp;
}

function storageKeys(store: StorageLike): string[] {
  if (!store || typeof store.key !== 'function' || typeof store.length !== 'number') {
    return [];
  }
  const keys: string[] = [];
  const count = store.length;
  for (let i = 0; i < count; i += 1) {
    let key: string | null = null;
    try {
      key = store.key(i);
    } catch {
      key = null;
    }
    if (typeof key === 'string') {
      keys.push(key);
    }
  }
  return keys;
}

function hasIdenticalCorruptBackup(store: StorageLike, raw: string): boolean {
  const prefix = STORAGE_KEY + '.corrupt-';
  const keys = storageKeys(store);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!key || key.indexOf(prefix) !== 0) {
      continue;
    }
    try {
      if (store.getItem && store.getItem(key) === raw) {
        return true;
      }
    } catch {
      // Skip a backup that cannot be read and keep looking.
    }
  }
  return false;
}

export function writeCorruptBackup(store: StorageLike, raw: string, now?: NowFn): boolean {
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
    } catch {
      console.warn('Task tracker storage is unavailable.');
      return false;
    }
  }
  console.warn('Task tracker storage is unavailable.');
  return false;
}

export function readStoredState(storage?: StorageLike | null, now?: NowFn): StoredState {
  const store = storage || defaultStorage();
  if (!store || typeof store.getItem !== 'function') {
    console.warn('Task tracker storage is unavailable.');
    return { tasks: [], persist: false, available: false };
  }

  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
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
    keepStoredRaw: parsed.backup && !backedUp,
  };
}

export function loadTasks(storage?: StorageLike | null, now?: NowFn): Task[] {
  return readStoredState(storage, now).tasks;
}

export function saveTasks(tasks: Task[], storage?: StorageLike | null): boolean {
  const store = storage || defaultStorage();
  if (!store || typeof store.setItem !== 'function') {
    console.warn('Task tracker storage is unavailable.');
    return false;
  }
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, tasks }));
    return true;
  } catch {
    console.warn('Task tracker storage is unavailable.');
    return false;
  }
}
