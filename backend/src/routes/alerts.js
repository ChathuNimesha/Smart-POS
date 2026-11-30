const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');

router.use(auth);

async function generateAlerts() {
  // Low stock: total remaining <= reorder level
  await pool.query(`
    INSERT INTO alerts (type,product_id,message)
    SELECT 'low_stock', p.id, CONCAT(p.name,' is low: ',COALESCE(SUM(b.quantity_remaining),0),' left (reorder level ',p.reorder_level,')')
    FROM products p LEFT JOIN stock_batches b ON b.product_id=p.id
    WHERE p.active=1 GROUP BY p.id,p.name,p.reorder_level HAVING COALESCE(SUM(b.quantity_remaining),0) <= p.reorder_level
      AND NOT EXISTS (SELECT 1 FROM alerts a WHERE a.type='low_stock' AND a.product_id=p.id AND a.status='open')`);
  // Expiry risk: batches expiring within 60 days
  await pool.query(`
    INSERT INTO alerts (type,product_id,batch_id,message)
    SELECT 'expiry_risk', b.product_id, b.id, CONCAT('Batch ',b.batch_no,' of ',p.name,' expires ',b.expiry_date,' (',b.quantity_remaining,' left)')
    FROM stock_batches b JOIN products p ON p.id=b.product_id
    WHERE b.quantity_remaining>0 AND b.expiry_date IS NOT NULL AND b.expiry_date <= DATE_ADD(CURDATE(), INTERVAL 60 DAY)
      AND NOT EXISTS (SELECT 1 FROM alerts a WHERE a.type='expiry_risk' AND a.batch_id=b.id AND a.status='open')`);
  // Slow moving: stock on hand but no sales in 90 days
  await pool.query(`
    INSERT INTO alerts (type,product_id,message)
    SELECT 'slow_moving', p.id, CONCAT(p.name,' has stock but no sales in 90 days')
    FROM products p JOIN stock_batches b ON b.product_id=p.id AND b.quantity_remaining>0
    WHERE p.active=1 AND NOT EXISTS (SELECT 1 FROM sale_items si JOIN sales s ON s.id=si.sale_id
          WHERE si.product_id=p.id AND s.created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY))
      AND NOT EXISTS (SELECT 1 FROM alerts a WHERE a.type='slow_moving' AND a.product_id=p.id AND a.status='open')
    GROUP BY p.id`);
}

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM alerts WHERE status=? ORDER BY created_at DESC LIMIT 200`, [req.query.status || 'open']);
    res.json({ note: 'Alerts support human decisions; they are not proof of wrongdoing.', alerts: rows });
  } catch (e) { next(e); }
});

router.post('/refresh', role('admin', 'manager'), async (req, res, next) => {
  try { await generateAlerts(); res.json({ ok: true }); }
  catch (e) { next(e); }
});

router.post('/:id/resolve', role('admin', 'manager', 'storekeeper'), async (req, res, next) => {
  try {
    await pool.query("UPDATE alerts SET status='resolved' WHERE id=?", [req.params.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
module.exports.generateAlerts = generateAlerts;
