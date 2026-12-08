'use client';

import type { StorageLike } from '../lib/storage';
import type { ThemePreference } from '../lib/theme';
import { useTheme } from '../hooks/useTheme';
import styles from './theme-toggle.module.css';

const OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

type ThemeToggleProps = {
  storage?: StorageLike | null;
};

export function ThemeToggle({ storage }: ThemeToggleProps) {
  const { preference, setPreference } = useTheme(storage);

  return (
    <div className={styles.group} role="group" aria-label="Theme">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={styles.option}
          aria-pressed={preference === option.value}
          onClick={() => {
            setPreference(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
