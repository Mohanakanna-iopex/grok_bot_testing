import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createId } from '../../lib/ids';

test('createId falls back when randomUUID is missing or throws', () => {
  const original = globalThis.crypto;
  const random = Math.random;
  let next = 0;
  Math.random = () => {
    next += 1;
    return next / 17;
  };
  try {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
    const missing = createId();
    assert.match(missing, /^[0-9a-z]+-[0-9a-z]+$/);

    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} });
    const absent = createId();
    assert.match(absent, /^[0-9a-z]+-[0-9a-z]+$/);
    assert.notEqual(absent, missing);

    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {
        randomUUID() {
          throw new Error('blocked');
        },
      },
    });
    const thrown = createId();
    assert.match(thrown, /^[0-9a-z]+-[0-9a-z]+$/);
    assert.notEqual(thrown, absent);
    assert.notEqual(thrown, missing);
  } finally {
    Math.random = random;
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: original });
  }
});
