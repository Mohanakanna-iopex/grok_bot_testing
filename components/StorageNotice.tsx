'use client';

import { STORAGE_NOTICE, STORAGE_RELOAD_NOTICE } from '../lib/storage';
import type { NoticeMode } from '../hooks/useTaskStore';
import styles from './task-tracker.module.css';

export function StorageNotice({ notice }: { notice: NoticeMode }) {
  const text = notice === 'reload' ? STORAGE_RELOAD_NOTICE : notice === 'unavailable' ? STORAGE_NOTICE : '';
  return (
    <div id="storage-notice" className={text ? styles.notice : undefined} role="status" aria-live="polite" aria-atomic="true">
      {text}
    </div>
  );
}
