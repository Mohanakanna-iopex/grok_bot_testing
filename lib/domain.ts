import { createId } from './ids';

export const TITLE_MAX = 200;
export const OWNER_MAX = 100;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type Task = {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  done: boolean;
  createdAt: number;
};

export type TaskDeps = {
  id?: string;
  now?: number;
};

export type FieldName = 'title' | 'owner' | 'dueDate';

export type FieldErrors = Partial<Record<FieldName, string>>;

export type ValidationResult = {
  ok: boolean;
  errors: FieldErrors;
};

export type AddTaskResult = {
  tasks: Task[];
  task: Task | null;
};

export type ToggleResult = {
  tasks: Task[];
  changed: boolean;
};

export type DeleteResult = {
  tasks: Task[];
  removed: boolean;
};

export type AddSubmission = {
  ok: boolean;
  task: Task | null;
  tasks: Task[];
  errors: FieldErrors;
  focus: string;
  announcement: string;
};

const FIELD_ORDER: readonly FieldName[] = ['title', 'owner', 'dueDate'];

export function todayLocalISO(now?: Date): string {
  const date = now instanceof Date ? now : new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + month + '-' + day;
}

export function isRealISODate(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const match = ISO_DATE.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Build the date from numeric parts. A date-only string parses as UTC and can shift the day.
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function isOverdue(task: { done?: boolean; dueDate?: unknown } | null | undefined, today?: unknown): boolean {
  const day = typeof today === 'string' ? today : todayLocalISO();
  return Boolean(task) && !task!.done && typeof task!.dueDate === 'string' && task!.dueDate < day;
}

export function filterTasks(tasks: readonly Task[] | null | undefined, filter: string): Task[] {
  if (!Array.isArray(tasks)) {
    return [];
  }
  if (filter === 'open') {
    return tasks.filter((task) => {
      return !task.done;
    });
  }
  if (filter === 'done') {
    return tasks.filter((task) => {
      return task.done;
    });
  }
  return tasks.slice();
}

export function validateTaskInput(input: unknown): ValidationResult {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const title = typeof source.title === 'string' ? source.title.trim() : '';
  const owner = typeof source.owner === 'string' ? source.owner.trim() : '';
  const errors: FieldErrors = {};

  if (typeof source.title !== 'string' || title.length < 1) {
    errors.title = 'Enter a title.';
  } else if (title.length > TITLE_MAX) {
    errors.title = 'Title must be 200 characters or fewer.';
  }
  if (typeof source.owner !== 'string' || owner.length < 1) {
    errors.owner = 'Enter an owner.';
  } else if (owner.length > OWNER_MAX) {
    errors.owner = 'Owner must be 100 characters or fewer.';
  }
  if (!isRealISODate(source.dueDate)) {
    errors.dueDate = 'Choose a due date.';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
  };
}

export function createTask(input: { title: string; owner: string; dueDate: string }, deps?: TaskDeps): Task {
  const options = deps || {};
  return {
    id: options.id || createId(),
    title: input.title.trim(),
    owner: input.owner.trim(),
    dueDate: input.dueDate,
    done: false,
    createdAt: typeof options.now === 'number' ? options.now : Date.now(),
  };
}

function copyTasks(tasks: readonly Task[] | null | undefined): Task[] {
  return Array.isArray(tasks) ? [...tasks] : [];
}

export function addTask(
  tasks: readonly Task[] | null | undefined,
  input: unknown,
  deps?: TaskDeps,
): AddTaskResult {
  const list = copyTasks(tasks);
  if (!validateTaskInput(input).ok || !input || typeof input !== 'object') {
    return { tasks: list, task: null };
  }
  const source = input as { title: string; owner: string; dueDate: string };
  const task = createTask(source, deps);
  return { tasks: list.concat(task), task };
}

export function toggleDone(
  tasks: readonly Task[] | null | undefined,
  id: string,
  done?: boolean,
): ToggleResult {
  if (!Array.isArray(tasks)) {
    return { tasks: [], changed: false };
  }
  const index = findTaskIndex(tasks, id);
  const current = index === -1 ? undefined : tasks[index];
  if (!current) {
    return { tasks: [...tasks], changed: false };
  }
  const nextDone = typeof done === 'boolean' ? done : !current.done;
  const next = [...tasks];
  next[index] = { ...current, done: nextDone };
  return { tasks: next, changed: true };
}

export function deleteTask(tasks: readonly Task[] | null | undefined, id: string): DeleteResult {
  if (!Array.isArray(tasks)) {
    return { tasks: [], removed: false };
  }
  const index = findTaskIndex(tasks, id);
  if (index === -1) {
    return { tasks: [...tasks], removed: false };
  }
  return {
    tasks: [...tasks.slice(0, index), ...tasks.slice(index + 1)],
    removed: true,
  };
}

function findTaskIndex(tasks: readonly Task[], id: string): number {
  for (let i = 0; i < tasks.length; i += 1) {
    const item = tasks[i];
    if (item && item.id === id) {
      return i;
    }
  }
  return -1;
}

export function emptyStateMessage(filter: string, tasks: readonly Task[] | null | undefined): string {
  if (filterTasks(tasks, filter).length > 0) {
    return '';
  }
  if (filter === 'open') {
    return 'No open tasks.';
  }
  if (filter === 'done') {
    return 'No done tasks.';
  }
  return 'No tasks yet.';
}

export type TaskFilter = 'all' | 'open' | 'done';

export type TaskCounts = {
  total: number;
  open: number;
  done: number;
};

export type AdjacentTaskIds = {
  nextId: string;
  previousId: string;
};

export function countTasks(tasks: readonly Task[] | null | undefined): TaskCounts {
  if (!Array.isArray(tasks)) {
    return { total: 0, open: 0, done: 0 };
  }
  let done = 0;
  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];
    if (task && task.done) {
      done += 1;
    }
  }
  return { total: tasks.length, open: tasks.length - done, done };
}

// Total is pluralized. Open and done stay bare numbers: "1 task · 1 open · 0 done".
export function formatTaskCounts(counts: TaskCounts): string {
  const tasks = counts.total === 1 ? 'task' : 'tasks';
  return counts.total + ' ' + tasks + ' · ' + counts.open + ' open · ' + counts.done + ' done';
}

// Unknown filters match everything, the same rule as filterTasks.
export function matchesFilter(filter: string, done: boolean): boolean {
  if (filter === 'open') {
    return done === false;
  }
  if (filter === 'done') {
    return done === true;
  }
  return true;
}

export function adjacentTaskIds(
  tasks: readonly { id: string }[] | null | undefined,
  id: string,
): AdjacentTaskIds {
  if (!Array.isArray(tasks)) {
    return { nextId: '', previousId: '' };
  }
  let index = -1;
  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];
    if (task && task.id === id) {
      index = i;
      break;
    }
  }
  const next = index >= 0 ? tasks[index + 1] : undefined;
  const previous = index > 0 ? tasks[index - 1] : undefined;
  return {
    nextId: next ? next.id : '',
    previousId: previous ? previous.id : '',
  };
}

// Delay until the next local midnight. Built from calendar parts so a date-only
// string is never parsed as UTC. A non-positive result waits a full local day.
export function millisecondsUntilLocalMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const delay = next.getTime() - now.getTime();
  if (delay > 0) {
    return delay;
  }
  return 24 * 60 * 60 * 1000;
}

function firstInvalidField(errors: FieldErrors): string {
  for (let i = 0; i < FIELD_ORDER.length; i += 1) {
    const field = FIELD_ORDER[i];
    if (field && errors[field]) {
      return field;
    }
  }
  return '';
}

export function applyAddSubmission(
  tasks: readonly Task[] | null | undefined,
  input: unknown,
  deps?: TaskDeps,
): AddSubmission {
  const validation = validateTaskInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      task: null,
      tasks: copyTasks(tasks),
      errors: validation.errors,
      focus: firstInvalidField(validation.errors),
      announcement: '',
    };
  }
  const added = addTask(tasks, input, deps);
  if (!added.task) {
    return {
      ok: false,
      task: null,
      tasks: added.tasks,
      errors: validation.errors,
      focus: '',
      announcement: '',
    };
  }
  return {
    ok: true,
    task: added.task,
    tasks: added.tasks,
    errors: {},
    focus: 'title',
    announcement: 'Task added',
  };
}
