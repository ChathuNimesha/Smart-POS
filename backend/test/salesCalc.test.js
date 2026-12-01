const test = require('node:test');
const assert = require('node:assert');
const {
  mergeSaleItems,
  computeTotals,
  computeDueDate,
  checkCreditLimit,
  formatDocumentNo,
  generateDocumentNo,
  resolveExpiryDate,
} = require('../src/services/salesCalc');
const { sanitizeEmailHtml } = require('../src/utils/http');

test('mergeSaleItems combines duplicate product lines', () => {
  const merged = mergeSaleItems([
    { product_id: 1, quantity: 3 },
    { product_id: 2, quantity: 1 },
    { product_id: 1, quantity: 4 },
  ]);
  assert.deepStrictEqual(merged, [
    { product_id: 1, quantity: 7 },
    { product_id: 2, quantity: 1 },
  ]);
});

test('mergeSaleItems rejects invalid quantity', () => {
  assert.throws(() => mergeSaleItems([{ product_id: 1, quantity: 0 }]));
  assert.throws(() => mergeSaleItems([]));
});

test('computeTotals handles percentage discounts and requires reason', () => {
  const res = computeTotals({ subtotal: 200, discountPct: 15, discountReason: 'Bulk order' });
  assert.strictEqual(res.discount, 30);
  assert.strictEqual(res.total, 170);
  assert.strictEqual(res.discountRatePct, 15);
  assert.throws(() => computeTotals({ subtotal: 100, discount: 10, discountReason: '' }), /discount_reason required/);
  assert.throws(() => computeTotals({ subtotal: 100, discount: 150, discountReason: 'Too much' }), /exceeds subtotal/);
});

test('computeDueDate derives date from credit_days when explicit date omitted', () => {
  const d = computeDueDate(null, 30, new Date('2026-12-01T00:00:00'));
  assert.strictEqual(d, '2026-12-31');
  assert.strictEqual(computeDueDate('2027-01-15', 30), '2027-01-15');
});

test('checkCreditLimit blocks credit sales exceeding customer limit', () => {
  assert.deepStrictEqual(checkCreditLimit({ creditLimit: 0, currentOutstanding: 500, newTotal: 900 }), { allowed: true });
  assert.deepStrictEqual(checkCreditLimit({ creditLimit: 1000, currentOutstanding: 600, newTotal: 400 }), { allowed: true });
  const blocked = checkCreditLimit({ creditLimit: 1000, currentOutstanding: 600, newTotal: 401 });
  assert.strictEqual(blocked.allowed, false);
  assert.strictEqual(blocked.projected, 1001);
});

test('formatDocumentNo produces sequential UNIN_ and UNQU_ codes', () => {
  assert.strictEqual(formatDocumentNo('invoice', 0), 'UNIN_0001');
  assert.strictEqual(formatDocumentNo('invoice', 41), 'UNIN_0042');
  assert.strictEqual(formatDocumentNo('quotation', 0), 'UNQU_0001');
});

test('generateDocumentNo produces unique prefixed IDs', () => {
  const a = generateDocumentNo('UNIN_');
  const b = generateDocumentNo('UNQU_');
  assert.match(a, /^UNIN_[A-F0-9]{6}$/);
  assert.match(b, /^UNQU_[A-F0-9]{6}$/);
  assert.notStrictEqual(a, b);
});

test('resolveExpiryDate handles exact date or shelf-life time period', () => {
  assert.strictEqual(resolveExpiryDate({ expiry_date: '2028-05-10' }), '2028-05-10');
  const base = new Date('2026-12-01T00:00:00');
  assert.strictEqual(resolveExpiryDate({ shelf_life_value: 30, shelf_life_unit: 'days' }, base), '2026-12-31');
  assert.strictEqual(resolveExpiryDate({ shelf_life_value: 6, shelf_life_unit: 'months' }, base), '2027-06-01');
  assert.strictEqual(resolveExpiryDate({ shelf_life_value: 2, shelf_life_unit: 'years' }, base), '2028-12-01');
  assert.strictEqual(resolveExpiryDate({}, base), null);
});

test('sanitizeEmailHtml strips dangerous scripts and event handlers', () => {
  const clean = sanitizeEmailHtml('<p onclick="alert(1)">Hello</p><script>evil()</script><a href="javascript:steal()">Click</a>');
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('onclick'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(clean.includes('<p>Hello</p>'));
});

