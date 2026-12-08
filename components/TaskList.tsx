'use client';

import type { MouseEvent, RefCallback } from 'react';
import { isOverdue, type Task } from '../lib/domain';
import { TaskCard } from './TaskCard';
import styles from './task-tracker.module.css';

type TaskListProps = {
  tasks: Task[];
  today: string;
  ready: boolean;
  doneRef: (id: string) => RefCallback<HTMLInputElement>;
  deleteRef: (id: string) => RefCallback<HTMLButtonElement>;
  onToggle: (id: string, done: boolean, detail: number) => void;
  onDelete: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
};

export function TaskList({ tasks, today, ready, doneRef, deleteRef, onToggle, onDelete }: TaskListProps) {
  return (
    <ul id="task-list" className={styles.list} aria-label="Tasks" aria-busy={ready ? undefined : true}>
      {ready
        ? tasks.map((task) => (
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
        : (
            <li className={styles.loading}>Loading tasks...</li>
          )}
    </ul>
  );
}
