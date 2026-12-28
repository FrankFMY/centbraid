/** Tie-breaking identities in the same order as the weights. */
export interface AllocationOptions {
  /** Unique, nonempty strings. Smaller UTF-16 code unit sequences win ties. */
  readonly keys?: readonly string[];
}

/** One input's exact quota and the rounding decision for its magnitude. */
export interface AllocationPart {
  /** Zero-based position in the original weights array. */
  index: number;
  /** Present only when tie-breaking keys were supplied. */
  key?: string;
  weight: bigint;
  /** Whole units of the unsigned quota, before distributing leftovers. */
  base: bigint;
  /** Fractional numerator over the shared denominator, always nonnegative. */
  remainder: bigint;
  /** One magnitude unit if this part won a leftover, zero otherwise. */
  extra: 0n | 1n;
  /** Signed allocation, equal to sign * (base + extra). */
  final: bigint;
}

/** Exact allocation of a signed total, with a common scale for all remainders. */
export interface AllocationExplanation {
  total: bigint;
  /** Direction of the total, including zero for a zero total. */
  sign: -1n | 0n | 1n;
  /** Positive sum of all weights, without fraction reduction. */
  denominator: bigint;
  /** Fresh records in input order, including zero-weight entries. */
  parts: AllocationPart[];
}

function requireTotal(total: bigint): void {
  if (typeof total !== 'bigint') throw new TypeError('total must be a bigint');
}

function readWeights(weights: readonly bigint[]): bigint[] {
  if (!Array.isArray(weights)) throw new TypeError('weights must be an array');
  const length = weights.length;
  if (length === 0) throw new RangeError('weights must be nonempty');
  const copy: bigint[] = [];
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(weights, i)) throw new TypeError(`weights[${i}] is missing`);
    const weight = weights[i];
    if (typeof weight !== 'bigint') throw new TypeError(`weights[${i}] must be a bigint`);
    if (weight < 0n) throw new RangeError(`weights[${i}] must be nonnegative`);
    copy.push(weight);
  }
  return copy;
}

function readKeys(options: AllocationOptions | undefined, length: number): string[] | undefined {
  if (options === undefined) return undefined;
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('options must be a plain object');
  }
  const prototype = Object.getPrototypeOf(options);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('options must be a plain object');
  }
  if (Reflect.ownKeys(options).some(name => name !== 'keys')) {
    throw new TypeError('keys is the only supported option');
  }
  if (!Object.hasOwn(options, 'keys')) return undefined;
  const keys = options.keys;
  if (!Array.isArray(keys)) throw new TypeError('keys must be an array');
  if (keys.length !== length) throw new RangeError('keys and weights must have equal length');
  const seen = new Set<string>();
  const copy: string[] = [];
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(keys, i)) throw new TypeError(`keys[${i}] is missing`);
    const key = keys[i];
    if (typeof key !== 'string') throw new TypeError(`keys[${i}] must be a string`);
    if (key.length === 0) throw new RangeError(`keys[${i}] must be nonempty`);
    if (seen.has(key)) throw new RangeError(`keys[${i}] is a duplicate`);
    seen.add(key);
    copy.push(key);
  }
  return copy;
}

function priority(a: AllocationPart, b: AllocationPart): number {
  if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
  if (a.key !== undefined && b.key !== undefined && a.key !== b.key) {
    return a.key < b.key ? -1 : 1;
  }
  return a.index - b.index;
}

/**
 * Split a signed bigint into input-ordered shares by largest remainder.
 * Weights must be dense, nonnegative bigints with a positive sum. Ties favor
 * earlier positions unless keys are provided. Negating total reverses each share.
 * @throws TypeError for malformed inputs or holes, RangeError for invalid values.
 */
export function allocate(
  total: bigint,
  weights: readonly bigint[],
  options?: AllocationOptions,
): bigint[] {
  return explain(total, weights, options).parts.map(part => part.final);
}

/**
 * Explain the same split as allocate. For each part, the exact magnitude quota
 * is base + remainder / denominator. Extras go to the largest remainders
 * before the sign is applied. Neither input array is reordered or retained.
 * @throws TypeError for malformed inputs or holes, RangeError for invalid values.
 */
export function explain(
  total: bigint,
  weights: readonly bigint[],
  options?: AllocationOptions,
): AllocationExplanation {
  requireTotal(total);
  const values = readWeights(weights);
  const denominator = values.reduce((sum, weight) => sum + weight, 0n);
  if (denominator === 0n) throw new RangeError('weights must have a positive sum');
  const keys = readKeys(options, values.length);
  const sign = total < 0n ? -1n : total > 0n ? 1n : 0n;
  const magnitude = total * sign;
  let remaining = magnitude;
  const parts = values.map((weight, index): AllocationPart => {
    const numerator = magnitude * weight;
    const base = numerator / denominator;
    remaining -= base;
    const part: AllocationPart = {
      index, weight, base, remainder: numerator % denominator, extra: 0n, final: sign * base,
    };
    const key = keys?.[index];
    if (key !== undefined) part.key = key;
    return part;
  });

  // The sum of the fractional quotas is integral and smaller than the part count.
  if (remaining > 0n) {
    for (const part of parts.slice().sort(priority)) {
      part.extra = 1n;
      part.final += sign;
      remaining -= 1n;
      if (remaining === 0n) break;
    }
  }
  return { total, sign, denominator, parts };
}

/**
 * Read one zero-based equal share without constructing a schedule. Earlier
 * indices receive any extra magnitude units, also for negative totals.
 * Uses a constant number of bigint operations regardless of count.
 * @throws TypeError for incorrect types, RangeError unless count is a positive
 * safe integer and index is a safe integer in [0, count).
 */
export function installment(total: bigint, count: number, index: number): bigint {
  requireTotal(total);
  if (typeof count !== 'number' || typeof index !== 'number') {
    throw new TypeError('count and index must be numbers');
  }
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError('count must be a positive safe integer');
  }
  if (!Number.isSafeInteger(index) || index < 0 || index >= count) {
    throw new RangeError('index must be a safe integer from 0 to count - 1');
  }
  const divisor = BigInt(count);
  const magnitude = total < 0n ? -total : total;
  const share = magnitude / divisor + (BigInt(index) < magnitude % divisor ? 1n : 0n);
  return total < 0n ? -share : share;
}
