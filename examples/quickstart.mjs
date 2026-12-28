import { allocate, explain, installment } from '@frankfmy/centbraid';

// Split a synthetic processing charge by recorded worker minutes.
const charge = 1002n;
const batches = [
  { id: 'batch-03', minutes: 120n },
  { id: 'batch-02', minutes: 60n },
  { id: 'batch-01', minutes: 60n },
];
const weights = batches.map(batch => batch.minutes);
const keys = batches.map(batch => batch.id);

// The two shorter batches tie for the last unit.
console.log('Input order breaks the tie', allocate(charge, weights));
const report = explain(charge, weights, { keys });
console.log('Key order breaks the tie', report.parts.map(part => ({
  batch: part.key,
  base: part.base,
  fraction: `${part.remainder}/${report.denominator}`,
  extra: part.extra,
  charge: part.final,
})));

// A later import lists the same batches in reverse order.
const reversed = batches.toReversed();
const reorderedWeights = reversed.map(batch => batch.minutes);
const options = { keys: reversed.map(batch => batch.id) };
const amounts = allocate(charge, reorderedWeights, options);
const undo = allocate(-charge, reorderedWeights, options);
console.log('Reordered charge and reversal', reversed.map(({ id }, index) => ({
  batch: id,
  charge: amounts[index],
  undo: undo[index],
  net: amounts[index] + undo[index],
})));

// Read just the third of four equal installments of the original charge.
console.log('Installment 3 of 4', installment(charge, 4, 2));
