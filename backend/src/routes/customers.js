const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

router.use(auth);

function validateCustomer(c) {
  if (!c.company_name || !String(c.company_name).trim()) return 'company_name required';
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.email).trim())) return 'Invalid email address';
  const limit = Number(c.credit_limit || 0);
  const days = Number(c.credit_days || 0);
  if (!Number.isFinite(limit) || limit < 0) return 'credit_limit must be 0 or greater';
  if (!Number.isInteger(days) || days < 0) return 'credit_days must be a whole number 0 or greater';
  return null;
}

router.get('/', asyncHandler(async (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const [rows] = await pool.query(
    `SELECT c.*,
            COALESCE((
              SELECT SUM(GREATEST(s.total - s.paid_amount, 0))
              FROM sales s
              WHERE s.customer_id = c.id AND s.type = 'invoice' AND s.payment_status <> 'paid'
            ), 0) AS unpaid_balance
     FROM customers c
     WHERE c.company_name LIKE ? OR COALESCE(c.contact_person,'') LIKE ? OR COALESCE(c.email,'') LIKE ? OR COALESCE(c.phone,'') LIKE ?
     ORDER BY c.company_name LIMIT 200`,
    [q, q, q, q]
  );
  res.json(rows);
}));

// Customer-wise performance & payment health summary
router.get('/performance', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT c.id, c.company_name, c.contact_person, c.email, c.credit_limit, c.credit_days,
            c.marketing_consent, c.unsubscribed_at,
            COUNT(CASE WHEN s.type='invoice' THEN 1 END) AS invoice_count,
            COUNT(CASE WHEN s.type='quotation' THEN 1 END) AS quotation_count,
            COALESCE(SUM(CASE WHEN s.type='invoice' THEN s.total ELSE 0 END), 0) AS total_revenue,
            COALESCE(SUM(CASE WHEN s.type='invoice' AND s.created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY) THEN s.total ELSE 0 END), 0) AS revenue_90_days,
            COALESCE(AVG(CASE WHEN s.type='invoice' THEN s.total END), 0) AS avg_order_value,
            COALESCE(SUM(CASE WHEN s.type='invoice' AND s.payment_status<>'paid' THEN GREATEST(s.total - s.paid_amount, 0) ELSE 0 END), 0) AS unpaid_balance,
            COUNT(CASE WHEN s.type='invoice' AND s.payment_status<>'paid' AND s.due_date IS NOT NULL AND s.due_date < CURDATE() THEN 1 END) AS overdue_count,
            MAX(CASE WHEN s.type='invoice' THEN s.created_at END) AS last_order_at
     FROM customers c
     LEFT JOIN sales s ON s.customer_id = c.id
     GROUP BY c.id
     ORDER BY total_revenue DESC, c.company_name`
  );

  res.json(
    rows.map((r) => {
      const limit = Number(r.credit_limit || 0);
      const balance = Number(r.unpaid_balance || 0);
      const utilPct = limit > 0 ? +((balance / limit) * 100).toFixed(1) : null;
      const health = Number(r.overdue_count) > 0 ? 'Overdue' : balance > 0 ? 'Balance Due' : 'Good';
      return {
        ...r,
        invoice_count: Number(r.invoice_count),
        quotation_count: Number(r.quotation_count),
        total_revenue: +Number(r.total_revenue).toFixed(2),
        revenue_90_days: +Number(r.revenue_90_days).toFixed(2),
        avg_order_value: +Number(r.avg_order_value).toFixed(2),
        unpaid_balance: +balance.toFixed(2),
        overdue_count: Number(r.overdue_count),
        credit_utilization_pct: utilPct,
        payment_health: health,
      };
    })
  );
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'customer id');
  const [[c]] = await pool.query(
    `SELECT c.*,
            COALESCE((
              SELECT SUM(GREATEST(s.total - s.paid_amount, 0))
              FROM sales s
              WHERE s.customer_id = c.id AND s.type = 'invoice' AND s.payment_status <> 'paid'
            ), 0) AS unpaid_balance,
            COALESCE((
              SELECT SUM(s.total) FROM sales s WHERE s.customer_id = c.id AND s.type = 'invoice'
            ), 0) AS total_revenue,
            (SELECT COUNT(*) FROM sales s WHERE s.customer_id = c.id AND s.type = 'invoice') AS invoice_count,
            (SELECT COUNT(*) FROM sales s WHERE s.customer_id = c.id AND s.type = 'invoice' AND s.payment_status<>'paid' AND s.due_date IS NOT NULL AND s.due_date < CURDATE()) AS overdue_count
     FROM customers c WHERE c.id=?`,
    [id]
  );
  if (!c) return res.status(404).json({ error: 'Customer not found' });
  const [recentSales] = await pool.query(
    `SELECT id, invoice_no, type, payment_method, payment_status, total, paid_amount, due_date, created_at
     FROM sales WHERE customer_id=? ORDER BY created_at DESC LIMIT 20`,
    [id]
  );
  const [topProducts] = await pool.query(
    `SELECT p.sku, p.name, SUM(si.quantity) AS qty, SUM(si.quantity * si.unit_price) AS revenue
     FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
     WHERE s.customer_id=? AND s.type='invoice'
     GROUP BY p.id ORDER BY revenue DESC LIMIT 5`,
    [id]
  );
  res.json({ ...c, recent_sales: recentSales, top_products: topProducts });
}));

router.post('/', role('admin', 'manager', 'cashier'), asyncHandler(async (req, res) => {
  const c = req.body;
  const err = validateCustomer(c);
  if (err) return res.status(400).json({ error: err });
  const consent = c.marketing_consent ? 1 : 0;
  const [r] = await pool.query(
    `INSERT INTO customers (company_name,contact_person,email,phone,address,credit_limit,credit_days,marketing_consent,consent_date)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [
      String(c.company_name).trim(),
      c.contact_person || null,
      c.email ? String(c.email).trim() : null,
      c.phone || null,
      c.address || null,
      Number(c.credit_limit || 0),
      Number(c.credit_days || 0),
      consent,
      consent ? new Date() : null,
    ]
  );
  res.status(201).json({ id: r.insertId });
}));

router.put('/:id', role('admin', 'manager', 'cashier'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'customer id');
  const c = req.body;
  const err = validateCustomer(c);
  if (err) return res.status(400).json({ error: err });
  const [r] = await pool.query(
    `UPDATE customers SET company_name=?,contact_person=?,email=?,phone=?,address=?,credit_limit=?,credit_days=? WHERE id=?`,
    [
      String(c.company_name).trim(),
      c.contact_person || null,
      c.email ? String(c.email).trim() : null,
      c.phone || null,
      c.address || null,
      Number(c.credit_limit || 0),
      Number(c.credit_days || 0),
      id,
    ]
  );
  if (!r.affectedRows) return res.status(404).json({ error: 'Customer not found' });
  res.json({ ok: true });
}));

// Record consent change (kept explicit so it can be audited)
router.post('/:id/consent', role('admin', 'manager', 'cashier'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'customer id');
  const give = !!req.body.consent;
  const [r] = await pool.query(
    'UPDATE customers SET marketing_consent=?, consent_date=?, unsubscribed_at=? WHERE id=?',
    [give ? 1 : 0, give ? new Date() : null, give ? null : new Date(), id]
  );
  if (!r.affectedRows) return res.status(404).json({ error: 'Customer not found' });
  res.json({ ok: true });
}));

module.exports = router;
