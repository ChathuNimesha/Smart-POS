const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');

router.use(auth, role('admin', 'manager'));
const D = (n) => `DATE_SUB(CURDATE(), INTERVAL ${n} DAY)`;

router.get('/summary', async (req, res) => {
  const [[t]] = await pool.query(`SELECT
    COALESCE(SUM(CASE WHEN created_at>=CURDATE() THEN total END),0) today,
    COALESCE(SUM(CASE WHEN created_at>=${D(6)} THEN total END),0) week, COALESCE(SUM(total),0) month
    FROM sales WHERE type='invoice' AND created_at>=${D(29)}`);
  const [daily] = await pool.query(`SELECT DATE_FORMAT(created_at,'%Y-%m-%d') d, SUM(total) total FROM sales
    WHERE type='invoice' AND created_at>=${D(29)} GROUP BY d ORDER BY d`);
  const [top] = await pool.query(`SELECT p.name, SUM(si.quantity) qty, SUM(si.quantity*si.unit_price) revenue
    FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
    WHERE s.created_at>=${D(29)} GROUP BY p.id ORDER BY revenue DESC LIMIT 5`);
  const [[r]] = await pool.query("SELECT COALESCE(SUM(total),0) v FROM sales WHERE type='invoice' AND payment_status<>'paid'");
  const [[a]] = await pool.query("SELECT COUNT(*) c FROM alerts WHERE status='open'");
  res.json({ today: +t.today, week: +t.week, month: +t.month, receivables: +r.v, open_alerts: a.c,
    daily: daily.map((x) => ({ d: x.d, total: +x.total })), top: top.map((x) => ({ name: x.name, qty: +x.qty, revenue: +x.revenue })) });
});

router.get('/sales.csv', async (req, res) => {
  const [rows] = await pool.query(`SELECT s.invoice_no, s.created_at, c.company_name, s.payment_method, s.payment_status, s.total
    FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.type='invoice' ORDER BY s.created_at DESC`);
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  res.type('text/csv').send(['invoice_no,date,customer,payment_method,status,total',
    ...rows.map((r) => [r.invoice_no, new Date(r.created_at).toISOString(), r.company_name, r.payment_method, r.payment_status, r.total].map(q).join(','))].join('\n'));
});

module.exports = router;
