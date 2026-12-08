'use client';

import { useRef, type ChangeEvent, type MouseEvent, type RefCallback } from 'react';
import type { Task } from '../lib/domain';
import { OverdueBadge } from './OverdueBadge';
import styles from './task-tracker.module.css';

type TaskCardProps = {
  task: Task;
  overdue: boolean;
  doneRef: RefCallback<HTMLInputElement>;
  deleteRef: RefCallback<HTMLButtonElement>;
  onToggle: (id: string, done: boolean, detail: number) => void;
  onDelete: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
  onSwallowedFocus: (id: string) => void;
};

export function TaskCard({
  task,
  overdue,
  doneRef,
  deleteRef,
  onToggle,
  onDelete,
  onSwallowedFocus,
}: TaskCardProps) {
  const clickDetail = useRef(0);
  const doneName = 'Mark "' + task.title + '" as done';
  const deleteName = 'Delete task ' + task.title;

  function rememberClick(event: MouseEvent<HTMLElement>) {
    clickDetail.current = event.detail;
    if (event.detail <= 1) {
      return;
    }
    event.preventDefault();
    const input =
      event.currentTarget instanceof HTMLInputElement
        ? event.currentTarget
        : event.currentTarget.querySelector('input');
    const done = task.done;
    const id = task.id;
    // The checkbox flips before this listener. Restoring it here can be undone
    // by the click's canceled activation, so put the controlled value back
    // after the click finishes and before the next paint. preventDefault also
    // cancels the activation that would refocus the checkbox, so the same
    // microtask puts focus back: this row's box if it is still rendered, else
    // the next visible checkbox, the previous one, or Title.
    queueMicrotask(() => {
      if (input && input.isConnected) {
        input.checked = done;
        input.focus();
        return;
      }
      onSwallowedFocus(id);
    });
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const detail = clickDetail.current;
    clickDetail.current = 0;
    onToggle(task.id, event.target.checked, detail);
  }
  const cardClass = overdue ? styles.task + ' ' + styles.taskOverdue : task.done ? styles.taskDone : styles.task;
  const titleClass = overdue ? styles.titleOverdue : task.done ? styles.titleDone : styles.title;
  return (
    <li className={cardClass} data-id={task.id} data-overdue={overdue ? 'true' : 'false'}>
      <label className={styles.doneLabel} onClickCapture={rememberClick}>
        <input
          ref={doneRef}
          className={styles.doneInput}
          type="checkbox"
          checked={task.done}
          data-action="toggle-done"
          onClickCapture={rememberClick}
          onChange={handleChange}
        />
        <span className={styles.visuallyHidden}>{doneName}</span>
        <span aria-hidden="true">Done</span>
      </label>
      <p className={titleClass}>{task.title}</p>
      <p className={styles.meta}>
        <span className={styles.visuallyHidden}>Owner </span>
        <span className={styles.owner}>{task.owner}</span>
        <span className={styles.sep} aria-hidden="true">
          {' · '}
        </span>
        <span className={styles.visuallyHidden}>Due </span>
        <span className={overdue ? styles.dueOverdue : styles.due}>{task.dueDate}</span>
        {overdue ? (
          <>
            <span className={styles.visuallyHidden}> </span>
            <OverdueBadge />
          </>
        ) : null}
      </p>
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
