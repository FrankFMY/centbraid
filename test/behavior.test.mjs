import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, explain, installment } from '../dist/index.js';

const sum = values => values.reduce((a, b) => a + b, 0n);
const abs = value => value < 0n ? -value : value;

test('fractional quotas outrank input position, weight and key', () => {
  // The quotas are 3 + 5/10, 2 + 1/10 and 1 + 4/10.
  assert.deepEqual(allocate(7n, [5n, 3n, 2n]), [4n, 2n, 1n]);
  const weights = [6n, 3n, 1n, 0n];
  const options = { keys: ['a', 'b', 'c', 'd'] };
  assert.deepEqual(allocate(8n, weights, options), [5n, 2n, 1n, 0n]);
  assert.deepEqual(allocate(-8n, weights, options), [-5n, -2n, -1n, 0n]);
  assert.deepEqual(allocate(0n, weights), [0n, 0n, 0n, 0n]);
  assert.deepEqual(allocate(-42n, [0n, 7n, 0n]), [0n, -42n, 0n]);
  assert.deepEqual(allocate(1n, [10n]), [1n]);
});

test('explanations keep the unreduced denominator and unsigned quota arithmetic', () => {
  assert.deepEqual(explain(-7n, [4n, 2n, 2n], { keys: ['a', 'c', 'b'] }), {
    total: -7n, sign: -1n, denominator: 8n,
    parts: [
      { index: 0, key: 'a', weight: 4n, base: 3n, remainder: 4n, extra: 0n, final: -3n },
      { index: 1, key: 'c', weight: 2n, base: 1n, remainder: 6n, extra: 1n, final: -2n },
      { index: 2, key: 'b', weight: 2n, base: 1n, remainder: 6n, extra: 1n, final: -2n },
    ],
  });
  assert.deepEqual(explain(0n, [9n]), {
    total: 0n, sign: 0n, denominator: 9n,
    parts: [{ index: 0, weight: 9n, base: 0n, remainder: 0n, extra: 0n, final: 0n }],
  });
});

test('ties follow position or ascending UTF-16 code units, even across reorderings', () => {
  assert.deepEqual(allocate(2n, [1n, 1n, 1n]), [1n, 1n, 0n]);
  const keys = ['\uE000', 'a', 'Z', '10', '2', '😀', ' ', 'aa'];
  const priority = [' ', '10', '2', 'Z', 'a', 'aa', '😀', '\uE000'];
  for (let i = 0; i < keys.length; i++) {
    const reordered = keys.slice(i).concat(keys.slice(0, i));
    for (let take = 1; take < keys.length; take++) {
      assert.deepEqual(allocate(BigInt(take), keys.map(() => 1n), { keys: reordered }),
        reordered.map(key => priority.indexOf(key) < take ? 1n : 0n));
    }
  }
  // Different whole quotas can have equal remainders.
  assert.deepEqual(allocate(2n, [3n, 1n], { keys: ['b', 'a'] }), [1n, 1n]);
  assert.deepEqual(allocate(-2n, [1n, 3n], { keys: ['a', 'b'] }), [-1n, -1n]);
});

test('inputs can be frozen and every output is independent', () => {
  const weights = Object.freeze([1n, 1n]);
  const options = Object.freeze({ keys: Object.freeze(['b', 'a']) });
  const result = allocate(1n, weights, options);
  const report = explain(1n, weights, options);
  result.reverse();
  report.parts[0].final = 12n;
  report.parts.reverse();
  assert.deepEqual(allocate(1n, weights, options), [0n, 1n]);
  assert.deepEqual(explain(1n, weights, options).parts.map(p => p.final), [0n, 1n]);
  const mutable = [2n, 3n];
  const keys = ['x', 'y'];
  const before = explain(5n, mutable, { keys });
  mutable[0] = 9n;
  keys[0] = 'z';
  assert.equal(before.parts[0].weight, 2n);
  assert.equal(before.parts[0].key, 'x');
});

test('extreme magnitudes preserve a one-unit difference in remainders', () => {
  const huge = 1n << 4096n;
  const weights = [huge, huge + 1n];
  const total = huge * sum(weights) + 1n;
  const expected = [huge ** 2n, huge * (huge + 1n) + 1n];
  assert.deepEqual(allocate(total, weights), expected);
  assert.deepEqual(allocate(-total, weights), expected.map(x => -x));
  assert.deepEqual(explain(-total, weights).parts.map(p => p.remainder), weights);
});

test('a larger total can reduce a share', () => {
  assert.deepEqual(allocate(4n, [5n, 3n, 1n]), [2n, 1n, 1n]);
  assert.deepEqual(allocate(5n, [5n, 3n, 1n]), [3n, 2n, 0n]);
});

// Enumerate every nonnegative split. Minimize the sum of squared distances
// to the exact quotas, scaled by the squared denominator. Visiting larger
// shares first in priority order breaks equal-cost ties without sorting residues.
function closestSplit(total, weights, order) {
  const scale = sum(weights);
  const split = Array(weights.length);
  let best, least;
  function visit(position, left, cost) {
    const i = order[position];
    const last = position === order.length - 1;
    for (let units = left; units >= (last ? left : 0n); units--) {
      split[i] = units;
      const error = units * scale - total * weights[i];
      const score = cost + error * error;
      if (!last) visit(position + 1, left - units, score);
      else if (least === undefined || score < least) {
        least = score;
        best = split.slice();
      }
    }
  }
  visit(0, total, 0n);
  return best;
}

test('all small triples agree with exhaustive minimum-error splits', () => {
  for (let a = 0n; a <= 3n; a++) {
    for (let b = 0n; b <= 3n; b++) {
      for (let c = 0n; c <= 3n; c++) {
        const weights = [a, b, c];
        if (sum(weights) === 0n) continue;
        for (let t = 0n; t <= 8n; t++) {
          assert.deepEqual(allocate(t, weights), closestSplit(t, weights, [0, 1, 2]));
          assert.deepEqual(allocate(-t, weights, { keys: ['c', 'a', 'b'] }),
            closestSplit(t, weights, [1, 2, 0]).map(x => -x));
        }
      }
    }
  }
});

test('seeded allocations conserve totals, satisfy quotas and reverse exactly', () => {
  let state = 0x31a5b;
  function next(limit) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) % limit;
  }
  for (let trial = 0; trial < 350; trial++) {
    const weights = Array.from({ length: 1 + next(32) }, () => BigInt(next(17)));
    if (!sum(weights)) weights[0] = 1n;
    const keys = weights.map((_, i) => String(i));
    const magnitude = BigInt(next(10000)) << BigInt(next(256));
    const total = trial % 2 ? magnitude : -magnitude;
    const amounts = allocate(total, weights, { keys });
    const report = explain(total, weights, { keys });
    assert.equal(sum(amounts), total);
    assert.equal(report.total, total);
    assert.equal(report.sign, total < 0n ? -1n : total > 0n ? 1n : 0n);
    assert.equal(report.denominator, sum(weights));
    assert.equal(report.parts.length, weights.length);
    for (const [i, part] of report.parts.entries()) {
      assert.equal(part.index, i);
      assert.equal(part.key, keys[i]);
      assert.equal(part.weight, weights[i]);
      assert.equal(part.base * report.denominator + part.remainder, magnitude * weights[i]);
      assert.ok(part.remainder >= 0n && part.remainder < report.denominator);
      assert.ok(part.extra === 0n || (part.extra === 1n && part.remainder > 0n));
      assert.equal(part.base + part.extra, abs(amounts[i]));
      assert.equal(part.final, amounts[i]);
    }
    assert.deepEqual(allocate(-total, weights, { keys }), amounts.map(x => -x));
    assert.deepEqual(allocate(total, weights.map(w => w * 37n), { keys }), amounts);
    assert.deepEqual(allocate(total, weights.toReversed(), { keys: keys.toReversed() }),
      amounts.toReversed());
  }
});

for (const split of [allocate, explain]) {
  test(`${split.name} validates every input even at zero total`, () => {
    for (const value of [0, '0', null, undefined, true, Object(1n), {}, Symbol()]) {
      assert.throws(() => split(value, [1n]), TypeError);
      assert.throws(() => split(0n, [1n, value]), TypeError);
    }
    for (const value of [0, 0n, null, undefined, true, Object('0'), {}, Symbol()]) {
      assert.throws(() => split(0n, [1n], { keys: [value] }), TypeError);
    }
    assert.doesNotThrow(() => split(0n, [1n], { keys: ['0'] }));
    for (const values of [null, undefined, 1n, { 0: 1n, length: 1 }, new BigInt64Array([1n]), [1n, , 2n]]) {
      assert.throws(() => split(0n, values), TypeError);
    }
    for (const weights of [[], [0n], [0n, 0n], [2n, -1n]]) {
      assert.throws(() => split(0n, weights), RangeError);
    }
    for (const options of [null, false, 1, 'a', [], new Map(), { key: ['a'] },
      { keys: undefined }, { keys: null }, { keys: 'a' }, { keys: Array(1) }]) {
      assert.throws(() => split(0n, [1n], options), TypeError);
    }
    for (const keys of [[], ['a'], ['a', 'b', 'c'], ['x', 'x'], ['', 'b']]) {
      assert.throws(() => split(0n, [1n, 0n], { keys }), RangeError);
    }
    const hole = Array(1);
    Object.setPrototypeOf(hole, { 0: 1n });
    assert.throws(() => split(1n, hole), TypeError);
    Object.setPrototypeOf(hole, { 0: 'a' });
    assert.throws(() => split(1n, [1n], { keys: hole }), TypeError);
    assert.doesNotThrow(() => split(0n, [1n], {}));
  });
}

test('installments favor the earliest indices and match equal allocation', () => {
  for (let count = 1; count <= 20; count++) {
    const equal = Array(count).fill(1n);
    for (let total = -45n; total <= 45n; total++) {
      const page = equal.map((_, i) => installment(total, count, i));
      assert.deepEqual(page, allocate(total, equal));
      assert.equal(sum(page), total);
      for (let i = 1; i < count; i++) assert.ok(abs(page[i - 1]) >= abs(page[i]));
      assert.ok(abs(page[0]) - abs(page.at(-1)) <= 1n);
    }
  }
});

test('installments support direct access at the safe integer limit', () => {
  const count = Number.MAX_SAFE_INTEGER;
  const base = 1n << 2048n;
  const total = (base + 1n) * BigInt(count) - 1n;
  assert.equal(installment(total, count, count - 2), base + 1n);
  assert.equal(installment(-total, count, count - 1), -base);
  assert.equal(installment(total, 1, 0), total);
});

test('installments require bigint totals and safe, in-range numeric positions', () => {
  for (const value of [1, '1', null, undefined, Object(1n)]) {
    assert.throws(() => installment(value, 1, 0), TypeError);
  }
  for (const value of [1n, '1', null, true, undefined, Object(1)]) {
    assert.throws(() => installment(0n, value, 0), TypeError);
    assert.throws(() => installment(0n, 2, value), TypeError);
  }
  for (const value of [-1, 0.5, NaN, Infinity, -Infinity, 2 ** 53]) {
    assert.throws(() => installment(0n, value, 0), RangeError);
    assert.throws(() => installment(0n, 2, value), RangeError);
  }
  assert.throws(() => installment(1n, 0, 0), RangeError);
  assert.throws(() => installment(1n, 2, 2), RangeError);
});
