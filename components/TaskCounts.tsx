'use client';

import { countTasks, formatTaskCounts, type Task } from '../lib/domain';
import styles from './task-tracker.module.css';

type TaskCountsProps = {
  tasks: readonly Task[];
  ready: boolean;
};

export function TaskCounts({ tasks, ready }: TaskCountsProps) {
  const text = ready ? formatTaskCounts(countTasks(tasks)) : '';
  return (
    <p id="task-counts" className={styles.counts} hidden={!ready}>
      {text}
    </p>
  );
}
