# Centbraid

Rounding each share of a weighted split independently can lose a minor unit or add one. Centbraid distributes the leftover units so the shares sum to the signed input total. Use `bigint` for amounts and weights.

[Build from source](#run-from-source) · [Release v0.1.0](https://github.com/FrankFMY/centbraid/releases/tag/v0.1.0) · [MIT](https://github.com/FrankFMY/centbraid/blob/main/LICENSE)

```sh
npm install https://github.com/FrankFMY/centbraid/releases/download/v0.1.0/frankfmy-centbraid-0.1.0.tgz
```

This installs `@frankfmy/centbraid` from the [GitHub release](https://github.com/FrankFMY/centbraid/releases/tag/v0.1.0). The pinned archive is ready to use; there is no build step in your application. To verify the download separately, compare its SHA-256 with `SHA256SUMS` on the release page.

```js
import { allocate, explain, installment } from '@frankfmy/centbraid';

const minutes = [120n, 60n, 60n];
const keys = ['batch-03', 'batch-02', 'batch-01'];

allocate(1002n, minutes);            // [501n, 251n, 250n]
allocate(1002n, minutes, { keys });  // [501n, 250n, 251n]
allocate(-1002n, minutes, { keys }); // [-501n, -250n, -251n]
explain(1002n, minutes, { keys }).parts[2].extra; // 1n
installment(1002n, 4, 2);           // 250n
```

![A total of 1,002: 501, 250 and 251 units. The last two shares tie and batch-01 gets the remaining unit.](https://raw.githubusercontent.com/FrankFMY/centbraid/v0.1.0/assets/allocation.png)

## Run from source

Use Node.js 22 or newer and npm. From the repository root, run

```sh
npm ci --ignore-scripts && npm run verify
```

Verification type-checks, builds, runs the tests and executes `examples/quickstart.mjs`. After building, run `npm run example` to see the tie, reordered batches and reversal again.

## Install a local build

After verification, run the following in the repository root to print the tarball path.

```sh
tarball=$(npm pack --ignore-scripts --silent)
echo "$PWD/$tarball"
```

In the consuming project, substitute the printed path in this command.

```sh
npm install --ignore-scripts /absolute/path/to/package.tgz
```

Use the named imports above in an ES module. The package includes TypeScript declarations and has no runtime dependencies.

## API

```ts
interface AllocationOptions {
  readonly keys?: readonly string[];
}

function allocate(total: bigint, weights: readonly bigint[], options?: AllocationOptions): bigint[];
function explain(total: bigint, weights: readonly bigint[], options?: AllocationOptions): AllocationExplanation;
function installment(total: bigint, count: number, index: number): bigint;
```

### `allocate`

Pass a signed total in whole minor units and a nonempty, dense array of nonnegative weights with a positive sum. Zero weights receive zero. A zero total gives all zeros. Results are fresh arrays in input order. Inputs are never changed.

For each weight, divide `abs(total) * weight` by the sum of weights using integer arithmetic. Start with the whole quotient. Give one extra unit to each of the largest remainders until the total is covered. Apply the sign last, so negating the total exactly undoes the split given the same weights and tie order.

Ties favor earlier positions by default. To preserve assignments across reordering, pass a key with each weight and move them together. Keys must be a dense array of unique nonempty strings, one per weight. Smaller strings win by JavaScript UTF-16 code unit order. Comparison is case-sensitive, with no locale rules, trimming or normalization.

### `explain`

Accepts the same inputs and returns a fresh breakdown. All three interfaces are available as type imports from the package.

```ts
interface AllocationExplanation {
  total: bigint;
  sign: -1n | 0n | 1n;
  denominator: bigint;
  parts: AllocationPart[];
}

interface AllocationPart {
  index: number;
  key?: string;
  weight: bigint;
  base: bigint;
  remainder: bigint;
  extra: 0n | 1n;
  final: bigint;
}
```

`denominator` is the positive sum of weights. Each part gives its zero-based input index, optional key and weight. Its exact unsigned quota is the whole `base` plus the unreduced fraction `remainder / denominator`. The remainder is nonnegative and strictly below the denominator. The signed result is `final = sign * (base + extra)`. In the sample, both shorter batches have a fraction of `120/240`. The key `batch-01` wins the extra unit.

### `installment`

Read one of `count` equal parts by zero-based `index`. Both arguments must be safe integer numbers with `count > 0` and `0 <= index < count`. The first `abs(total) % BigInt(count)` parts get one extra magnitude unit. Negative totals reverse the same schedule. Access takes O(1) operations and space with respect to the part count, without building an array.

### Errors and limits

- Wrong types, array holes and malformed options throw `TypeError`. Options may be omitted or a plain object with only the optional `keys` field. Omit the field for positional ties. Explicit `keys: undefined` is invalid.
- Empty weights, negative weights, zero weight sum, mismatched key count, empty or duplicate keys and out-of-range or nonintegral numeric arguments throw `RangeError`. Validation also applies to a zero total.
- Weighted splits use O(n) storage and up to O(n log n) sorting work for n weights. Integer arithmetic costs depend on operand size.
- **Largest remainder is not monotone.** With weights `[5n, 3n, 1n]`, a total of `4n` gives `[2n, 1n, 1n]`, while `5n` gives `[3n, 2n, 0n]`. The last share shrinks when the total increases. Recomputing a larger allocation can therefore require taking back a previously assigned unit.

## Author

**Artem Prianishnikov** · [GitHub](https://github.com/FrankFMY) · [npm](https://www.npmjs.com/~frankfmy) · [Website](https://frankfmy.com)

[Telegram](https://t.me/FrankFMY) · [LinkedIn](https://www.linkedin.com/in/frankfmy/) · [X](https://x.com/FrankFMY) · [Email](mailto:frankfmy@proton.me) · [Gmail](mailto:Pryanishnikovartem@gmail.com)

[MIT License](https://github.com/FrankFMY/centbraid/blob/main/LICENSE) · Copyright 2026 Artem Prianishnikov (FrankFMY).
