const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');

router.use(auth, role('admin', 'manager'));

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

router.get('/summary', asyncHandler(async (req, res) => {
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
      COUNT(CASE WHEN payment_status IN ('unpaid','partial') THEN 1 END) unpaid_count,
      COALESCE(SUM(CASE WHEN payment_status IN ('unpaid','partial') THEN GREATEST(total - paid_amount, 0) ELSE 0 END),0) unpaid_total,
      COUNT(CASE WHEN payment_status='partial' THEN 1 END) partial_count
     FROM sales WHERE type='invoice' AND created_at>=? AND created_at<?`, [start, end]);

  const [daily] = await pool.query(
    `SELECT DAY(created_at) day, SUM(total) total FROM sales
     WHERE type='invoice' AND created_at>=? AND created_at<? GROUP BY DAY(created_at) ORDER BY day`, [start, end]);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const dailyByDay = new Map(daily.map((x) => [Number(x.day), Number(x.total)]));
  const dailySeries = Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1, total: dailyByDay.get(i + 1) || 0 }));

  const [top] = await pool.query(
    `SELECT p.name, SUM(si.quantity) qty, SUM(si.quantity*si.unit_price) revenue
     FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
     WHERE s.type='invoice' AND s.created_at>=? AND s.created_at<? GROUP BY p.id ORDER BY revenue DESC LIMIT 5`, [start, end]);

  const [unpaidInvoices] = await pool.query(
    `SELECT s.id, s.invoice_no, s.created_at, s.due_date, s.total, s.paid_amount,
      GREATEST(s.total - s.paid_amount, 0) AS remaining_balance,
      s.payment_status, c.company_name, c.email AS customer_email,
      CASE WHEN s.due_date IS NOT NULL AND s.due_date<CURDATE() THEN 1 ELSE 0 END overdue
     FROM sales s LEFT JOIN customers c ON c.id=s.customer_id
     WHERE s.type='invoice' AND s.payment_status IN ('unpaid','partial') AND s.created_at>=? AND s.created_at<?
     ORDER BY s.due_date IS NULL, s.due_date, s.created_at DESC LIMIT 100`, [start, end]);

  const [[outstanding]] = await pool.query(
    `SELECT
      COALESCE(SUM(GREATEST(total - paid_amount, 0)),0) total,
      COUNT(*) unpaid_count,
      COUNT(CASE WHEN payment_status='partial' THEN 1 END) partial_count
     FROM sales WHERE type='invoice' AND payment_status<>'paid'`);

  const [[invVal]] = await pool.query(
    `SELECT COALESCE(SUM(b.quantity_remaining * p.cost_price), 0) AS cost_value,
            COALESCE(SUM(b.quantity_remaining * p.sell_price), 0) AS retail_value
     FROM stock_batches b JOIN products p ON p.id=b.product_id
     WHERE p.active=1 AND b.quantity_remaining>0 AND (b.expiry_date IS NULL OR b.expiry_date>=CURDATE())`);

  const [[quotations]] = await pool.query("SELECT COUNT(*) c FROM sales WHERE type='quotation'");
  const [[a]] = await pool.query("SELECT COUNT(*) c FROM alerts WHERE status='open'");

  res.json({
    month,
    sales: { total: +summary.sales_total, invoice_count: +summary.invoice_count, average_invoice: +summary.average_invoice },
    unpaid: {
      count: +summary.unpaid_count,
      total: +summary.unpaid_total,
      partial_count: +summary.partial_count,
      invoices: unpaidInvoices.map((x) => ({
        id: x.id,
        invoice_no: x.invoice_no,
        created_at: x.created_at,
        due_date: x.due_date,
        total: +x.total,
        paid_amount: +x.paid_amount,
        remaining_balance: +x.remaining_balance,
        payment_status: x.payment_status,
        company_name: x.company_name,
        customer_email: x.customer_email,
        overdue: Boolean(x.overdue),
      })),
    },
    outstanding: { total: +outstanding.total, unpaid_count: +outstanding.unpaid_count, partial_count: +outstanding.partial_count },
    inventory_value: { cost: +invVal.cost_value, retail: +invVal.retail_value },
    open_quotations: +quotations.c,
    open_alerts: +a.c,
    daily: dailySeries,
    top: top.map((x) => ({ name: x.name, qty: +x.qty, revenue: +x.revenue })),
  });
}));

router.get('/sales.csv', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT s.invoice_no, s.created_at, c.company_name, s.payment_method, s.payment_status,
            s.subtotal, s.discount, s.total, s.paid_amount, GREATEST(s.total - s.paid_amount, 0) AS balance_due
     FROM sales s LEFT JOIN customers c ON c.id=s.customer_id
     WHERE s.type='invoice' ORDER BY s.created_at DESC`
  );
  res.type('text/csv').send([
    'invoice_no,date,customer,payment_method,status,subtotal,discount,total,paid_amount,balance_due',
    ...rows.map((r) => [
      r.invoice_no, new Date(r.created_at).toISOString(), r.company_name, r.payment_method, r.payment_status,
      r.subtotal, r.discount, r.total, r.paid_amount, r.balance_due,
    ].map(csvCell).join(',')),
  ].join('\n'));
}));

router.get('/inventory.csv', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.sku, p.name, p.category, p.standard_cert, s.name AS supplier_name, p.cost_price, p.sell_price, p.reorder_level,
            COALESCE(SUM(CASE WHEN b.expiry_date IS NULL OR b.expiry_date >= CURDATE() THEN b.quantity_remaining ELSE 0 END), 0) AS sellable_stock,
            COALESCE(SUM(CASE WHEN b.expiry_date IS NOT NULL AND b.expiry_date < CURDATE() THEN b.quantity_remaining ELSE 0 END), 0) AS expired_stock
     FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN stock_batches b ON b.product_id=p.id
     WHERE p.active=1 GROUP BY p.id ORDER BY p.sku`
  );
  res.type('text/csv').send([
    'sku,name,category,standard_cert,supplier,cost_price,sell_price,reorder_level,sellable_stock,expired_stock,cost_valuation',
    ...rows.map((r) => [
      r.sku, r.name, r.category, r.standard_cert, r.supplier_name, r.cost_price, r.sell_price,
      r.reorder_level, r.sellable_stock, r.expired_stock, (Number(r.sellable_stock) * Number(r.cost_price)).toFixed(2),
    ].map(csvCell).join(',')),
  ].join('\n'));
}));

router.get('/expiry.csv', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.sku, p.name, b.batch_no, b.serial_no, b.quantity_remaining, b.expiry_date, b.inspection_due_date,
            DATEDIFF(b.expiry_date, CURDATE()) AS days_to_expiry
     FROM stock_batches b JOIN products p ON p.id=b.product_id
     WHERE b.quantity_remaining>0 AND (b.expiry_date IS NOT NULL OR b.inspection_due_date IS NOT NULL)
     ORDER BY b.expiry_date IS NULL, b.expiry_date, b.inspection_due_date`
  );
  res.type('text/csv').send([
    'sku,product,batch_no,serial_no,quantity_remaining,expiry_date,inspection_due_date,days_to_expiry',
    ...rows.map((r) => [
      r.sku, r.name, r.batch_no, r.serial_no, r.quantity_remaining,
      r.expiry_date ? String(r.expiry_date).slice(0, 10) : '',
      r.inspection_due_date ? String(r.inspection_due_date).slice(0, 10) : '',
      r.days_to_expiry ?? '',
    ].map(csvCell).join(',')),
  ].join('\n'));
}));

module.exports = router;
