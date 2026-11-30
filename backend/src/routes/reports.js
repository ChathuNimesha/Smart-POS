const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');

router.use(auth, role('admin', 'manager'));

router.get('/summary', async (req, res) => {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = req.query.month === undefined ? currentMonth : req.query.month;
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      Number(month.slice(0, 4)) < 1000 || Number(month.slice(0, 4)) > 9998)
    return res.status(400).json({ error: 'month must be a valid YYYY-MM value' });

  const [year, monthNumber] = month.split('-').map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
  const [[summary]] = await pool.query(
    `SELECT COUNT(*) invoice_count, COALESCE(SUM(total),0) sales_total, COALESCE(AVG(total),0) average_invoice,
      COUNT(CASE WHEN payment_status='unpaid' THEN 1 END) unpaid_count,
      COALESCE(SUM(CASE WHEN payment_status='unpaid' THEN total ELSE 0 END),0) unpaid_total,
      COUNT(CASE WHEN payment_status='partial' THEN 1 END) partial_count
     FROM sales WHERE type='invoice' AND created_at>=? AND created_at<?`, [start, end]);
  const [daily] = await pool.query(`SELECT DAY(created_at) day, SUM(total) total FROM sales
    WHERE type='invoice' AND created_at>=? AND created_at<? GROUP BY DAY(created_at) ORDER BY day`, [start, end]);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const dailyByDay = new Map(daily.map((x) => [Number(x.day), Number(x.total)]));
  const dailySeries = Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1, total: dailyByDay.get(i + 1) || 0 }));
  const [top] = await pool.query(`SELECT p.name, SUM(si.quantity) qty, SUM(si.quantity*si.unit_price) revenue
    FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
    WHERE s.type='invoice' AND s.created_at>=? AND s.created_at<? GROUP BY p.id ORDER BY revenue DESC LIMIT 5`, [start, end]);
  const [unpaidInvoices] = await pool.query(`SELECT s.id, s.invoice_no, s.created_at, s.due_date, s.total, c.company_name,
      CASE WHEN s.due_date IS NOT NULL AND s.due_date<CURDATE() THEN 1 ELSE 0 END overdue
    FROM sales s LEFT JOIN customers c ON c.id=s.customer_id
    WHERE s.type='invoice' AND s.payment_status='unpaid' AND s.created_at>=? AND s.created_at<?
    ORDER BY s.due_date IS NULL, s.due_date, s.created_at DESC LIMIT 100`, [start, end]);
  const [[outstanding]] = await pool.query(`SELECT
    COALESCE(SUM(CASE WHEN payment_status='unpaid' THEN total ELSE 0 END),0) total,
    COUNT(CASE WHEN payment_status='unpaid' THEN 1 END) unpaid_count,
    COUNT(CASE WHEN payment_status='partial' THEN 1 END) partial_count
    FROM sales WHERE type='invoice' AND payment_status<>'paid'`);
  const [[a]] = await pool.query("SELECT COUNT(*) c FROM alerts WHERE status='open'");
  res.json({
    month,
    sales: { total: +summary.sales_total, invoice_count: +summary.invoice_count, average_invoice: +summary.average_invoice },
    unpaid: {
      count: +summary.unpaid_count, total: +summary.unpaid_total, partial_count: +summary.partial_count,
      invoices: unpaidInvoices.map((x) => ({
        id: x.id, invoice_no: x.invoice_no, created_at: x.created_at, due_date: x.due_date,
        total: +x.total, company_name: x.company_name, overdue: Boolean(x.overdue),
      })),
    },
    outstanding: { total: +outstanding.total, unpaid_count: +outstanding.unpaid_count, partial_count: +outstanding.partial_count },
    open_alerts: +a.c,
    daily: dailySeries,
    top: top.map((x) => ({ name: x.name, qty: +x.qty, revenue: +x.revenue })),
  });
});

router.get('/sales.csv', async (req, res) => {
  const [rows] = await pool.query(`SELECT s.invoice_no, s.created_at, c.company_name, s.payment_method, s.payment_status, s.total
    FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.type='invoice' ORDER BY s.created_at DESC`);
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  res.type('text/csv').send(['invoice_no,date,customer,payment_method,status,total',
    ...rows.map((r) => [r.invoice_no, new Date(r.created_at).toISOString(), r.company_name, r.payment_method, r.payment_status, r.total].map(q).join(','))].join('\n'));
});

module.exports = router;
