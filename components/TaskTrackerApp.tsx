'use client';

import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type RefCallback } from 'react';
import { useTaskStore, type NoticeMode } from '../hooks/useTaskStore';
import { useToday, type TodayClock } from '../hooks/useToday';
import {
  adjacentTaskIds,
  emptyStateMessage,
  filterTasks,
  matchesFilter,
  type TaskFilter,
} from '../lib/domain';
import type { NowFn, StorageLike } from '../lib/storage';
import { AddTaskForm } from './AddTaskForm';
import { EmptyState } from './EmptyState';
import { FilterBar } from './FilterBar';
import { LiveAnnouncer, type Announcement } from './LiveAnnouncer';
import { StorageNotice } from './StorageNotice';
import { TaskCounts } from './TaskCounts';
import { TaskList } from './TaskList';
import styles from './task-tracker.module.css';

type TaskTrackerAppProps = {
  storage?: StorageLike | null;
  now?: NowFn;
  clock?: TodayClock;
  onRefCaches?: (counts: RefCacheCounts) => void;
};

type MovedFocus = {
  control: 'done' | 'delete';
  nextId: string;
  previousId: string;
};

export type RefCacheCounts = {
  done: number;
  delete: number;
};

function pruneMissingIds<T>(cache: Map<string, T>, liveIds: ReadonlySet<string>): void {
  for (const id of cache.keys()) {
    if (!liveIds.has(id)) {
      cache.delete(id);
    }
  }
}

export function TaskTrackerApp({ storage, now, clock, onRefCaches }: TaskTrackerAppProps) {
  const store = useTaskStore({ storage, now });
  const today = useToday(clock);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const titleRef = useRef<HTMLInputElement>(null);
  const doneRefs = useRef(new Map<string, HTMLInputElement>());
  const deleteRefs = useRef(new Map<string, HTMLButtonElement>());
  const doneRefCallbacks = useRef(new Map<string, RefCallback<HTMLInputElement>>());
  const deleteRefCallbacks = useRef(new Map<string, RefCallback<HTMLButtonElement>>());
  const pendingDoneFocus = useRef<string | null>(null);
  const pendingMovedFocus = useRef<MovedFocus | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement>({ id: 0, text: '' });
  const announceId = useRef(0);

  function announce(text: string) {
    announceId.current += 1;
    setAnnouncement({ id: announceId.current, text });
  }

  useLayoutEffect(() => {
    // A null ref also runs when a filter hides a task that still exists, so the
    // callback caches are pruned from the committed task ids instead.
    const liveIds = new Set(store.tasks.map((task) => task.id));
    pruneMissingIds(doneRefCallbacks.current, liveIds);
    pruneMissingIds(deleteRefCallbacks.current, liveIds);
    pruneMissingIds(doneRefs.current, liveIds);
    pruneMissingIds(deleteRefs.current, liveIds);

    const doneId = pendingDoneFocus.current;
    if (doneId) {
      pendingDoneFocus.current = null;
      const box = doneRefs.current.get(doneId);
      if (box) {
        box.focus();
      }
    }
    const moved = pendingMovedFocus.current;
    if (moved) {
      pendingMovedFocus.current = null;
      const refs = moved.control === 'done' ? doneRefs.current : deleteRefs.current;
      const next = moved.nextId ? refs.get(moved.nextId) : undefined;
      const previous = moved.previousId ? refs.get(moved.previousId) : undefined;
      if (next) {
        next.focus();
      } else if (previous) {
        previous.focus();
      } else if (titleRef.current) {
        titleRef.current.focus();
      }
    }
    if (onRefCaches) {
      onRefCaches({
        done: doneRefCallbacks.current.size,
        delete: deleteRefCallbacks.current.size,
      });
    }
  });

  function handleToggle(id: string, done: boolean, detail = 0) {
    // A double-click's second click lands on the row that moved up under the
    // pointer once the filter hides the first row. Keyboard activation reports detail 0.
    if (detail > 1) {
      return;
    }
    const neighbors = adjacentTaskIds(filterTasks(store.tasks, filter), id);
    const result = store.toggle(id, done);
    if (!result.ok) {
      pendingMovedFocus.current = null;
      pendingDoneFocus.current = id;
      return;
    }
    if (matchesFilter(filter, done)) {
      pendingMovedFocus.current = null;
      pendingDoneFocus.current = id;
    } else {
      pendingDoneFocus.current = null;
      pendingMovedFocus.current = {
        control: 'done',
        nextId: neighbors.nextId,
        previousId: neighbors.previousId,
      };
    }
    if (!result.saved) {
      announce("Change not saved. Tasks can't be saved in this browser.");
    }
  }

  function handleDelete(id: string, event: MouseEvent<HTMLButtonElement>) {
    if (event.detail > 1) {
      return;
    }
    const neighbors = adjacentTaskIds(filterTasks(store.tasks, filter), id);
    pendingDoneFocus.current = null;
    pendingMovedFocus.current = { control: 'delete', nextId: neighbors.nextId, previousId: neighbors.previousId };
    const result = store.remove(id);
    if (!result.ok) {
      pendingMovedFocus.current = null;
      return;
    }
    announce(
      result.saved ? 'Task deleted' : "Task deleted for this visit only. Tasks can't be saved in this browser.",
    );
  }

  const doneRef = useCallback((id: string) => {
    const cached = doneRefCallbacks.current.get(id);
    if (cached) {
      return cached;
    }
    const callback: RefCallback<HTMLInputElement> = (node) => {
      if (node) {
        doneRefs.current.set(id, node);
      } else {
        doneRefs.current.delete(id);
      }
    };
    doneRefCallbacks.current.set(id, callback);
    return callback;
  }, []);

  const deleteRef = useCallback((id: string) => {
    const cached = deleteRefCallbacks.current.get(id);
    if (cached) {
      return cached;
    }
    const callback: RefCallback<HTMLButtonElement> = (node) => {
      if (node) {
        deleteRefs.current.set(id, node);
      } else {
        deleteRefs.current.delete(id);
      }
    };
    deleteRefCallbacks.current.set(id, callback);
    return callback;
  }, []);

  const ready = store.status === 'ready';
  const notice: NoticeMode = store.notice;
  const visibleTasks = filterTasks(store.tasks, filter);
  const emptyMessage = ready ? emptyStateMessage(filter, store.tasks) : '';

  return (
    <main className={styles.main}>
      <AddTaskForm
        disabled={!ready}
        now={now}
        titleRef={titleRef}
        onAdd={store.add}
        onAnnounce={announce}
      />
      <FilterBar value={filter} onChange={setFilter} />
      <StorageNotice notice={notice} />
      <TaskCounts tasks={store.tasks} ready={ready} />
      <TaskList
        tasks={visibleTasks}
        today={today}
        ready={ready}
        doneRef={doneRef}
        deleteRef={deleteRef}
        onToggle={handleToggle}
        onDelete={handleDelete}
      />
      <EmptyState message={emptyMessage} />
      <LiveAnnouncer announcement={announcement} />
    </main>
  );
}
