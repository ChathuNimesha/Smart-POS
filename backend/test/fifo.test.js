const test = require('node:test');
const assert = require('node:assert');
const { allocateFifo } = require('../src/services/fifo');

const batches = [
  { id: 1, quantity_remaining: 5, expiry_date: '2027-06-01', received_at: '2026-10-01' },
  { id: 2, quantity_remaining: 5, expiry_date: '2027-01-01', received_at: '2026-11-01' },
  { id: 3, quantity_remaining: 5, expiry_date: null, received_at: '2026-12-01' },
  { id: 4, quantity_remaining: 5, expiry_date: '2026-01-01', received_at: '2026-09-01' },
];

test('takes oldest received batch first and skips expired batches', () => {
  const r = allocateFifo(batches, 7, '2026-11-30');
  assert.deepStrictEqual(r.allocations, [{ batch_id: 1, quantity: 5 }, { batch_id: 2, quantity: 2 }]);
  assert.strictEqual(r.shortfall, 0);
});
test('batches with the same receipt date use id order', () => {
  const sameDate = [
    { id: 4, quantity_remaining: 1, received_at: '2026-11-01' },
    { id: 2, quantity_remaining: 1, received_at: '2026-11-01' },
  ];
  const r = allocateFifo(sameDate, 2, '2026-11-30');
  assert.deepStrictEqual(r.allocations, [{ batch_id: 2, quantity: 1 }, { batch_id: 4, quantity: 1 }]);
});
test('reports shortfall when stock is insufficient', () => {
  assert.strictEqual(allocateFifo(batches, 100, '2026-11-30').shortfall, 100 - 15);
});
test('batch expiring today is still sellable', () => {
  assert.strictEqual(allocateFifo([{ id: 9, quantity_remaining: 1, expiry_date: '2026-11-30', received_at: '2026-11-01' }], 1, '2026-11-30').shortfall, 0);
});
test('reports shortfall after excluding expired stock', () => {
  assert.strictEqual(allocateFifo([{ id: 9, quantity_remaining: 5, expiry_date: '2026-01-01', received_at: '2025-01-01' }], 1, '2026-11-30').shortfall, 1);
});
