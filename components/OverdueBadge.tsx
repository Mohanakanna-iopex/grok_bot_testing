'use client';

import styles from './task-tracker.module.css';

export function OverdueBadge() {
  return <span className={styles.badge}>Overdue</span>;
}
