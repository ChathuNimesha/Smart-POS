const test = require('node:test');
const assert = require('node:assert');
const { ses, sma, dailySeries, reorderSuggestion, backtest } = require('../src/services/forecast');

test('ses of a constant series is that constant', () => assert.strictEqual(ses([4, 4, 4, 4]), 4));
test('sma uses the last n values', () => assert.strictEqual(sma([1, 2, 3, 4], 2), 3.5));
test('dailySeries has one entry per day, zero-filled', () => {
  const s = dailySeries({}, 30);
  assert.strictEqual(s.length, 30);
  assert.ok(s.every((v) => v === 0));
});
test('reorder covers lead time + safety days minus stock', () =>
  assert.strictEqual(reorderSuggestion({ daily: 2, leadDays: 7, stock: 5, safetyDays: 3 }), 15));
test('no reorder when stock is enough', () =>
  assert.strictEqual(reorderSuggestion({ daily: 1, leadDays: 5, stock: 100 }), 0));
test('backtest of a constant series has zero error', () => {
  const b = backtest(Array(60).fill(3), 14);
  assert.ok(b.absErr < 1e-9); // floating-point tolerance
  assert.strictEqual(b.actual, 42);
});
