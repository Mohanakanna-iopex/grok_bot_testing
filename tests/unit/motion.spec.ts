import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { MOTION, allowTaskExitMotion, motionDuration, prefersReducedMotion } from '../../lib/motion';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('motion durations collapse to 0.01ms when reduced motion is requested', () => {
  assert.equal(motionDuration(MOTION.enterMs, false), '180ms');
  assert.equal(motionDuration(MOTION.toggleMs, false), '150ms');
  assert.equal(motionDuration(MOTION.exitMs, false), '180ms');
  assert.equal(motionDuration(MOTION.themeMs, false), '200ms');
  assert.equal(motionDuration(MOTION.badgeMs, false), '180ms');
  assert.equal(motionDuration(MOTION.enterMs, true), '0.01ms');
  assert.equal(prefersReducedMotion({ matches: true }), true);
  assert.equal(prefersReducedMotion({ matches: false }), false);
  assert.equal(prefersReducedMotion(null), false);
  assert.equal(allowTaskExitMotion(), false);

  const previous = globalThis.window;
  globalThis.window = {
    matchMedia(query: string) {
      return { matches: query.includes('reduce') };
    },
  } as unknown as Window & typeof globalThis;
  assert.equal(prefersReducedMotion(), true);
  assert.equal(allowTaskExitMotion(), false);
  globalThis.window = {
    matchMedia() {
      return { matches: false };
    },
  } as unknown as Window & typeof globalThis;
  assert.equal(prefersReducedMotion(), false);
  assert.equal(allowTaskExitMotion(), true);
  globalThis.window = {
    matchMedia() {
      throw new Error('unavailable');
    },
  } as unknown as Window & typeof globalThis;
  assert.equal(prefersReducedMotion(), false);
  assert.equal(allowTaskExitMotion(), false);
  if (previous === undefined) {
    Reflect.deleteProperty(globalThis, 'window');
  } else {
    globalThis.window = previous;
  }
});

test('styles honour reduced motion and keep the exit shift at 8px otherwise', () => {
  const globals = fs.readFileSync(path.join(root, 'app/globals.css'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'components/task-tracker.module.css'), 'utf8');
  assert.match(globals, new RegExp(`--motion-enter:\\s*${MOTION.enterMs}ms`));
  assert.match(globals, new RegExp(`--motion-toggle:\\s*${MOTION.toggleMs}ms`));
  assert.match(globals, new RegExp(`--motion-exit:\\s*${MOTION.exitMs}ms`));
  assert.match(globals, new RegExp(`--motion-theme:\\s*${MOTION.themeMs}ms`));
  assert.match(globals, new RegExp(`--motion-badge:\\s*${MOTION.badgeMs}ms`));
  assert.match(globals, /--motion-shift:\s*8px/);
  const reduced = globals.slice(globals.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /--motion-enter:\s*0\.01ms/);
  assert.match(reduced, /--motion-toggle:\s*0\.01ms/);
  assert.match(reduced, /--motion-exit:\s*0\.01ms/);
  assert.match(reduced, /--motion-theme:\s*0\.01ms/);
  assert.match(reduced, /--motion-badge:\s*0\.01ms/);
  assert.match(reduced, /--motion-shift:\s*0px/);
  assert.match(css, /@keyframes card-enter/);
  assert.match(css, /translateY\(var\(--motion-shift\)\)/);
  assert.match(css, /@keyframes card-exit/);
  assert.match(css, /grid-template-rows:\s*0fr/);
  assert.match(css, /@keyframes badge-in/);
  assert.match(css, /@keyframes done-in/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)[\s\S]*transform:\s*none/);
});
