const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');

router.use(auth);

router.get('/', async (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const [rows] = await pool.query(
    `SELECT p.*, COALESCE(SUM(b.quantity_remaining),0) AS stock
     FROM products p LEFT JOIN stock_batches b ON b.product_id=p.id
     WHERE p.active=1 AND (p.name LIKE ? OR p.sku LIKE ?)
     GROUP BY p.id ORDER BY p.name LIMIT 200`, [q, q]);
  res.json(rows);
});

router.post('/', role('admin', 'manager', 'storekeeper'), async (req, res) => {
  const p = req.body;
  if (!p.sku || !p.name || p.cost_price == null || p.sell_price == null)
    return res.status(400).json({ error: 'sku, name, cost_price, sell_price required' });
  try {
    const [r] = await pool.query(
      `INSERT INTO products (sku,name,category,unit,cost_price,sell_price,reorder_level,standard_cert,tracks_expiry,tracks_serial,supplier_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [p.sku, p.name, p.category, p.unit || 'pcs', p.cost_price, p.sell_price, p.reorder_level || 0,
       p.standard_cert, p.tracks_expiry ? 1 : 0, p.tracks_serial ? 1 : 0, p.supplier_id || null]);
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    res.status(e.code === 'ER_DUP_ENTRY' ? 409 : 500).json({ error: 'Could not create product' });
  }
});

router.put('/:id', role('admin', 'manager'), async (req, res) => {
  const p = req.body;
  await pool.query(
    'UPDATE products SET name=?,category=?,cost_price=?,sell_price=?,reorder_level=?,standard_cert=? WHERE id=?',
    [p.name, p.category, p.cost_price, p.sell_price, p.reorder_level || 0, p.standard_cert, req.params.id]);
  res.json({ ok: true });
});

module.exports = router;
