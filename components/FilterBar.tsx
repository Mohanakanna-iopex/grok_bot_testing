'use client';

import type { TaskFilter } from '../lib/domain';
import styles from './task-tracker.module.css';

const OPTIONS: ReadonlyArray<{ value: TaskFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'done', label: 'Done' },
];

type FilterBarProps = {
  value: TaskFilter;
  onChange: (value: TaskFilter) => void;
};

export function FilterBar({ value, onChange }: FilterBarProps) {
  return (
    <fieldset id="filter" className={styles.filter}>
      <legend>Show</legend>
      <div className={styles.choices}>
        {OPTIONS.map((option) => (
          <label key={option.value} className={styles.choice}>
            <input
              type="radio"
              name="filter"
              value={option.value}
              checked={value === option.value}
              onChange={() => {
                onChange(option.value);
              }}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
