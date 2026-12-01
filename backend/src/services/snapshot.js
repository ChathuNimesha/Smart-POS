const pool = require('../db');
const { computeForecasts } = require('./forecast');

/** Verified facts pulled with fixed, read-only queries. The LLM never writes SQL. */
async function buildSnapshot() {
  const q = async (sql, p = []) => (await pool.query(sql, p))[0];
  const [sales] = await q(`SELECT
      COALESCE(SUM(CASE WHEN created_at>=CURDATE() THEN total END),0) today,
      COALESCE(SUM(CASE WHEN created_at>=DATE_SUB(CURDATE(),INTERVAL 6 DAY) THEN total END),0) last_7_days,
      COALESCE(SUM(total),0) last_30_days, COUNT(*) invoices_30_days
    FROM sales WHERE type='invoice' AND created_at>=DATE_SUB(CURDATE(),INTERVAL 29 DAY)`);
  const forecasts = (await computeForecasts()).filter((f) => f.suggested_reorder > 0)
    .sort((a, b) => b.suggested_reorder - a.suggested_reorder).slice(0, 10)
    .map(({ name, stock, avg_daily, lead_days, suggested_reorder }) => ({ name, stock, avg_daily, lead_days, suggested_reorder }));
  return {
    generated_at: new Date().toISOString(),
    sales_totals: sales,
    top_products_30_days: await q(`SELECT p.name, SUM(si.quantity) qty, SUM(si.quantity*si.unit_price) revenue
      FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
      WHERE s.type='invoice' AND s.created_at>=DATE_SUB(CURDATE(),INTERVAL 29 DAY) GROUP BY p.id ORDER BY revenue DESC LIMIT 10`),
    top_customers_90_days: await q(`SELECT c.company_name, SUM(s.total) spent, COUNT(*) invoices
      FROM sales s JOIN customers c ON c.id=s.customer_id
      WHERE s.type='invoice' AND s.created_at>=DATE_SUB(CURDATE(),INTERVAL 89 DAY)
      GROUP BY c.id ORDER BY spent DESC LIMIT 10`),
    low_stock: await q(`SELECT p.name,
      COALESCE(SUM(CASE WHEN b.expiry_date IS NULL OR b.expiry_date >= CURDATE() THEN b.quantity_remaining ELSE 0 END),0) stock,
      p.reorder_level
      FROM products p LEFT JOIN stock_batches b ON b.product_id=p.id WHERE p.active=1
      GROUP BY p.id HAVING stock<=p.reorder_level ORDER BY stock LIMIT 15`),
    batches_expiring_90_days: await q(`SELECT p.name, b.batch_no, b.expiry_date, b.quantity_remaining
      FROM stock_batches b JOIN products p ON p.id=b.product_id
      WHERE p.active=1 AND b.quantity_remaining>0 AND b.expiry_date<=DATE_ADD(CURDATE(),INTERVAL 90 DAY) ORDER BY b.expiry_date LIMIT 15`),
    inspections_due_30_days: await q(`SELECT p.name, b.batch_no, b.inspection_due_date, b.quantity_remaining
      FROM stock_batches b JOIN products p ON p.id=b.product_id
      WHERE p.active=1 AND b.quantity_remaining>0 AND b.inspection_due_date IS NOT NULL
        AND b.inspection_due_date<=DATE_ADD(CURDATE(),INTERVAL 30 DAY) ORDER BY b.inspection_due_date LIMIT 15`),
    slow_moving_no_sales_90_days: await q(`SELECT p.name, SUM(b.quantity_remaining) stock FROM products p
      JOIN stock_batches b ON b.product_id=p.id AND b.quantity_remaining>0 AND (b.expiry_date IS NULL OR b.expiry_date>=CURDATE())
      WHERE p.active=1 AND NOT EXISTS (SELECT 1 FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE si.product_id=p.id AND s.type='invoice' AND s.created_at>=DATE_SUB(NOW(),INTERVAL 90 DAY))
      GROUP BY p.id LIMIT 15`),
    unpaid_invoices: await q(`SELECT s.invoice_no, c.company_name, s.total, s.paid_amount,
      GREATEST(s.total - s.paid_amount, 0) AS balance_due, s.payment_status, s.due_date
      FROM sales s LEFT JOIN customers c ON c.id=s.customer_id
      WHERE s.payment_status<>'paid' AND s.type='invoice' ORDER BY s.due_date LIMIT 15`),
    open_purchase_orders: await q(`SELECT po.id, sup.name AS supplier_name, po.status, po.created_at
      FROM purchase_orders po JOIN suppliers sup ON sup.id=po.supplier_id
      WHERE po.status IN ('draft','sent') ORDER BY po.created_at DESC LIMIT 10`),
    suggested_reorders: forecasts,
  };
}
module.exports = { buildSnapshot };
