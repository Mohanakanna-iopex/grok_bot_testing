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
};

type ExitingCard = {
  task: Task;
  overdue: boolean;
};

export function TaskList({
  tasks,
  sourceTasks,
  today,
  ready,
  doneRef,
  deleteRef,
  onToggle,
  onDelete,
}: TaskListProps) {
  const [trackedSource, setTrackedSource] = useState(sourceTasks);
  const [exiting, setExiting] = useState<ExitingCard[]>([]);

  if (sourceTasks !== trackedSource) {
    const nextIds = new Set(sourceTasks.map((task) => task.id));
    const removed = trackedSource.filter((task) => !nextIds.has(task.id));
    setTrackedSource(sourceTasks);
    if (removed.length > 0 && allowTaskExitMotion()) {
      setExiting((current) => {
        const seen = new Set(current.map((item) => item.task.id));
        const added = removed
          .filter((task) => !seen.has(task.id))
          .map((task) => ({ task, overdue: today !== '' && isOverdue(task, today) }));
        return added.length > 0 ? current.concat(added) : current;
      });
    }
  }

  useEffect(() => {
    if (exiting.length === 0) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setExiting([]);
    }, MOTION.exitMs);
    return () => {
      clearTimeout(timer);
    };
  }, [exiting]);

  return (
    <ul id="task-list" className={styles.list} aria-label="Tasks" aria-busy={ready ? undefined : true}>
      {ready ? (
        tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            overdue={today !== '' && isOverdue(task, today)}
            doneRef={doneRef(task.id)}
            deleteRef={deleteRef(task.id)}
            onToggle={onToggle}
            onDelete={onDelete}
          />
        ))
      ) : (
        <li className={styles.loading}>Loading tasks...</li>
      )}
      {exiting.map((item) => (
        <ExitCard key={'exit-' + item.task.id} task={item.task} overdue={item.overdue} />
      ))}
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
