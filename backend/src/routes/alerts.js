const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

router.use(auth);

async function generateAlerts() {
  // Low stock: total non-expired remaining <= reorder level
  await pool.query(`
    INSERT INTO alerts (type,product_id,message)
    SELECT 'low_stock', p.id,
      CONCAT(p.name,' is low: ',COALESCE(SUM(CASE WHEN b.expiry_date IS NULL OR b.expiry_date >= CURDATE() THEN b.quantity_remaining ELSE 0 END),0),' left (reorder level ',p.reorder_level,')')
    FROM products p LEFT JOIN stock_batches b ON b.product_id=p.id
    WHERE p.active=1 GROUP BY p.id,p.name,p.reorder_level
    HAVING COALESCE(SUM(CASE WHEN b.expiry_date IS NULL OR b.expiry_date >= CURDATE() THEN b.quantity_remaining ELSE 0 END),0) <= p.reorder_level
      AND NOT EXISTS (SELECT 1 FROM alerts a WHERE a.type='low_stock' AND a.product_id=p.id AND a.status='open')`);

  // Expiry risk: batches expiring within 60 days or already expired with stock on hand
  await pool.query(`
    INSERT INTO alerts (type,product_id,batch_id,message)
    SELECT 'expiry_risk', b.product_id, b.id,
      CONCAT('Batch ',b.batch_no,' of ',p.name,
             IF(b.expiry_date < CURDATE(), ' EXPIRED on ', ' expires '),
             DATE_FORMAT(b.expiry_date,'%Y-%m-%d'),' (',b.quantity_remaining,' left)')
    FROM stock_batches b JOIN products p ON p.id=b.product_id
    WHERE p.active=1 AND b.quantity_remaining>0 AND b.expiry_date IS NOT NULL
      AND b.expiry_date <= DATE_ADD(CURDATE(), INTERVAL 60 DAY)
      AND NOT EXISTS (SELECT 1 FROM alerts a WHERE a.type='expiry_risk' AND a.batch_id=b.id AND a.status='open')`);

  // Inspection due: safety equipment batches with inspection due within 30 days
  await pool.query(`
    INSERT INTO alerts (type,product_id,batch_id,message)
    SELECT 'inspection_due', b.product_id, b.id,
      CONCAT('Batch ',b.batch_no,' of ',p.name,' inspection due ',DATE_FORMAT(b.inspection_due_date,'%Y-%m-%d'),' (',b.quantity_remaining,' units)')
    FROM stock_batches b JOIN products p ON p.id=b.product_id
    WHERE p.active=1 AND b.quantity_remaining>0 AND b.inspection_due_date IS NOT NULL
      AND b.inspection_due_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
      AND NOT EXISTS (SELECT 1 FROM alerts a WHERE a.type='inspection_due' AND a.batch_id=b.id AND a.status='open')`);

  // Slow moving: active products with sellable stock on hand but no invoice sales in 90 days
  await pool.query(`
    INSERT INTO alerts (type,product_id,message)
    SELECT 'slow_moving', p.id, CONCAT(p.name,' has stock but no sales in 90 days')
    FROM products p
    JOIN stock_batches b ON b.product_id=p.id AND b.quantity_remaining>0 AND (b.expiry_date IS NULL OR b.expiry_date>=CURDATE())
    WHERE p.active=1
      AND NOT EXISTS (SELECT 1 FROM sale_items si JOIN sales s ON s.id=si.sale_id
          WHERE si.product_id=p.id AND s.type='invoice' AND s.created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY))
      AND NOT EXISTS (SELECT 1 FROM alerts a WHERE a.type='slow_moving' AND a.product_id=p.id AND a.status='open')
    GROUP BY p.id, p.name`);
}

router.get('/', asyncHandler(async (req, res) => {
  const status = req.query.status || 'open';
  const filters = [];
  const params = [];
  if (status !== 'all') {
    if (!['open', 'acknowledged', 'resolved'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status filter' });
    }
    filters.push('a.status = ?');
    params.push(status);
  }
  if (req.query.type) {
    filters.push('a.type = ?');
    params.push(req.query.type);
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const [rows] = await pool.query(
    `SELECT a.*, p.sku, p.name AS product_name, b.batch_no
     FROM alerts a
     LEFT JOIN products p ON p.id = a.product_id
     LEFT JOIN stock_batches b ON b.id = a.batch_id
     ${where}
     ORDER BY a.created_at DESC, a.id DESC LIMIT 200`,
    params
  );
  const [counts] = await pool.query(
    `SELECT type, COUNT(*) AS cnt FROM alerts WHERE status='open' GROUP BY type`
  );
  const summary = { low_stock: 0, expiry_risk: 0, inspection_due: 0, slow_moving: 0, review: 0 };
  counts.forEach((c) => { summary[c.type] = Number(c.cnt); });

  res.json({
    note: 'Alerts support human decisions; they are not proof of wrongdoing.',
    alerts: rows,
    summary,
  });
}));

router.post('/refresh', role('admin', 'manager'), asyncHandler(async (req, res) => {
  await generateAlerts();
  res.json({ ok: true });
}));

router.post('/:id/acknowledge', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'alert id');
  const [r] = await pool.query("UPDATE alerts SET status='acknowledged' WHERE id=? AND status='open'", [id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Open alert not found' });
  res.json({ ok: true });
}));

router.post('/:id/resolve', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'alert id');
  const [r] = await pool.query("UPDATE alerts SET status='resolved' WHERE id=?", [id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Alert not found' });
  res.json({ ok: true });
}));

module.exports = router;
module.exports.generateAlerts = generateAlerts;
