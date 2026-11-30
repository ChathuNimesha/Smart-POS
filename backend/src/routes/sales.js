const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { sendEmail } = require('../services/email');
const { allocateFefo } = require('../services/fefo');

router.use(auth);
const DISCOUNT_REVIEW_PCT = 10;

// Body: { customer_id?, payment_method, due_date?, discount?, discount_reason?, items:[{product_id,quantity}] }
router.post('/', role('admin', 'manager', 'cashier'), async (req, res) => {
  const { customer_id, payment_method = 'cash', due_date, items } = req.body;
  const discount = +req.body.discount || 0;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'items required' });
  if (discount > 0 && !req.body.discount_reason) return res.status(400).json({ error: 'discount_reason required' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const lines = []; let subtotal = 0;

    for (const it of items) {
      const [[p]] = await conn.query('SELECT * FROM products WHERE id=? AND active=1', [it.product_id]);
      if (!p || !(it.quantity > 0)) throw new Error('Invalid item');
      const [batches] = await conn.query(
        `SELECT * FROM stock_batches WHERE product_id=? AND quantity_remaining>0
         AND (expiry_date IS NULL OR expiry_date>=CURDATE())
         ORDER BY expiry_date IS NULL, expiry_date, received_at FOR UPDATE`, [p.id]);
      // FEFO allocation (pure function, unit-tested)
      const { allocations, shortfall } = allocateFefo(batches, it.quantity);
      if (shortfall > 0) throw new Error(`Insufficient stock for ${p.name}`);
      allocations.forEach((a) => lines.push({ product_id: p.id, batch_id: a.batch_id, quantity: a.quantity, unit_price: p.sell_price }));
      subtotal += it.quantity * Number(p.sell_price);
    }
    if (discount > subtotal) throw new Error('Discount exceeds subtotal');
    const total = subtotal - discount;
    const invoiceNo = `INV-${Date.now()}`;
    const status = payment_method === 'credit' ? 'unpaid' : 'paid';

    const [s] = await conn.query(
      `INSERT INTO sales (invoice_no,customer_id,payment_method,payment_status,subtotal,discount,discount_reason,total,due_date,created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [invoiceNo, customer_id || null, payment_method, status, subtotal, discount, req.body.discount_reason || null, total, due_date || null, req.user.id]);

    for (const l of lines) {
      await conn.query('INSERT INTO sale_items (sale_id,product_id,batch_id,quantity,unit_price) VALUES (?,?,?,?,?)',
        [s.insertId, l.product_id, l.batch_id, l.quantity, l.unit_price]);
      await conn.query('UPDATE stock_batches SET quantity_remaining=quantity_remaining-? WHERE id=?', [l.quantity, l.batch_id]);
      await conn.query(`INSERT INTO stock_movements (product_id,batch_id,type,quantity,reason,user_id) VALUES (?,?,'sale',?,?,?)`,
        [l.product_id, l.batch_id, -l.quantity, invoiceNo, req.user.id]);
    }
    if (subtotal > 0 && (discount / subtotal) * 100 > DISCOUNT_REVIEW_PCT)
      await conn.query(`INSERT INTO alerts (type,message) VALUES ('review',?)`,
        [`Large discount (${discount}) on ${invoiceNo}: ${req.body.discount_reason}`]);

    await conn.commit();
    res.status(201).json({ sale_id: s.insertId, invoice_no: invoiceNo, total, allocations: lines });

    // Transactional email after commit; failure never undoes the sale
    if (customer_id) {
      sendEmail({ customerId: customer_id, type: 'transactional', saleId: s.insertId,
        subject: `Invoice ${invoiceNo}`,
        html: `<p>Thank you for your purchase.</p><p>Invoice <b>${invoiceNo}</b> — total <b>${total.toFixed(2)}</b>.</p>` })
        .catch(() => {});
    }
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally { conn.release(); }
});

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT s.*, c.company_name FROM sales s LEFT JOIN customers c ON c.id=s.customer_id ORDER BY s.created_at DESC LIMIT 100`);
  res.json(rows);
});

router.post('/:id/mark-paid', role('admin', 'manager', 'cashier'), async (req, res) => {
  const saleId = Number(req.params.id);
  const { payment_method: paymentMethod } = req.body;
  if (!Number.isInteger(saleId) || saleId < 1)
    return res.status(400).json({ error: 'Invalid invoice id' });
  if (!['cash', 'card'].includes(paymentMethod))
    return res.status(400).json({ error: 'Choose cash or card as the payment method' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[sale]] = await conn.query('SELECT id,type,payment_status FROM sales WHERE id=? FOR UPDATE', [saleId]);
    if (!sale) {
      await conn.rollback();
      return res.status(404).json({ error: 'Invoice not found' });
    }
    if (sale.type !== 'invoice') {
      await conn.rollback();
      return res.status(400).json({ error: 'Only invoices can be marked as paid' });
    }
    if (sale.payment_status === 'paid') {
      await conn.rollback();
      return res.status(409).json({ error: 'Invoice is already paid' });
    }
    await conn.query("UPDATE sales SET payment_status='paid', payment_method=? WHERE id=?", [paymentMethod, saleId]);
    await conn.commit();
    res.json({ ok: true, payment_status: 'paid', payment_method: paymentMethod });
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ error: 'Could not mark invoice as paid' });
  } finally { conn.release(); }
});

module.exports = router;
