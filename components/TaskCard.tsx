'use client';

import type { MouseEvent, RefCallback } from 'react';
import type { Task } from '../lib/domain';
import { OverdueBadge } from './OverdueBadge';
import styles from './task-tracker.module.css';

type TaskCardProps = {
  task: Task;
  overdue: boolean;
  doneRef: RefCallback<HTMLInputElement>;
  deleteRef: RefCallback<HTMLButtonElement>;
  onToggle: (id: string, done: boolean) => void;
  onDelete: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
};

export function TaskCard({ task, overdue, doneRef, deleteRef, onToggle, onDelete }: TaskCardProps) {
  const doneName = 'Mark "' + task.title + '" as done';
  const deleteName = 'Delete task ' + task.title;
  const cardClass = overdue ? styles.task + ' ' + styles.taskOverdue : task.done ? styles.taskDone : styles.task;
  const titleClass = overdue ? styles.titleOverdue : task.done ? styles.titleDone : styles.title;
  return (
    <li className={cardClass} data-id={task.id} data-overdue={overdue ? 'true' : 'false'}>
      <label className={styles.doneLabel}>
        <input
          ref={doneRef}
          className={styles.doneInput}
          type="checkbox"
          checked={task.done}
          data-action="toggle-done"
          onChange={(event) => {
            onToggle(task.id, event.target.checked);
          }}
        />
        <span className={styles.visuallyHidden}>{doneName}</span>
        <span aria-hidden="true">Done</span>
      </label>
      <div className={styles.body}>
        <p className={titleClass}>{task.title}</p>
        <p className={styles.meta}>
          <span className={styles.visuallyHidden}>Owner </span>
          <span className={styles.owner}>{task.owner}</span>
          {' · '}
          <span className={styles.visuallyHidden}>Due </span>
          <span className={overdue ? styles.dueOverdue : styles.due}>{task.dueDate}</span>
          {overdue ? <OverdueBadge /> : null}
        </p>
      </div>
      <button
        ref={deleteRef}
        type="button"
        className={styles.delete}
        data-action="delete"
        onClick={(event) => {
          onDelete(task.id, event);
        }}
      >
        <span className={styles.visuallyHidden}>{deleteName}</span>
        <span aria-hidden="true">Delete</span>
      </button>
    </li>
  );
}
