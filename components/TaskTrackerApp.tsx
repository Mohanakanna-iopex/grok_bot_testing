'use client';

import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type RefCallback } from 'react';
import { useTaskStore, type NoticeMode } from '../hooks/useTaskStore';
import type { NowFn, StorageLike } from '../lib/storage';
import { AddTaskForm } from './AddTaskForm';
import { LiveAnnouncer, type Announcement } from './LiveAnnouncer';
import { StorageNotice } from './StorageNotice';
import { TaskList } from './TaskList';
import styles from './task-tracker.module.css';

type TaskTrackerAppProps = {
  storage?: StorageLike | null;
  now?: NowFn;
};

type DeleteFocus = {
  nextId: string;
  previousId: string;
};

export function TaskTrackerApp({ storage, now }: TaskTrackerAppProps) {
  const store = useTaskStore({ storage, now });
  const titleRef = useRef<HTMLInputElement>(null);
  const doneRefs = useRef(new Map<string, HTMLInputElement>());
  const deleteRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingDoneFocus = useRef<string | null>(null);
  const pendingDeleteFocus = useRef<DeleteFocus | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement>({ id: 0, text: '' });
  const announceId = useRef(0);

  function announce(text: string) {
    announceId.current += 1;
    setAnnouncement({ id: announceId.current, text });
  }

  useLayoutEffect(() => {
    const doneId = pendingDoneFocus.current;
    if (doneId) {
      pendingDoneFocus.current = null;
      const box = doneRefs.current.get(doneId);
      if (box) {
        box.focus();
      }
    }
    const deleteFocus = pendingDeleteFocus.current;
    if (deleteFocus) {
      pendingDeleteFocus.current = null;
      const next = deleteFocus.nextId ? deleteRefs.current.get(deleteFocus.nextId) : undefined;
      const previous = deleteFocus.previousId ? deleteRefs.current.get(deleteFocus.previousId) : undefined;
      if (next) {
        next.focus();
      } else if (previous) {
        previous.focus();
      } else if (titleRef.current) {
        titleRef.current.focus();
      }
    }
  });

  function handleToggle(id: string, done: boolean) {
    pendingDoneFocus.current = id;
    const result = store.toggle(id, done);
    if (!result.ok) {
      return;
    }
    if (!result.saved) {
      announce("Change not saved. Tasks can't be saved in this browser.");
    }
  }

  function handleDelete(id: string, event: MouseEvent<HTMLButtonElement>) {
    if (event.detail > 1) {
      return;
    }
    const index = store.tasks.findIndex((task) => task.id === id);
    const nextId = index >= 0 && store.tasks[index + 1] ? store.tasks[index + 1].id : '';
    const previousId = index > 0 && store.tasks[index - 1] ? store.tasks[index - 1].id : '';
    pendingDeleteFocus.current = { nextId, previousId };
    const result = store.remove(id);
    if (!result.ok) {
      pendingDeleteFocus.current = null;
      return;
    }
    announce(
      result.saved ? 'Task deleted' : "Task deleted for this visit only. Tasks can't be saved in this browser.",
    );
  }

  const doneRefCallbacks = useRef(new Map<string, RefCallback<HTMLInputElement>>());
  const deleteRefCallbacks = useRef(new Map<string, RefCallback<HTMLButtonElement>>());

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

  return (
    <main className={styles.main}>
      <AddTaskForm
        disabled={!ready}
        now={now}
        titleRef={titleRef}
        onAdd={store.add}
        onAnnounce={announce}
      />
      <StorageNotice notice={notice} />
      <TaskList
        tasks={store.tasks}
        ready={ready}
        doneRef={doneRef}
        deleteRef={deleteRef}
        onToggle={handleToggle}
        onDelete={handleDelete}
      />
      <p id="empty-state" className={styles.empty} hidden={!ready || store.tasks.length > 0}>
        No tasks yet.
      </p>
      <LiveAnnouncer announcement={announcement} />
    </main>
  );
}
