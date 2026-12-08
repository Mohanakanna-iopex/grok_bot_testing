import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createControlRefCache } from '../../lib/control-refs';

test('hiding a control keeps its callback, and pruning drops a deleted id', () => {
  const cache = createControlRefCache<HTMLElement>();
  const kept = {} as HTMLElement;
  const hidden = {} as HTMLElement;
  const stale = {} as HTMLElement;

  const keptCallback = cache.refFor('kept');
  const hiddenCallback = cache.refFor('hidden');
  assert.equal(cache.refFor('kept'), keptCallback);
  assert.equal(cache.callbackCount(), 2);

  keptCallback(kept);
  hiddenCallback(hidden);
  assert.equal(cache.get('kept'), kept);
  assert.equal(cache.get('hidden'), hidden);

  hiddenCallback(null);
  assert.equal(cache.get('hidden'), undefined);
  assert.equal(cache.refFor('hidden'), hiddenCallback);
  assert.equal(cache.callbackCount(), 2);

  cache.prune(new Set(['kept', 'hidden']));
  assert.equal(cache.callbackCount(), 2);
  assert.equal(cache.refFor('hidden'), hiddenCallback);

  cache.prune(new Set(['kept']));
  assert.equal(cache.callbackCount(), 1);
  assert.equal(cache.get('hidden'), undefined);
  hiddenCallback(stale);
  assert.equal(cache.get('hidden'), undefined);
  assert.notEqual(cache.refFor('hidden'), hiddenCallback);
  assert.equal(cache.callbackCount(), 2);

  cache.prune(new Set());
  assert.equal(cache.callbackCount(), 0);
  assert.equal(cache.get('kept'), undefined);
  keptCallback(kept);
  assert.equal(cache.get('kept'), undefined);
});
