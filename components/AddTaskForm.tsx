'use client';

import { useRef, useState, type FormEvent, type RefObject } from 'react';
import type { AddCommandResult } from '../hooks/useTaskStore';
import type { FieldErrors, FieldName } from '../lib/domain';
import type { NowFn } from '../lib/storage';
import styles from './task-tracker.module.css';

const FIELDS: ReadonlyArray<{ key: FieldName; id: string; errorId: string; label: string }> = [
  { key: 'title', id: 'task-title', errorId: 'task-title-error', label: 'Title' },
  { key: 'owner', id: 'task-owner', errorId: 'task-owner-error', label: 'Owner' },
  { key: 'dueDate', id: 'task-due', errorId: 'task-due-error', label: 'Due date' },
];

const REPEAT_WINDOW_MS = 500;

type AddTaskFormProps = {
  disabled: boolean;
  now?: NowFn;
  titleRef: RefObject<HTMLInputElement | null>;
  onAdd: (input: { title: string; owner: string; dueDate: string }) => AddCommandResult;
  onAnnounce: (message: string) => void;
};

export function AddTaskForm({ disabled, now, titleRef, onAdd, onAnnounce }: AddTaskFormProps) {
  const ownerRef = useRef<HTMLInputElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);
  const ignoreEmptyUntil = useRef(0);
  const [errors, setErrors] = useState<FieldErrors>({});

  function fieldNode(key: FieldName): HTMLInputElement | null {
    if (key === 'title') {
      return titleRef.current;
    }
    if (key === 'owner') {
      return ownerRef.current;
    }
    return dueRef.current;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = {
      title: titleRef.current ? titleRef.current.value : '',
      owner: ownerRef.current ? ownerRef.current.value : '',
      dueDate: dueRef.current ? dueRef.current.value : '',
    };
    const clock = typeof now === 'function' ? now : () => performance.now();
    const allEmpty = values.title.trim() === '' && values.owner.trim() === '' && values.dueDate.trim() === '';
    if (allEmpty && clock() < ignoreEmptyUntil.current) {
      if (titleRef.current) {
        titleRef.current.focus();
      }
      return;
    }

    const result = onAdd(values);
    if (!result.ok) {
      ignoreEmptyUntil.current = 0;
      setErrors(result.errors);
      onAnnounce('');
      const focusKey = result.focus;
      const node =
        focusKey === 'title' || focusKey === 'owner' || focusKey === 'dueDate' ? fieldNode(focusKey) : null;
      if (node) {
        node.focus();
      }
      return;
    }

    setErrors({});
    ignoreEmptyUntil.current = clock() + REPEAT_WINDOW_MS;
    event.currentTarget.reset();
    if (titleRef.current) {
      titleRef.current.focus();
    }
    onAnnounce(
      result.saved ? 'Task added' : "Task added for this visit only. Tasks can't be saved in this browser.",
    );
  }

  return (
    <form id="task-form" className={styles.form} autoComplete="off" noValidate onSubmit={handleSubmit}>
      <div className={styles.formGrid}>
        {FIELDS.map((field) => {
          const message = errors[field.key] || '';
          const ref = field.key === 'title' ? titleRef : field.key === 'owner' ? ownerRef : dueRef;
          return (
            <div key={field.key} className={styles.field}>
              <label htmlFor={field.id}>{field.label}</label>
              <input
                id={field.id}
                ref={ref}
                name={field.key === 'dueDate' ? 'dueDate' : field.key}
                type={field.key === 'dueDate' ? 'date' : 'text'}
                required
                maxLength={field.key === 'title' ? 200 : field.key === 'owner' ? 100 : undefined}
                autoComplete="off"
                aria-describedby={field.errorId}
                aria-invalid={message ? true : undefined}
                disabled={disabled}
              />
              <p id={field.errorId} className={styles.error} hidden={message === ''}>
                {message}
              </p>
            </div>
          );
        })}
        <button type="submit" disabled={disabled}>
          Add task
        </button>
      </div>
    </form>
  );
}
