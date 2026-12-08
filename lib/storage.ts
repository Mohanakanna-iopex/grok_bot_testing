import { isRealISODate, OWNER_MAX, TITLE_MAX, type Task } from './domain';

export const STORAGE_KEY = 'iopexTaskTracker.v1';
export const STORAGE_VERSION = 1;
export const STORAGE_NOTICE = "Tasks can't be saved in this browser.";
export const STORAGE_RELOAD_NOTICE =
  "Tasks can't be saved in this browser. Reload the page to see the latest tasks.";

export type BackupKind = 'corrupt' | 'unsupported' | 'dropped';
export type PendingKind = 'unsupported' | 'dropped';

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
  truncated: number;
  dropped: number;
  pendingKind: PendingKind | null;
};

export type PendingBackup = {
  kind: BackupKind;
  raw: string;
};

export type StoredState = {
  tasks: Task[];
  persist: boolean;
  available: boolean;
  keepStoredRaw: boolean;
  pendingBackup: PendingBackup | null;
  loadedRaw: string | null;
};

export type CommitContext = {
  keepStoredRaw: boolean;
  pendingBackup: PendingBackup | null;
  loadedRaw: string | null;
  safeToSave: boolean;
};

export type CommitResult = {
  saved: boolean;
  keepStoredRaw: boolean;
  pendingBackup: PendingBackup | null;
  loadedRaw: string | null;
  safeToSave: boolean;
  conflict: boolean;
  available: boolean;
  attemptedSave: boolean;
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

function clipText(value: string, max: number): { text: string; truncated: boolean } {
  const trimmed = value.trim();
  if (trimmed.length <= max) {
    return { text: trimmed, truncated: false };
  }
  return { text: trimmed.slice(0, max).trim(), truncated: true };
}

function normalizeStoredTask(value: unknown): { task: Task | null; truncated: boolean } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { task: null, truncated: false };
  }
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id.length === 0) {
    return { task: null, truncated: false };
  }
  if (typeof record.title !== 'string' || typeof record.owner !== 'string') {
    return { task: null, truncated: false };
  }
  const title = clipText(record.title, TITLE_MAX);
  const owner = clipText(record.owner, OWNER_MAX);
  if (title.text.length < 1 || owner.text.length < 1) {
    return { task: null, truncated: false };
  }
  if (!isRealISODate(record.dueDate) || typeof record.done !== 'boolean') {
    return { task: null, truncated: false };
  }
  return {
    task: {
      id: record.id,
      title: title.text,
      owner: owner.text,
      dueDate: record.dueDate,
      done: record.done,
      createdAt: typeof record.createdAt === 'number' && Number.isFinite(record.createdAt) ? record.createdAt : 0,
    },
    truncated: title.truncated || owner.truncated,
  };
}

export function normalizeTask(value: unknown): Task | null {
  return normalizeStoredTask(value).task;
}

function envelopeWarning(dropped: number, truncated: number): string {
  const parts: string[] = [];
  if (dropped > 0) {
    parts.push('Dropped invalid task tracker entries.');
  }
  if (truncated > 0) {
    const noun = truncated === 1 ? 'entry' : 'entries';
    parts.push('Truncated ' + truncated + ' task tracker ' + noun + '.');
  }
  return parts.join(' ');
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
      truncated: 0,
      dropped: 0,
      pendingKind: 'unsupported',
    };
  }

  if (!Array.isArray(record.tasks)) {
    return corrupt();
  }

  const tasks: Task[] = [];
  const seenIds = Object.create(null) as Record<string, boolean>;
  let dropped = 0;
  let truncated = 0;
  for (let i = 0; i < record.tasks.length; i += 1) {
    const normalized = normalizeStoredTask(record.tasks[i]);
    const task = normalized.task;
    if (!task || seenIds[task.id]) {
      dropped += 1;
    } else {
      seenIds[task.id] = true;
      tasks.push(task);
      if (normalized.truncated) {
        truncated += 1;
      }
    }
  }

  const changed = dropped > 0 || truncated > 0;
  return {
    tasks,
    warning: envelopeWarning(dropped, truncated),
    backup: false,
    persist: true,
    truncated,
    dropped,
    pendingKind: changed ? 'dropped' : null,
  };
}

function corrupt(): ParsedEnvelope {
  return {
    tasks: [],
    warning: 'Ignoring corrupt task tracker data.',
    backup: true,
    persist: true,
    truncated: 0,
    dropped: 0,
    pendingKind: null,
  };
}

export function backupKey(kind: BackupKind, stamp: number | string): string {
  return STORAGE_KEY + '.' + kind + '-' + stamp;
}

export function corruptBackupKey(stamp: number | string): string {
  return backupKey('corrupt', stamp);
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

function hasIdenticalBackup(store: StorageLike, kind: BackupKind, raw: string): boolean {
  const prefix = STORAGE_KEY + '.' + kind + '-';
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

export function writeBackup(store: StorageLike, kind: BackupKind, raw: string, now?: NowFn): boolean {
  if (!store || typeof store.setItem !== 'function') {
    return false;
  }
  if (hasIdenticalBackup(store, kind, raw)) {
    return true;
  }
  const stamp = typeof now === 'function' ? now() : Date.now();
  const baseKey = backupKey(kind, stamp);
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

export function writeCorruptBackup(store: StorageLike, raw: string, now?: NowFn): boolean {
  return writeBackup(store, 'corrupt', raw, now);
}

function unavailableState(): StoredState {
  return {
    tasks: [],
    persist: false,
    available: false,
    keepStoredRaw: false,
    pendingBackup: null,
    loadedRaw: null,
  };
}

export function readStoredState(storage?: StorageLike | null, now?: NowFn): StoredState {
  const store = storage || defaultStorage();
  if (!store || typeof store.getItem !== 'function') {
    console.warn('Task tracker storage is unavailable.');
    return unavailableState();
  }

  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    console.warn('Task tracker storage is unavailable.');
    return unavailableState();
  }

  if (raw == null) {
    return {
      tasks: [],
      persist: true,
      available: true,
      keepStoredRaw: false,
      pendingBackup: null,
      loadedRaw: null,
    };
  }

  const parsed = parseStoredEnvelope(raw);
  if (parsed.warning) {
    console.warn(parsed.warning);
  }

  let keepStoredRaw = false;
  let persist = parsed.persist;
  let pendingBackup: PendingBackup | null = null;
  if (parsed.backup) {
    const backedUp = writeBackup(store, 'corrupt', raw, now);
    if (!backedUp) {
      keepStoredRaw = true;
      persist = false;
      pendingBackup = { kind: 'corrupt', raw };
    }
  } else if (parsed.pendingKind) {
    pendingBackup = { kind: parsed.pendingKind, raw };
  }

  return {
    tasks: parsed.tasks,
    persist,
    available: true,
    keepStoredRaw,
    pendingBackup,
    loadedRaw: raw,
  };
}

export function loadTasks(storage?: StorageLike | null, now?: NowFn): Task[] {
  return readStoredState(storage, now).tasks;
}

export function saveTasks(tasks: readonly Task[], storage?: StorageLike | null): boolean {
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

function commitBase(context: CommitContext, partial: Partial<CommitResult>): CommitResult {
  return {
    saved: false,
    keepStoredRaw: context.keepStoredRaw,
    pendingBackup: context.pendingBackup,
    loadedRaw: context.loadedRaw,
    safeToSave: context.safeToSave,
    conflict: false,
    available: true,
    attemptedSave: false,
    ...partial,
  };
}

// Writes a deferred backup only when the main key still holds the raw string
// seen at load. Another tab's write blocks both the backup and the overwrite.
export function commitTasks(
  tasks: readonly Task[],
  storage: StorageLike | null | undefined,
  context: CommitContext,
  now?: NowFn,
): CommitResult {
  const store = storage || defaultStorage();
  if (!store || typeof store.setItem !== 'function' || typeof store.getItem !== 'function') {
    console.warn('Task tracker storage is unavailable.');
    return commitBase(context, { available: false, safeToSave: false });
  }

  let pending = context.pendingBackup;
  let keepStoredRaw = context.keepStoredRaw;
  let safeToSave = context.safeToSave;
  let loadedRaw = context.loadedRaw;

  if (pending) {
    let current: string | null;
    try {
      current = store.getItem(STORAGE_KEY);
    } catch {
      console.warn('Task tracker storage is unavailable.');
      return commitBase(context, { available: false, safeToSave: false });
    }
    if (current !== pending.raw) {
      return commitBase(context, {
        conflict: true,
        keepStoredRaw: false,
        pendingBackup: null,
        safeToSave: false,
      });
    }
    const backedUp = writeBackup(store, pending.kind, pending.raw, now);
    if (!backedUp) {
      return commitBase(context, {
        keepStoredRaw: true,
        pendingBackup: pending,
        safeToSave: false,
      });
    }
    pending = null;
    keepStoredRaw = false;
    safeToSave = true;
    loadedRaw = null;
  }

  if (!safeToSave) {
    return commitBase(context, {
      keepStoredRaw,
      pendingBackup: pending,
      loadedRaw,
      safeToSave: false,
    });
  }

  const saved = saveTasks(tasks, store);
  if (!saved) {
    return commitBase(context, {
      keepStoredRaw,
      pendingBackup: pending,
      loadedRaw,
      safeToSave: true,
      attemptedSave: true,
    });
  }

  return {
    saved: true,
    keepStoredRaw: false,
    pendingBackup: null,
    loadedRaw: null,
    safeToSave: true,
    conflict: false,
    available: true,
    attemptedSave: true,
  };
}
