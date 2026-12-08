import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import {
  adjacentTaskIds,
  countTasks,
  formatTaskCounts,
  matchesFilter,
  millisecondsUntilLocalMidnight,
  type Task,
} from '../../lib/domain';

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'Prepare Q1 report',
    owner: 'Priya',
    dueDate: '2026-12-15',
    done: false,
    createdAt: 1,
    ...overrides,
  };
}

test('countTasks and the counts line follow the v1 wording', () => {
  assert.deepEqual(countTasks(null), { total: 0, open: 0, done: 0 });
  assert.deepEqual(countTasks(undefined), { total: 0, open: 0, done: 0 });
  assert.deepEqual(countTasks([]), { total: 0, open: 0, done: 0 });
  const tasks = [
    task({ id: 'a', done: false }),
    task({ id: 'b', done: true }),
    task({ id: 'c', done: true }),
  ];
  assert.deepEqual(countTasks(tasks), { total: 3, open: 1, done: 2 });
  assert.equal(formatTaskCounts(countTasks(tasks)), '3 tasks · 1 open · 2 done');
});

test('formatTaskCounts pluralizes the total for 0, 1, and 2', () => {
  assert.equal(formatTaskCounts({ total: 0, open: 0, done: 0 }), '0 tasks · 0 open · 0 done');
  assert.equal(formatTaskCounts({ total: 1, open: 1, done: 0 }), '1 task · 1 open · 0 done');
  assert.equal(formatTaskCounts({ total: 2, open: 1, done: 1 }), '2 tasks · 1 open · 1 done');
});

test('matchesFilter treats an unknown value as all', () => {
  assert.equal(matchesFilter('all', false), true);
  assert.equal(matchesFilter('all', true), true);
  assert.equal(matchesFilter('open', false), true);
  assert.equal(matchesFilter('open', true), false);
  assert.equal(matchesFilter('done', true), true);
  assert.equal(matchesFilter('done', false), false);
  assert.equal(matchesFilter('nope', true), true);
  assert.equal(matchesFilter('nope', false), true);
});

test('adjacentTaskIds uses the list it is given', () => {
  const tasks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(adjacentTaskIds(tasks, 'b'), { nextId: 'c', previousId: 'a' });
  assert.deepEqual(adjacentTaskIds(tasks, 'a'), { nextId: 'b', previousId: '' });
  assert.deepEqual(adjacentTaskIds(tasks, 'c'), { nextId: '', previousId: 'b' });
  assert.deepEqual(adjacentTaskIds(tasks, 'missing'), { nextId: '', previousId: '' });
  assert.deepEqual(adjacentTaskIds(null, 'a'), { nextId: '', previousId: '' });
  assert.deepEqual(adjacentTaskIds([], 'a'), { nextId: '', previousId: '' });
});

test('millisecondsUntilLocalMidnight waits until the next local midnight', () => {
  const evening = new Date(2026, 11, 8, 22, 0, 0);
  assert.equal(millisecondsUntilLocalMidnight(evening), 2 * 60 * 60 * 1000);
  const justBefore = new Date(2026, 11, 8, 23, 59, 30);
  assert.equal(millisecondsUntilLocalMidnight(justBefore), 30 * 1000);
  const midnight = new Date(2026, 11, 9, 0, 0, 0, 0);
  assert.equal(millisecondsUntilLocalMidnight(midnight), 24 * 60 * 60 * 1000);
  assert.equal(millisecondsUntilLocalMidnight(new Date(Number.NaN)), 24 * 60 * 60 * 1000);
});

test('overdue styling uses text colour and a left border, not colour alone', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const css = fs.readFileSync(path.join(root, 'components/task-tracker.module.css'), 'utf8');
  const globals = fs.readFileSync(path.join(root, 'app/globals.css'), 'utf8');
  assert.match(css, /\.titleOverdue,\s*\.dueOverdue,\s*\.badge\s*\{[^}]*color:\s*var\(--overdue\)/);
  assert.match(css, /\.taskOverdue\s*\{[^}]*border-left-color:\s*var\(--overdue\)/);
  assert.match(css, /\.meta\s*\{[^}]*gap:\s*0\.25rem 0\.5rem/);
  assert.match(css, /\.choice\s*\{[^}]*min-width:\s*2\.75rem;\s*min-height:\s*2\.75rem/);
  assert.match(css, /\.due,\s*\.dueOverdue\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.choice:has\(input:checked\)/);
  assert.match(globals, /--overdue:\s*#b00020/);
  assert.match(globals, /--overdue:\s*#ff8a8a/);
});
