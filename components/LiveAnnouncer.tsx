'use client';

import { useEffect, useState } from 'react';
import styles from './task-tracker.module.css';

export type Announcement = {
  id: number;
  text: string;
};

export function LiveAnnouncer({ announcement }: { announcement: Announcement }) {
  const [shown, setShown] = useState<Announcement>({ id: 0, text: '' });

  useEffect(() => {
    const next = announcement;
    const timer = setTimeout(() => {
      setShown(next);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [announcement]);

  const text = shown.id === announcement.id ? shown.text : '';

  return (
    <p id="live-status" className={styles.visuallyHidden} aria-live="polite" aria-atomic="true">
      {text}
    </p>
  );
}
