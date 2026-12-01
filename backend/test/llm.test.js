const test = require('node:test');
const assert = require('node:assert');
const { detectProvider } = require('../src/services/llm');
const { answerLocally, draftCampaignLocally } = require('../src/services/localAi');

test('detectProvider infers free and commercial providers from key prefix', () => {
  assert.strictEqual(detectProvider('AIzaSyTestKey', ''), 'gemini');
  assert.strictEqual(detectProvider('gsk_test123', ''), 'groq');
  assert.strictEqual(detectProvider('sk-or-v1-abc', ''), 'openrouter');
  assert.strictEqual(detectProvider('sk-ant-api03-abc', ''), 'anthropic');
  assert.strictEqual(detectProvider('sk-proj-abc', ''), 'openai');
  assert.strictEqual(detectProvider('', 'local'), 'local');
  assert.strictEqual(detectProvider('', 'ollama'), 'ollama');
  assert.strictEqual(detectProvider('', ''), null);
});

test('answerLocally grounds answers in verified snapshot sections', () => {
  const snapshot = {
    sales_totals: { today: 120, last_7_days: 800, last_30_days: 3400, invoices_30_days: 15 },
    suggested_reorders: [{ name: 'Safety Helmet', stock: 5, avg_daily: 2, lead_days: 7, suggested_reorder: 15 }],
    unpaid_invoices: [{ invoice_no: 'INV-1', company_name: 'BuildRight', total: 500, balance_due: 200, payment_status: 'partial', due_date: '2026-12-20' }],
    batches_expiring_90_days: [{ name: 'Eyewash 500ml', batch_no: 'B-1', expiry_date: '2026-12-15', quantity_remaining: 8 }],
    slow_moving_no_sales_90_days: [],
    low_stock: [],
    top_customers_90_days: [],
    top_products_30_days: [],
  };

  const reorderAns = answerLocally('What should I reorder first?', snapshot);
  assert.ok(reorderAns.includes('Safety Helmet'));
  assert.ok(reorderAns.includes('suggested_reorders'));

  const unpaidAns = answerLocally('Which invoices are unpaid?', snapshot);
  assert.ok(unpaidAns.includes('INV-1'));
  assert.ok(unpaidAns.includes('200.00'));
});

test('draftCampaignLocally builds sanitized HTML from snapshot items', () => {
  const draft = draftCampaignLocally('Clearance', {
    batches_expiring_90_days: [{ name: 'Gloves <X>', batch_no: 'B1', expiry_date: '2026-12-30', quantity_remaining: 10 }],
    slow_moving_no_sales_90_days: [{ name: 'Hi-Vis Jacket', stock: 40 }],
  });
  assert.ok(draft.subject.includes('Clearance'));
  assert.ok(draft.html.includes('Gloves &lt;X&gt;'));
  assert.ok(draft.html.includes('Hi-Vis Jacket'));
});

