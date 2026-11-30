const test = require('node:test');
const assert = require('node:assert');
const { allocateFefo } = require('../src/services/fefo');

const batches = [
  { id: 1, quantity_remaining: 5, expiry_date: '2027-06-01' },
  { id: 2, quantity_remaining: 5, expiry_date: '2027-01-01' },
  { id: 3, quantity_remaining: 5, expiry_date: null },
  { id: 4, quantity_remaining: 5, expiry_date: '2026-01-01' }, // expired
];

test('takes earliest expiry first and skips expired batches', () => {
  const r = allocateFefo(batches, 7, '2026-11-30');
  assert.deepStrictEqual(r.allocations, [{ batch_id: 2, quantity: 5 }, { batch_id: 1, quantity: 2 }]);
  assert.strictEqual(r.shortfall, 0);
});
test('batches without expiry are used last', () => {
  const r = allocateFefo(batches, 12, '2026-11-30');
  assert.strictEqual(r.allocations.at(-1).batch_id, 3);
});
test('reports shortfall when stock is insufficient', () => {
  assert.strictEqual(allocateFefo(batches, 100, '2026-11-30').shortfall, 100 - 15);
});
test('batch expiring today is still sellable', () => {
  assert.strictEqual(allocateFefo([{ id: 9, quantity_remaining: 1, expiry_date: '2026-11-30' }], 1, '2026-11-30').shortfall, 0);
});
