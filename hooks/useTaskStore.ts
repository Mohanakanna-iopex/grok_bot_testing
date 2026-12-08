'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  applyAddSubmission,
  deleteTask,
  toggleDone,
  type FieldErrors,
  type Task,
} from '../lib/domain';
import {
  commitTasks,
  readStoredState,
  type CommitResult,
  type NowFn,
  type PendingBackup,
  type StorageLike,
} from '../lib/storage';

export type NoticeMode = 'hidden' | 'unavailable' | 'reload';

export type StorageSnapshot = {
  available: boolean;
  safeToSave: boolean;
  keepStoredRaw: boolean;
  pendingBackup: PendingBackup | null;
  loadedRaw: string | null;
  notice: NoticeMode;
  conflict: boolean;
};

export type TaskStoreState = {
  status: 'loading' | 'ready';
  tasks: Task[];
  storage: StorageSnapshot;
};

export type AddCommandResult = {
  ok: boolean;
  saved: boolean;
  task: Task | null;
  errors: FieldErrors;
  focus: string;
};

export type MutationResult = {
  ok: boolean;
  saved: boolean;
  conflict: boolean;
};

export type StoreOptions = {
  storage?: StorageLike | null;
  now?: NowFn;
};

type StoreAction = {
  type: 'replace';
  status: 'loading' | 'ready';
  tasks: Task[];
  storage: StorageSnapshot;
};

const initialStorage: StorageSnapshot = {
  available: true,
  safeToSave: false,
  keepStoredRaw: false,
  pendingBackup: null,
  loadedRaw: null,
  notice: 'hidden',
  conflict: false,
};

const initialState: TaskStoreState = {
  status: 'loading',
  tasks: [],
  storage: initialStorage,
};

function reducer(_state: TaskStoreState, action: StoreAction): TaskStoreState {
  return {
    status: action.status,
    tasks: action.tasks,
    storage: action.storage,
  };
}

function noticeFromLoad(loaded: { available: boolean; keepStoredRaw: boolean }): NoticeMode {
  if (!loaded.available || loaded.keepStoredRaw) {
    return 'unavailable';
  }
  return 'hidden';
}

function snapshotFromLoad(loaded: ReturnType<typeof readStoredState>): StorageSnapshot {
  return {
    available: loaded.available,
    safeToSave: loaded.persist,
    keepStoredRaw: loaded.keepStoredRaw,
    pendingBackup: loaded.pendingBackup,
    loadedRaw: loaded.loadedRaw,
    notice: noticeFromLoad(loaded),
    conflict: false,
  };
}

function snapshotFromCommit(current: StorageSnapshot, outcome: CommitResult): StorageSnapshot {
  const conflict = current.conflict || outcome.conflict;
  const available = current.available && outcome.available;
  let notice: NoticeMode = 'hidden';
  if (conflict) {
    notice = 'reload';
  } else if (!available || outcome.keepStoredRaw || (!outcome.saved && outcome.attemptedSave)) {
    notice = 'unavailable';
  }
  return {
    available,
    safeToSave: conflict || !available ? false : outcome.safeToSave,
    keepStoredRaw: conflict ? false : outcome.keepStoredRaw,
    pendingBackup: conflict ? null : outcome.pendingBackup,
    loadedRaw: outcome.loadedRaw,
    notice,
    conflict,
  };
}

function blockedResult(current: StorageSnapshot): CommitResult {
  return {
    saved: false,
    keepStoredRaw: current.keepStoredRaw,
    pendingBackup: current.pendingBackup,
    loadedRaw: current.loadedRaw,
    safeToSave: false,
    conflict: current.conflict,
    available: current.available,
    attemptedSave: false,
  };
}

export function useTaskStore(options?: StoreOptions) {
  const storage = options?.storage;
  const nowRef = useRef(options?.now);

  const [state, dispatch] = useReducer(reducer, initialState);
  const stateRef = useRef(state);

  useEffect(() => {
    nowRef.current = options?.now;
  }, [options?.now]);

  useEffect(() => {
    const loaded = readStoredState(storage, nowRef.current);
    const snapshot = snapshotFromLoad(loaded);
    const next: TaskStoreState = { status: 'ready', tasks: loaded.tasks, storage: snapshot };
    stateRef.current = next;
    dispatch({ type: 'replace', status: 'ready', tasks: loaded.tasks, storage: snapshot });
  }, [storage]);

  const commit = useCallback(
    (nextTasks: Task[]): CommitResult => {
      const current = stateRef.current.storage;
      // A cross-tab conflict, or a load that never read the key, stays blocked until reload.
      // Forcing safeToSave true here would overwrite the other tab, or data that was never read.
      if (current.conflict || !current.available) {
        const outcome = blockedResult(current);
        const snapshot = snapshotFromCommit(current, outcome);
        const next: TaskStoreState = { status: 'ready', tasks: nextTasks, storage: snapshot };
        stateRef.current = next;
        dispatch({ type: 'replace', status: 'ready', tasks: nextTasks, storage: snapshot });
        return outcome;
      }
      const outcome = commitTasks(
        nextTasks,
        storage,
        {
          keepStoredRaw: current.keepStoredRaw,
          pendingBackup: current.pendingBackup,
          loadedRaw: current.loadedRaw,
          safeToSave: current.safeToSave,
        },
        nowRef.current,
      );
      const snapshot = snapshotFromCommit(current, outcome);
      const next: TaskStoreState = { status: 'ready', tasks: nextTasks, storage: snapshot };
      stateRef.current = next;
      dispatch({ type: 'replace', status: 'ready', tasks: nextTasks, storage: snapshot });
      return outcome;
    },
    [storage],
  );

  const add = useCallback(
    (input: unknown): AddCommandResult => {
      if (stateRef.current.status !== 'ready') {
        return { ok: false, saved: false, task: null, errors: {}, focus: '' };
      }
      const result = applyAddSubmission(stateRef.current.tasks, input);
      if (!result.ok || !result.task) {
        return {
          ok: false,
          saved: false,
          task: null,
          errors: result.errors,
          focus: result.focus,
        };
      }
      const outcome = commit(result.tasks);
      return {
        ok: true,
        saved: outcome.saved,
        task: result.task,
        errors: {},
        focus: 'title',
      };
    },
    [commit],
  );

  const toggle = useCallback(
    (id: string, done: boolean): MutationResult => {
      if (stateRef.current.status !== 'ready') {
        return { ok: false, saved: false, conflict: false };
      }
      const result = toggleDone(stateRef.current.tasks, id, done);
      if (!result.changed) {
        return { ok: false, saved: false, conflict: false };
      }
      const outcome = commit(result.tasks);
      return { ok: true, saved: outcome.saved, conflict: outcome.conflict };
    },
    [commit],
  );

  const remove = useCallback(
    (id: string): MutationResult => {
      if (stateRef.current.status !== 'ready') {
        return { ok: false, saved: false, conflict: false };
      }
      const result = deleteTask(stateRef.current.tasks, id);
      if (!result.removed) {
        return { ok: false, saved: false, conflict: false };
      }
      const outcome = commit(result.tasks);
      return { ok: true, saved: outcome.saved, conflict: outcome.conflict };
    },
    [commit],
  );

  return {
    status: state.status,
    tasks: state.tasks,
    notice: state.storage.notice,
    add,
    toggle,
    remove,
  };
}
