const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const pool = require('../src/db');
const { ensureSchema } = require('../src/migrate');
const { app } = require('../src/server');

let server;
let baseUrl;
let token;

const created = {
  userIds: [],
  supplierIds: [],
  productIds: [],
  customerIds: [],
  poIds: [],
  grnIds: [],
  batchIds: [],
  saleIds: [],
  campaignIds: [],
  templateIds: [],
};

async function req(path, { method = 'GET', body, auth = true } = {}) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

test('full end-to-end API workflow (auth, suppliers, PO, GRN, quotations, FIFO sales, partial payments, reports)', async (t) => {
  await ensureSchema();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  t.after(async () => {
    try {
      if (created.saleIds.length) {
        const ph = created.saleIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM email_log WHERE sale_id IN (${ph})`, created.saleIds);
        await pool.query(`DELETE FROM payments WHERE sale_id IN (${ph})`, created.saleIds);
        await pool.query(`DELETE FROM sale_items WHERE sale_id IN (${ph})`, created.saleIds);
        await pool.query(`DELETE FROM sales WHERE id IN (${ph})`, created.saleIds);
      }
      if (created.batchIds.length) {
        const ph = created.batchIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM alerts WHERE batch_id IN (${ph})`, created.batchIds);
        await pool.query(`DELETE FROM stock_movements WHERE batch_id IN (${ph})`, created.batchIds);
        await pool.query(`DELETE FROM stock_batches WHERE id IN (${ph})`, created.batchIds);
      }
      if (created.grnIds.length) {
        const ph = created.grnIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM grn WHERE id IN (${ph})`, created.grnIds);
      }
      if (created.poIds.length) {
        const ph = created.poIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM purchase_order_items WHERE purchase_order_id IN (${ph})`, created.poIds);
        await pool.query(`DELETE FROM purchase_orders WHERE id IN (${ph})`, created.poIds);
      }
      if (created.productIds.length) {
        const ph = created.productIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM alerts WHERE product_id IN (${ph})`, created.productIds);
        await pool.query(`DELETE FROM price_history WHERE product_id IN (${ph})`, created.productIds);
        await pool.query(`DELETE FROM stock_movements WHERE product_id IN (${ph})`, created.productIds);
        await pool.query(`DELETE FROM stock_batches WHERE product_id IN (${ph})`, created.productIds);
        await pool.query(`DELETE FROM products WHERE id IN (${ph})`, created.productIds);
      }
      if (created.customerIds.length) {
        const ph = created.customerIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM customers WHERE id IN (${ph})`, created.customerIds);
      }
      if (created.supplierIds.length) {
        const ph = created.supplierIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM suppliers WHERE id IN (${ph})`, created.supplierIds);
      }
      if (created.campaignIds.length) {
        const ph = created.campaignIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM email_log WHERE campaign_id IN (${ph})`, created.campaignIds);
        await pool.query(`DELETE FROM email_campaigns WHERE id IN (${ph})`, created.campaignIds);
      }
      if (created.templateIds.length) {
        const ph = created.templateIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM email_templates WHERE id IN (${ph})`, created.templateIds);
      }
      if (created.userIds.length) {
        const ph = created.userIds.map(() => '?').join(',');
        await pool.query('UPDATE invoice_templates SET updated_by=NULL WHERE updated_by IN (' + ph + ')', created.userIds);
        await pool.query(`DELETE FROM password_resets WHERE user_id IN (${ph})`, created.userIds);
        await pool.query(`DELETE FROM users WHERE id IN (${ph})`, created.userIds);
      }
      await pool.query('DELETE FROM invoice_templates WHERE id=1');
    } finally {
      server.close();
      await pool.end();
    }
  });

  // 1. Health & Login
  const health = await req('/health', { auth: false });
  assert.strictEqual(health.status, 200);
  assert.strictEqual(health.data.database, 'connected');

  const login = await req('/auth/login', {
    method: 'POST',
    auth: false,
    body: { email: 'admin@demo.com', password: 'Admin@1234' },
  });
  assert.strictEqual(login.status, 200);
  token = login.data.token;
  const adminToken = token;

  const me = await req('/auth/me');
  assert.strictEqual(me.status, 200);
  assert.strictEqual(me.data.user.role, 'admin');

  const usersRes = await req('/users');
  assert.strictEqual(usersRes.status, 200);
  assert.ok(Array.isArray(usersRes.data) && usersRes.data.length >= 1);

  // 1b. Forgot-password & reset-password flow on a temporary user
  const tempEmail = `reset-test-${Date.now()}@example.com`;
  const reg = await req('/auth/register', {
    method: 'POST',
    body: { name: 'Reset Test User', email: tempEmail, password: 'OldPassword123', role: 'cashier' },
  });
  assert.strictEqual(reg.status, 201);
  created.userIds.push(reg.data.id);

  const purchasingEmail = `purchasing-${Date.now()}@example.com`;
  const purchasingUser = await req('/auth/register', {
    method: 'POST',
    body: { name: 'Purchasing Test User', email: purchasingEmail, password: 'Purchasing123', role: 'purchasing' },
  });
  assert.strictEqual(purchasingUser.status, 201);
  created.userIds.push(purchasingUser.data.id);

  const financeEmail = `finance-${Date.now()}@example.com`;
  const financeUser = await req('/auth/register', {
    method: 'POST',
    body: { name: 'Finance Test User', email: financeEmail, password: 'FinanceUser123', role: 'finance' },
  });
  assert.strictEqual(financeUser.status, 201);
  created.userIds.push(financeUser.data.id);
  const financeLogin = await req('/auth/login', {
    method: 'POST',
    auth: false,
    body: { email: financeEmail, password: 'FinanceUser123' },
  });
  assert.strictEqual(financeLogin.status, 200);
  token = financeLogin.data.token;
  const templateResponse = await req('/invoice-template');
  assert.strictEqual(templateResponse.status, 200);
  assert.ok(templateResponse.data.template.length > 10);
  const changedTemplate = templateResponse.data.template.map((field) =>
    field.id === 'footer' ? { ...field, text: 'Finance-approved invoice footer' } : field
  );
  const templateSave = await req('/invoice-template', { method: 'PUT', body: { template: changedTemplate } });
  assert.strictEqual(templateSave.status, 200);
  assert.strictEqual(templateSave.data.template.find((field) => field.id === 'footer').text, 'Finance-approved invoice footer');
  const invalidTemplate = await req('/invoice-template', { method: 'PUT', body: { template: [] } });
  assert.strictEqual(invalidTemplate.status, 400);
  const financePoAccess = await req('/purchase-orders');
  assert.strictEqual(financePoAccess.status, 403);
  token = adminToken;

  const forgot = await req('/auth/forgot-password', {
    method: 'POST',
    auth: false,
    body: { email: tempEmail },
  });
  assert.strictEqual(forgot.status, 200);
  assert.match(forgot.data.dev_code, /^\d{6}$/);

  const reset = await req('/auth/reset-password', {
    method: 'POST',
    auth: false,
    body: { email: tempEmail, code: forgot.data.dev_code, new_password: 'NewPassword123' },
  });
  assert.strictEqual(reset.status, 200);

  const loginNew = await req('/auth/login', {
    method: 'POST',
    auth: false,
    body: { email: tempEmail, password: 'NewPassword123' },
  });
  assert.strictEqual(loginNew.status, 200);

  // 2. Supplier + Product + Price history
  const sup = await req('/suppliers', {
    method: 'POST',
    body: { name: 'Integration Test Safety Co', email: 'sup@test.example', lead_time_days: 5 },
  });
  assert.strictEqual(sup.status, 201);
  created.supplierIds.push(sup.data.id);

  const prod = await req('/products', {
    method: 'POST',
    body: {
      name: 'Test Fire Blanket',
      category: 'Fire',
      unit: 'pcs',
      cost_price: 10,
      sell_price: 25,
      reorder_level: 5,
      standard_cert: 'EN 1869',
      tracks_expiry: true,
      supplier_id: sup.data.id,
    },
  });
  assert.strictEqual(prod.status, 201);
  created.productIds.push(prod.data.id);

  const updProd = await req(`/products/${prod.data.id}`, {
    method: 'PUT',
    body: {
      name: 'Test Fire Blanket',
      category: 'Fire',
      cost_price: 12,
      sell_price: 30,
      reorder_level: 5,
      price_reason: 'Supplier increase',
    },
  });
  assert.strictEqual(updProd.status, 200);

  const phRes = await req(`/products/${prod.data.id}/price-history`);
  assert.strictEqual(phRes.status, 200);
  assert.strictEqual(phRes.data.length, 1);

  // 3. Purchase Order -> GRN -> Stock batch
  const po = await req('/purchase-orders', {
    method: 'POST',
    body: {
      supplier_id: sup.data.id,
      status: 'sent',
      items: [{ product_id: prod.data.id, quantity: 10, unit_cost: 12 }],
    },
  });
  assert.strictEqual(po.status, 201);
  created.poIds.push(po.data.id);

  const purchasingLogin = await req('/auth/login', {
    method: 'POST',
    auth: false,
    body: { email: purchasingEmail, password: 'Purchasing123' },
  });
  assert.strictEqual(purchasingLogin.status, 200);
  token = purchasingLogin.data.token;
  const purchasingOrders = await req('/purchase-orders');
  assert.strictEqual(purchasingOrders.status, 200);
  const purchasingPdf = await req(`/purchase-orders/${po.data.id}.pdf`);
  assert.strictEqual(purchasingPdf.status, 200);
  assert.ok(String(purchasingPdf.data).startsWith('%PDF-'));
  const purchasingStatusUpdate = await req(`/purchase-orders/${po.data.id}/status`, {
    method: 'POST',
    body: { status: 'sent' },
  });
  assert.strictEqual(purchasingStatusUpdate.status, 403);
  const purchasingCreate = await req('/purchase-orders', {
    method: 'POST',
    body: {
      supplier_id: sup.data.id,
      status: 'draft',
      items: [{ product_id: prod.data.id, quantity: 1, unit_cost: 12 }],
    },
  });
  assert.strictEqual(purchasingCreate.status, 201);
  created.poIds.push(purchasingCreate.data.id);
  token = adminToken;

  // GRN without expiry or period must be rejected
  const badGrn = await req('/stock/grn', {
    method: 'POST',
    body: {
      items: [{ product_id: prod.data.id, batch_no: 'BAD-B0', quantity: 2 }],
    },
  });
  assert.strictEqual(badGrn.status, 400);

  // GRN using shelf-life time period (12 months)
  const grn = await req('/stock/grn', {
    method: 'POST',
    body: {
      purchase_order_id: po.data.id,
      items: [{ product_id: prod.data.id, batch_no: 'INT-B1', quantity: 10, shelf_life_value: 12, shelf_life_unit: 'months' }],
    },
  });
  assert.strictEqual(grn.status, 201);
  created.grnIds.push(grn.data.grn_id);

  const batches = await req(`/stock/batches?product_id=${prod.data.id}`);
  assert.strictEqual(batches.status, 200);
  assert.strictEqual(batches.data.length, 1);
  assert.ok(batches.data[0].expiry_date);
  created.batchIds.push(batches.data[0].id);

  // 4. Customer with credit limit
  const cust = await req('/customers', {
    method: 'POST',
    body: { company_name: 'Test Credit Corp', email: 'buyer@test.example', credit_limit: 100, credit_days: 15, marketing_consent: false },
  });
  assert.strictEqual(cust.status, 201);
  created.customerIds.push(cust.data.id);

  // 5. Quotation (UNQU_xxxx) -> Convert to Credit Invoice (UISxxxx) -> Partial & Full Payment
  const quo = await req('/sales', {
    method: 'POST',
    body: {
      type: 'quotation',
      customer_id: cust.data.id,
      items: [{ product_id: prod.data.id, quantity: 2 }],
    },
  });
  assert.strictEqual(quo.status, 201);
  assert.strictEqual(quo.data.type, 'quotation');
  assert.match(quo.data.invoice_no, /^UNQU_\d{4,}$/);
  created.saleIds.push(quo.data.sale_id);

  const conv = await req(`/sales/${quo.data.sale_id}/convert`, {
    method: 'POST',
    body: { payment_method: 'credit' },
  });
  assert.strictEqual(conv.status, 200);
  assert.match(conv.data.invoice_no, /^UIS\d{4,}$/);
  assert.strictEqual(conv.data.payment_status, 'unpaid');
  assert.strictEqual(conv.data.total, 60);

  // Credit limit check (limit 100, current 60, new 60 -> 120 > 100 -> rejected)
  const overLimit = await req('/sales', {
    method: 'POST',
    body: {
      customer_id: cust.data.id,
      payment_method: 'credit',
      items: [{ product_id: prod.data.id, quantity: 2 }],
    },
  });
  assert.strictEqual(overLimit.status, 400);
  assert.match(overLimit.data.error, /Credit limit exceeded/);

  // Partial payment (25) then remaining (35)
  const part1 = await req(`/sales/${quo.data.sale_id}/mark-paid`, {
    method: 'POST',
    body: { payment_method: 'cash', amount: 25, payment_date: new Date().toISOString().slice(0, 10) },
  });
  assert.strictEqual(part1.status, 200);
  assert.strictEqual(part1.data.payment_status, 'partial');
  assert.strictEqual(part1.data.remaining_balance, 35);

  const cardPayment = await req(`/sales/${quo.data.sale_id}/mark-paid`, {
    method: 'POST',
    body: { payment_method: 'card', payment_date: new Date().toISOString().slice(0, 10) },
  });
  assert.strictEqual(cardPayment.status, 400);

  const missingPaymentDate = await req(`/sales/${quo.data.sale_id}/mark-paid`, {
    method: 'POST',
    body: { payment_method: 'cash' },
  });
  assert.strictEqual(missingPaymentDate.status, 400);

  const part2 = await req(`/sales/${quo.data.sale_id}/mark-paid`, {
    method: 'POST',
    body: { payment_method: 'cash', payment_date: new Date().toISOString().slice(0, 10) },
  });
  assert.strictEqual(part2.status, 200);
  assert.strictEqual(part2.data.payment_status, 'paid');
  assert.strictEqual(part2.data.remaining_balance, 0);
  const storedPaymentDates = await pool.query(
    'SELECT payment_date FROM payments WHERE sale_id=? ORDER BY id',
    [quo.data.sale_id]
  );
  assert.ok(storedPaymentDates[0].every((payment) => payment.payment_date));

  // 6. PDF Invoice & Write-off & Movements & Reports
  const pdf = await req(`/invoices/${quo.data.sale_id}.pdf`);
  assert.strictEqual(pdf.status, 200);
  assert.ok(String(pdf.data).startsWith('%PDF-'));

  token = financeLogin.data.token;
  const financeInvoices = await req('/sales?type=invoice');
  assert.strictEqual(financeInvoices.status, 200);
  assert.ok(financeInvoices.data.some((invoice) => invoice.id === quo.data.sale_id));
  const financeInvoicePdf = await req(`/invoices/${quo.data.sale_id}.pdf`);
  assert.strictEqual(financeInvoicePdf.status, 200);
  assert.ok(String(financeInvoicePdf.data).startsWith('%PDF-'));
  const financeCannotCreateSale = await req('/sales', { method: 'POST', body: {} });
  assert.strictEqual(financeCannotCreateSale.status, 403);
  token = adminToken;

  const writeOff = await req('/stock/write-off', {
    method: 'POST',
    body: { batch_id: batches.data[0].id, quantity: 1, reason: 'QA sample' },
  });
  assert.strictEqual(writeOff.status, 200);

  const moves = await req(`/stock/movements?product_id=${prod.data.id}`);
  assert.strictEqual(moves.status, 200);
  assert.strictEqual(moves.data.length, 3); // grn, sale, write_off

  const itemLookup = await req(`/stock/item-lookup?q=Test%20Fire%20Blanket&product_id=${prod.data.id}`);
  assert.strictEqual(itemLookup.status, 200);
  assert.ok(itemLookup.data.matches.length >= 1);
  assert.strictEqual(itemLookup.data.selected.movements.length, 3);

  const supPerf = await req('/suppliers/performance');
  assert.strictEqual(supPerf.status, 200);
  assert.ok(supPerf.data.some((s) => s.id === sup.data.id && s.received_pos === 1));

  const supDetail = await req(`/suppliers/${sup.data.id}/performance`);
  assert.strictEqual(supDetail.status, 200);
  assert.strictEqual(supDetail.data.products.length, 1);

  const custPerf = await req('/customers/performance');
  assert.strictEqual(custPerf.status, 200);
  assert.ok(custPerf.data.some((c) => c.id === cust.data.id && c.total_revenue === 60));

  const summary = await req('/reports/summary');
  assert.strictEqual(summary.status, 200);
  assert.ok(summary.data.inventory_value.cost >= 0);

  const invCsv = await req('/reports/inventory.csv');
  assert.strictEqual(invCsv.status, 200);
  assert.ok(String(invCsv.data).includes('sellable_stock'));

  // 7. Promotions manual draft + template + log
  const tpl = await req('/promotions/templates', {
    method: 'POST',
    body: { name: 'Int Test Template', type: 'promotional', subject: 'Hello', body_html: '<p>Offer</p>' },
  });
  assert.strictEqual(tpl.status, 201);
  created.templateIds.push(tpl.data.id);

  const camp = await req('/promotions/campaigns', {
    method: 'POST',
    body: { subject: 'Int Test', body_html: '<p>Hi</p><script>bad()</script>' },
  });
  assert.strictEqual(camp.status, 201);
  created.campaignIds.push(camp.data.campaign_id);
});

