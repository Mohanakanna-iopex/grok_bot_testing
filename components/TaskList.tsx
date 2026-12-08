'use client';

import { useEffect, useState, type MouseEvent, type RefCallback } from 'react';
import { isOverdue, type Task } from '../lib/domain';
import { allowTaskExitMotion, MOTION } from '../lib/motion';
import { TaskCard } from './TaskCard';
import styles from './task-tracker.module.css';

type TaskListProps = {
  tasks: Task[];
  sourceTasks: readonly Task[];
  today: string;
  ready: boolean;
  doneRef: (id: string) => RefCallback<HTMLInputElement>;
  deleteRef: (id: string) => RefCallback<HTMLButtonElement>;
  onToggle: (id: string, done: boolean, detail: number) => void;
  onDelete: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
  onSwallowedFocus: (id: string) => void;
};

type Slot = {
  id: string;
  task: Task;
  exiting: boolean;
  overdue: boolean;
};

function sourceKey(list: readonly { id: string }[]): string {
  return list.map((item) => item.id).join('\n');
}

function liveTasksDrifted(slots: readonly Slot[], tasks: readonly Task[]): boolean {
  const live = slots.filter((slot) => !slot.exiting);
  if (live.length !== tasks.length) {
    return true;
  }
  for (let index = 0; index < tasks.length; index += 1) {
    if (live[index]?.task !== tasks[index]) {
      return true;
    }
  }
  return false;
}

// Live cards follow nextTasks, which is what the filter just asked to show.
// An exiting card is inserted ahead of the live cards that used to follow it,
// so a delete in the middle collapses there instead of under the last card.
function reconcileSlots(
  slots: readonly Slot[],
  nextTasks: readonly Task[],
  deletedIds: ReadonlySet<string>,
  animate: boolean,
  today: string,
): Slot[] {
  const exits = new Map<string, { slot: Slot; at: number; order: number }>();
  let liveBefore = 0;
  slots.forEach((slot, order) => {
    const becomingExit = deletedIds.has(slot.id) && animate && !slot.exiting;
    if (slot.exiting || becomingExit) {
      if (!exits.has(slot.id)) {
        exits.set(slot.id, {
          at: liveBefore,
          order,
          slot: slot.exiting
            ? slot
            : {
                id: slot.id,
                task: slot.task,
                exiting: true,
                overdue: today !== '' && isOverdue(slot.task, today),
              },
        });
      }
      return;
    }
    if (nextTasks.some((task) => task.id === slot.id) && !deletedIds.has(slot.id)) {
      liveBefore += 1;
    }
  });

  const rows: Slot[] = nextTasks
    .filter((task) => !deletedIds.has(task.id))
    .map((task) => ({ id: task.id, task, exiting: false, overdue: false }));
  const inserts = [...exits.values()].sort((left, right) => right.at - left.at || right.order - left.order);
  for (const item of inserts) {
    const at = Math.min(Math.max(item.at, 0), rows.length);
    rows.splice(at, 0, item.slot);
  }
  return rows;
}

export function TaskList({
  tasks,
  sourceTasks,
  today,
  ready,
  doneRef,
  deleteRef,
  onToggle,
  onDelete,
  onSwallowedFocus,
}: TaskListProps) {
  const [trackedSource, setTrackedSource] = useState(() => sourceKey(sourceTasks));
  const [slots, setSlots] = useState<Slot[]>(() =>
    tasks.map((task) => ({ id: task.id, task, exiting: false, overdue: false })),
  );

  const nextSourceKey = sourceKey(sourceTasks);
  let displaySlots = slots;
  if (nextSourceKey !== trackedSource || liveTasksDrifted(slots, tasks)) {
    const previousIds = trackedSource === '' ? [] : trackedSource.split('\n');
    const nextIds = new Set(nextSourceKey === '' ? [] : nextSourceKey.split('\n'));
    const deletedIds = new Set(previousIds.filter((id) => !nextIds.has(id)));
    const animate = deletedIds.size > 0 && allowTaskExitMotion();
    displaySlots = reconcileSlots(slots, tasks, deletedIds, animate, today);
    setTrackedSource(nextSourceKey);
    setSlots(displaySlots);
  }

  const exitingKey = displaySlots
    .filter((slot) => slot.exiting)
    .map((slot) => slot.id)
    .join('\n');

  useEffect(() => {
    if (exitingKey === '') {
      return undefined;
    }
    const timer = setTimeout(() => {
      setSlots((current) => current.filter((slot) => !slot.exiting));
    }, MOTION.exitMs);
    return () => {
      clearTimeout(timer);
    };
  }, [exitingKey]);

  return (
    <ul id="task-list" className={styles.list} aria-label="Tasks" aria-busy={ready ? undefined : true}>
      {ready ? (
        displaySlots.map((slot) =>
          slot.exiting ? (
            <ExitCard key={'exit-' + slot.id} task={slot.task} overdue={slot.overdue} />
          ) : (
            <TaskCard
              key={slot.id}
              task={slot.task}
              overdue={today !== '' && isOverdue(slot.task, today)}
              doneRef={doneRef(slot.id)}
              deleteRef={deleteRef(slot.id)}
              onToggle={onToggle}
              onDelete={onDelete}
              onSwallowedFocus={onSwallowedFocus}
            />
          ),
        )
      ) : (
        <li className={styles.loading}>Loading tasks...</li>
      )}
    </ul>
  );
}

function ExitCard({ task, overdue }: { task: Task; overdue: boolean }) {
  const cardClass = overdue ? styles.task + ' ' + styles.taskOverdue : task.done ? styles.taskDone : styles.task;
  const titleClass = overdue ? styles.titleOverdue : task.done ? styles.titleDone : styles.title;
  return (
    <li className={styles.exitSlot} aria-hidden="true" inert data-exiting={task.id}>
      <div className={styles.exitInner}>
        <div className={cardClass}>
          <span className={styles.doneLabel}>Done</span>
          <p className={titleClass}>{task.title}</p>
          <p className={styles.meta}>
            <span className={styles.owner}>{task.owner}</span>
            <span className={styles.sep} aria-hidden="true">
              {' · '}
            </span>
            <span className={overdue ? styles.dueOverdue : styles.due}>{task.dueDate}</span>
            {overdue ? <span className={styles.badge}>Overdue</span> : null}
          </p>
          <span className={styles.delete}>Delete</span>
        </div>
      </div>
    </li>
  );
}
