import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, explain, installment } from '../dist/index.js';

test('closed totals, even on a keyed refund', () => {
  const weights = Object.freeze([1n, 1n, 1n]);
  const options = { keys: ['C', 'A', 'B'] };
  assert.deepEqual(allocate(-100n, weights, options), [-33n, -34n, -33n]);
  assert.deepEqual(allocate(101n, weights), [34n, 34n, 33n]);
  assert.equal(installment(101n, 3, 2), 33n);
  assert.ok(explain(-100n, weights, options));
});
