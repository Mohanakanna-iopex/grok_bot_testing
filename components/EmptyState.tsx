'use client';

import styles from './task-tracker.module.css';

export function EmptyState({ message }: { message: string }) {
  return (
    <p id="empty-state" className={styles.empty} hidden={message === ''}>
      {message}
    </p>
  );
}
