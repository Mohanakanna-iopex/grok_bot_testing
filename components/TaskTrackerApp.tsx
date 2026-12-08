'use client';

import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useTaskStore, type NoticeMode } from '../hooks/useTaskStore';
import { useToday, type TodayClock } from '../hooks/useToday';
import {
  adjacentTaskIds,
  emptyStateMessage,
  filterTasks,
  matchesFilter,
  type TaskFilter,
} from '../lib/domain';
import { createControlRefCache } from '../lib/control-refs';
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
};

type MovedFocus = {
  control: 'done' | 'delete';
  nextId: string;
  previousId: string;
};

export function TaskTrackerApp({ storage, now, clock }: TaskTrackerAppProps) {
  const store = useTaskStore({ storage, now });
  const today = useToday(clock);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const titleRef = useRef<HTMLInputElement>(null);
  const doneRefs = useRef(createControlRefCache<HTMLInputElement>());
  const deleteRefs = useRef(createControlRefCache<HTMLButtonElement>());
  const pendingDoneFocus = useRef<string | null>(null);
  const pendingMovedFocus = useRef<MovedFocus | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement>({ id: 0, text: '' });
  const announceId = useRef(0);

  function announce(text: string) {
    announceId.current += 1;
    setAnnouncement({ id: announceId.current, text });
  }

  useLayoutEffect(() => {
    // A null ref also runs when a filter hides a task that still exists, so
    // callbacks are pruned from the committed task ids instead.
    const liveIds = new Set(store.tasks.map((task) => task.id));
    doneRefs.current.prune(liveIds);
    deleteRefs.current.prune(liveIds);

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

  const doneRef = useCallback((id: string) => doneRefs.current.refFor(id), []);

  const deleteRef = useCallback((id: string) => deleteRefs.current.refFor(id), []);

  const focusSwallowedToggle = useCallback((id: string) => {
    const own = doneRefs.current.get(id);
    if (own && own.isConnected) {
      own.focus();
      return;
    }
    const visible = filterTasks(store.tasks, filter);
    let nextId = '';
    let previousId = '';
    if (visible.some((task) => task.id === id)) {
      const neighbors = adjacentTaskIds(visible, id);
      nextId = neighbors.nextId;
      previousId = neighbors.previousId;
    } else {
      let seen = false;
      for (const task of store.tasks) {
        if (task.id === id) {
          seen = true;
          continue;
        }
        if (!matchesFilter(filter, task.done)) {
          continue;
        }
        if (!seen) {
          previousId = task.id;
        } else if (!nextId) {
          nextId = task.id;
        }
      }
    }
    const next = nextId ? doneRefs.current.get(nextId) : undefined;
    const previous = previousId ? doneRefs.current.get(previousId) : undefined;
    if (next && next.isConnected) {
      next.focus();
    } else if (previous && previous.isConnected) {
      previous.focus();
    } else if (titleRef.current) {
      titleRef.current.focus();
    }
  }, [filter, store.tasks]);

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
        sourceTasks={store.tasks}
        today={today}
        ready={ready}
        doneRef={doneRef}
        deleteRef={deleteRef}
        onToggle={handleToggle}
        onDelete={handleDelete}
        onSwallowedFocus={focusSwallowedToggle}
      />
      <EmptyState message={emptyMessage} />
      <LiveAnnouncer announcement={announcement} />
    </main>
  );
}
