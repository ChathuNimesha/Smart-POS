const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { sendEmail } = require('../services/email');
const { allocateFefo } = require('../services/fefo');
const {
  mergeSaleItems,
  computeTotals,
  computeDueDate,
  checkCreditLimit,
  generateDocumentNo,
} = require('../services/salesCalc');
const { asyncHandler, parseId } = require('../utils/http');

router.use(auth);
const DISCOUNT_REVIEW_PCT = 10;

async function allocateStockForSale(conn, mergedItems) {
  const lines = [];
  let subtotal = 0;

  for (const it of mergedItems) {
    const [[p]] = await conn.query('SELECT * FROM products WHERE id=? AND active=1', [it.product_id]);
    if (!p) throw new Error(`Product ${it.product_id} not found or inactive`);

    const [batches] = await conn.query(
      `SELECT * FROM stock_batches WHERE product_id=? AND quantity_remaining>0
       AND (expiry_date IS NULL OR expiry_date>=CURDATE())
       ORDER BY expiry_date IS NULL, expiry_date, received_at FOR UPDATE`,
      [p.id]
    );
    const { allocations, shortfall } = allocateFefo(batches, it.quantity);
    if (shortfall > 0) throw new Error(`Insufficient non-expired stock for ${p.name}`);
    allocations.forEach((a) =>
      lines.push({ product_id: p.id, batch_id: a.batch_id, quantity: a.quantity, unit_price: p.sell_price })
    );
    subtotal += it.quantity * Number(p.sell_price);
  }
  return { lines, subtotal: +subtotal.toFixed(2) };
}

async function validateCustomerForCredit(conn, customerId, paymentMethod, explicitDueDate, newTotal) {
  if (!customerId) {
    if (paymentMethod === 'credit') throw new Error('Customer is required for credit sales');
    return { dueDate: explicitDueDate || null };
  }
  const [[cust]] = await conn.query('SELECT * FROM customers WHERE id=?', [customerId]);
  if (!cust) throw new Error('Customer not found');
  if (paymentMethod !== 'credit') return { dueDate: explicitDueDate || null, customer: cust };

  const [[bal]] = await conn.query(
    `SELECT COALESCE(SUM(GREATEST(total - paid_amount, 0)), 0) AS outstanding
     FROM sales WHERE customer_id=? AND type='invoice' AND payment_status<>'paid'`,
    [customerId]
  );
  const check = checkCreditLimit({
    creditLimit: cust.credit_limit,
    currentOutstanding: bal.outstanding,
    newTotal,
  });
  if (!check.allowed) {
    throw new Error(
      `Credit limit exceeded for ${cust.company_name}: projected ${check.projected.toFixed(2)} exceeds limit ${check.limit.toFixed(2)}`
    );
  }
  return {
    dueDate: computeDueDate(explicitDueDate, cust.credit_days),
    customer: cust,
  };
}

// Create invoice or quotation
// Body: { customer_id?, type? ('invoice'|'quotation'), payment_method, due_date?, discount?, discount_pct?, discount_reason?, notes?, items:[{product_id,quantity}] }
router.post('/', role('admin', 'manager', 'cashier'), asyncHandler(async (req, res) => {
  const {
    customer_id,
    type = 'invoice',
    payment_method = 'cash',
    due_date,
    notes = null,
    items,
  } = req.body;

  if (!['invoice', 'quotation'].includes(type)) return res.status(400).json({ error: 'Invalid sale type' });
  if (!['cash', 'card', 'credit'].includes(payment_method)) return res.status(400).json({ error: 'Invalid payment method' });

  let mergedItems;
  try { mergedItems = mergeSaleItems(items); }
  catch (e) { return res.status(400).json({ error: e.message }); }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    let lines = [];
    let subtotal = 0;

    if (type === 'invoice') {
      ({ lines, subtotal } = await allocateStockForSale(conn, mergedItems));
    } else {
      for (const it of mergedItems) {
        const [[p]] = await conn.query('SELECT * FROM products WHERE id=? AND active=1', [it.product_id]);
        if (!p) throw new Error(`Product ${it.product_id} not found or inactive`);
        lines.push({ product_id: p.id, batch_id: null, quantity: it.quantity, unit_price: p.sell_price });
        subtotal += it.quantity * Number(p.sell_price);
      }
      subtotal = +subtotal.toFixed(2);
    }

    const { discount, total, discountRatePct } = computeTotals({
      subtotal,
      discount: req.body.discount,
      discountPct: req.body.discount_pct,
      discountReason: req.body.discount_reason,
    });

    const custId = customer_id ? parseId(customer_id, 'customer') : null;
    const { dueDate } = type === 'invoice'
      ? await validateCustomerForCredit(conn, custId, payment_method, due_date, total)
      : { dueDate: due_date || null };

    const docNo = generateDocumentNo(type === 'quotation' ? 'QUO' : 'INV');
    const status = type === 'quotation' ? 'unpaid' : (payment_method === 'credit' ? 'unpaid' : 'paid');
    const paidAmount = type === 'invoice' && payment_method !== 'credit' ? total : 0;

    const [s] = await conn.query(
      `INSERT INTO sales (invoice_no,customer_id,type,payment_method,payment_status,subtotal,discount,discount_reason,notes,total,paid_amount,due_date,created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        docNo,
        custId,
        type,
        payment_method,
        status,
        subtotal,
        discount,
        req.body.discount_reason || null,
        notes ? String(notes).slice(0, 255) : null,
        total,
        paidAmount,
        dueDate,
        req.user.id,
      ]
    );

    for (const l of lines) {
      await conn.query(
        'INSERT INTO sale_items (sale_id,product_id,batch_id,quantity,unit_price) VALUES (?,?,?,?,?)',
        [s.insertId, l.product_id, l.batch_id, l.quantity, l.unit_price]
      );
      if (type === 'invoice') {
        await conn.query('UPDATE stock_batches SET quantity_remaining=quantity_remaining-? WHERE id=?', [l.quantity, l.batch_id]);
        await conn.query(
          `INSERT INTO stock_movements (product_id,batch_id,type,quantity,reason,user_id) VALUES (?,?,'sale',?,?,?)`,
          [l.product_id, l.batch_id, -l.quantity, docNo, req.user.id]
        );
      }
    }

    if (type === 'invoice' && paidAmount > 0) {
      await conn.query(
        'INSERT INTO payments (sale_id, amount, method, received_by) VALUES (?,?,?,?)',
        [s.insertId, paidAmount, payment_method, req.user.id]
      );
    }

    if (type === 'invoice' && discountRatePct > DISCOUNT_REVIEW_PCT) {
      await conn.query(
        `INSERT INTO alerts (type,message) VALUES ('review',?)`,
        [`Large discount (${discount.toFixed(2)}, ${discountRatePct.toFixed(1)}%) on ${docNo}: ${req.body.discount_reason}`]
      );
    }

    await conn.commit();
    res.status(201).json({ sale_id: s.insertId, invoice_no: docNo, type, total, allocations: lines });

    // Transactional email after commit; failure never undoes the sale
    if (custId) {
      const label = type === 'quotation' ? 'Quotation' : 'Invoice';
      sendEmail({
        customerId: custId,
        type: 'transactional',
        saleId: s.insertId,
        subject: `${label} ${docNo}`,
        html: `<p>Thank you for your business.</p><p>${label} <b>${docNo}</b> — total <b>${total.toFixed(2)}</b>.</p>`,
      }).catch(() => {});
    }
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally {
    conn.release();
  }
}));

router.get('/', asyncHandler(async (req, res) => {
  const filters = [];
  const params = [];
  if (req.query.type && ['invoice', 'quotation'].includes(req.query.type)) {
    filters.push('s.type = ?');
    params.push(req.query.type);
  }
  if (req.query.payment_status && ['unpaid', 'partial', 'paid'].includes(req.query.payment_status)) {
    filters.push('s.payment_status = ?');
    params.push(req.query.payment_status);
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const [rows] = await pool.query(
    `SELECT s.*, GREATEST(s.total - s.paid_amount, 0) AS remaining_balance,
            c.company_name, c.email AS customer_email, u.name AS created_by_name
     FROM sales s
     LEFT JOIN customers c ON c.id = s.customer_id
     LEFT JOIN users u ON u.id = s.created_by
     ${where}
     ORDER BY s.created_at DESC, s.id DESC LIMIT 150`,
    params
  );
  res.json(rows);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'sale id');
  const [[sale]] = await pool.query(
    `SELECT s.*, GREATEST(s.total - s.paid_amount, 0) AS remaining_balance,
            c.company_name, c.email AS customer_email, c.phone AS customer_phone
     FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id=?`,
    [id]
  );
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  const [items] = await pool.query(
    `SELECT si.*, p.sku, p.name AS product_name, b.batch_no
     FROM sale_items si
     JOIN products p ON p.id = si.product_id
     LEFT JOIN stock_batches b ON b.id = si.batch_id
     WHERE si.sale_id=?`,
    [id]
  );
  const [payments] = await pool.query(
    `SELECT pay.*, u.name AS received_by_name
     FROM payments pay LEFT JOIN users u ON u.id = pay.received_by
     WHERE pay.sale_id=? ORDER BY pay.paid_at DESC`,
    [id]
  );
  res.json({ ...sale, items, payments });
}));

// Convert a quotation into a live invoice (allocating FEFO stock atomically)
router.post('/:id/convert', role('admin', 'manager', 'cashier'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'quotation id');
  const paymentMethod = req.body.payment_method || 'cash';
  if (!['cash', 'card', 'credit'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'Invalid payment method' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[quote]] = await conn.query('SELECT * FROM sales WHERE id=? FOR UPDATE', [id]);
    if (!quote) { await conn.rollback(); return res.status(404).json({ error: 'Quotation not found' }); }
    if (quote.type !== 'quotation') { await conn.rollback(); return res.status(409).json({ error: 'Document is already an invoice' }); }

    const [quoteItems] = await conn.query('SELECT product_id, quantity FROM sale_items WHERE sale_id=?', [id]);
    const mergedItems = mergeSaleItems(quoteItems);
    const { lines, subtotal } = await allocateStockForSale(conn, mergedItems);

    const { discount, total, discountRatePct } = computeTotals({
      subtotal,
      discount: req.body.discount !== undefined ? req.body.discount : quote.discount,
      discountReason: req.body.discount_reason !== undefined ? req.body.discount_reason : quote.discount_reason,
    });

    const { dueDate } = await validateCustomerForCredit(
      conn,
      quote.customer_id,
      paymentMethod,
      req.body.due_date || quote.due_date,
      total
    );

    const invoiceNo = generateDocumentNo('INV');
    const paymentStatus = paymentMethod === 'credit' ? 'unpaid' : 'paid';
    const paidAmount = paymentMethod === 'credit' ? 0 : total;

    await conn.query(
      `UPDATE sales SET invoice_no=?, type='invoice', payment_method=?, payment_status=?, subtotal=?, discount=?, total=?, paid_amount=?, due_date=? WHERE id=?`,
      [invoiceNo, paymentMethod, paymentStatus, subtotal, discount, total, paidAmount, dueDate, id]
    );
    await conn.query('DELETE FROM sale_items WHERE sale_id=?', [id]);

    for (const l of lines) {
      await conn.query(
        'INSERT INTO sale_items (sale_id,product_id,batch_id,quantity,unit_price) VALUES (?,?,?,?,?)',
        [id, l.product_id, l.batch_id, l.quantity, l.unit_price]
      );
      await conn.query('UPDATE stock_batches SET quantity_remaining=quantity_remaining-? WHERE id=?', [l.quantity, l.batch_id]);
      await conn.query(
        `INSERT INTO stock_movements (product_id,batch_id,type,quantity,reason,user_id) VALUES (?,?,'sale',?,?,?)`,
        [l.product_id, l.batch_id, -l.quantity, invoiceNo, req.user.id]
      );
    }

    if (paidAmount > 0) {
      await conn.query(
        'INSERT INTO payments (sale_id, amount, method, received_by) VALUES (?,?,?,?)',
        [id, paidAmount, paymentMethod, req.user.id]
      );
    }
    if (discountRatePct > DISCOUNT_REVIEW_PCT) {
      await conn.query(
        `INSERT INTO alerts (type,message) VALUES ('review',?)`,
        [`Large discount (${discount.toFixed(2)}) on converted ${invoiceNo}: ${quote.discount_reason || req.body.discount_reason}`]
      );
    }

    await conn.commit();
    res.json({ sale_id: id, invoice_no: invoiceNo, total, payment_status: paymentStatus });

    if (quote.customer_id) {
      sendEmail({
        customerId: quote.customer_id,
        type: 'transactional',
        saleId: id,
        subject: `Invoice ${invoiceNo}`,
        html: `<p>Your quotation has been converted to Invoice <b>${invoiceNo}</b> — total <b>${total.toFixed(2)}</b>.</p>`,
      }).catch(() => {});
    }
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally {
    conn.release();
  }
}));

// Record full or partial payment against an invoice
router.post('/:id/mark-paid', role('admin', 'manager', 'cashier'), asyncHandler(async (req, res) => {
  const saleId = parseId(req.params.id, 'invoice id');
  const { payment_method: paymentMethod, amount: rawAmount, reference = null } = req.body;
  if (!['cash', 'card', 'bank_transfer'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'Choose cash, card, or bank_transfer as the payment method' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[sale]] = await conn.query(
      'SELECT id, type, total, paid_amount, payment_status FROM sales WHERE id=? FOR UPDATE',
      [saleId]
    );
    if (!sale) { await conn.rollback(); return res.status(404).json({ error: 'Invoice not found' }); }
    if (sale.type !== 'invoice') { await conn.rollback(); return res.status(400).json({ error: 'Only invoices can be marked as paid' }); }
    if (sale.payment_status === 'paid') { await conn.rollback(); return res.status(409).json({ error: 'Invoice is already paid' }); }

    const remaining = +(Number(sale.total) - Number(sale.paid_amount)).toFixed(2);
    const payAmount = rawAmount === undefined || rawAmount === null || rawAmount === '' ? remaining : Number(rawAmount);
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      await conn.rollback();
      return res.status(400).json({ error: 'Payment amount must be greater than 0' });
    }
    if (payAmount > remaining + 0.005) {
      await conn.rollback();
      return res.status(400).json({ error: `Payment exceeds remaining balance (${remaining.toFixed(2)})` });
    }

    const nextPaid = +Math.min(Number(sale.total), Number(sale.paid_amount) + payAmount).toFixed(2);
    const nextStatus = nextPaid >= Number(sale.total) - 0.005 ? 'paid' : 'partial';

    await conn.query(
      'INSERT INTO payments (sale_id, amount, method, reference, received_by) VALUES (?,?,?,?,?)',
      [saleId, +payAmount.toFixed(2), paymentMethod, reference ? String(reference).slice(0, 100) : null, req.user.id]
    );
    await conn.query(
      'UPDATE sales SET paid_amount=?, payment_status=?, payment_method=? WHERE id=?',
      [nextPaid, nextStatus, paymentMethod === 'bank_transfer' ? 'card' : paymentMethod, saleId]
    );

    await conn.commit();
    res.json({
      ok: true,
      payment_status: nextStatus,
      payment_method: paymentMethod,
      paid_amount: nextPaid,
      remaining_balance: +(Number(sale.total) - nextPaid).toFixed(2),
    });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

// Process customer return back to batch stock
router.post('/:id/return', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const saleId = parseId(req.params.id, 'sale id');
  const { items, reason } = req.body;
  if (!Array.isArray(items) || !items.length || !String(reason || '').trim()) {
    return res.status(400).json({ error: 'Return items and reason are required' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[sale]] = await conn.query('SELECT * FROM sales WHERE id=? FOR UPDATE', [saleId]);
    if (!sale || sale.type !== 'invoice') throw new Error('Invoice not found');

    for (const rItem of items) {
      const siId = parseId(rItem.sale_item_id, 'sale item id');
      const qty = Number(rItem.quantity);
      if (!Number.isInteger(qty) || qty < 1) throw new Error('Return quantity must be a positive integer');
      const [[si]] = await conn.query('SELECT * FROM sale_items WHERE id=? AND sale_id=?', [siId, saleId]);
      if (!si || qty > si.quantity) throw new Error('Invalid return quantity for line item');

      if (si.batch_id) {
        await conn.query('UPDATE stock_batches SET quantity_remaining = quantity_remaining + ? WHERE id=?', [qty, si.batch_id]);
      }
      await conn.query(
        `INSERT INTO stock_movements (product_id, batch_id, type, quantity, reason, user_id) VALUES (?,?,'return',?,?,?)`,
        [si.product_id, si.batch_id, qty, `Return ${sale.invoice_no}: ${String(reason).trim()}`, req.user.id]
      );
    }

    await conn.query(
      `INSERT INTO alerts (type, message) VALUES ('review', ?)`,
      [`Customer return processed on ${sale.invoice_no}: ${String(reason).trim()}`]
    );
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally {
    conn.release();
  }
}));

// Send invoice, quotation, or payment reminder email manually (FR13)
router.post('/:id/send-email', role('admin', 'manager', 'cashier'), asyncHandler(async (req, res) => {
  const saleId = parseId(req.params.id, 'sale id');
  const kind = req.body.kind || 'document';
  const [[sale]] = await pool.query(
    `SELECT s.*, c.company_name FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.id=?`,
    [saleId]
  );
  if (!sale) return res.status(404).json({ error: 'Document not found' });
  if (!sale.customer_id) return res.status(400).json({ error: 'Walk-in sales have no customer email' });

  const balance = Math.max(0, Number(sale.total) - Number(sale.paid_amount || 0));
  const docLabel = sale.type === 'quotation' ? 'Quotation' : 'Invoice';
  let subject = `${docLabel} ${sale.invoice_no}`;
  let html = `<p>Dear ${sale.company_name || 'Customer'},</p><p>Please find your ${docLabel.toLowerCase()} <b>${sale.invoice_no}</b> for <b>${Number(sale.total).toFixed(2)}</b>.</p>`;

  if (kind === 'reminder') {
    if (sale.type !== 'invoice' || sale.payment_status === 'paid') {
      return res.status(400).json({ error: 'Payment reminders apply only to unpaid or partial invoices' });
    }
    subject = `Payment reminder: Invoice ${sale.invoice_no}`;
    html = `<p>Dear ${sale.company_name || 'Customer'},</p><p>This is a friendly reminder regarding Invoice <b>${sale.invoice_no}</b>.</p><p>Outstanding balance: <b>${balance.toFixed(2)}</b>${sale.due_date ? ` (due ${String(sale.due_date).slice(0, 10)})` : ''}.</p>`;
  }

  const result = await sendEmail({
    customerId: sale.customer_id,
    type: 'transactional',
    saleId: sale.id,
    subject,
    html,
  });
  if (result.skipped) return res.status(400).json({ error: `Email skipped: ${result.skipped}` });
  if (result.error) return res.status(502).json({ error: result.error });
  res.json({ ok: true });
}));

module.exports = router;
