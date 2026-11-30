const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');

const ITEM_CODE_LOCK = 'smart_pos_item_code_sequence';

async function getNextItemCode(db) {
  const [[row]] = await db.query(
    `SELECT MAX(CAST(SUBSTRING(sku, 3) AS UNSIGNED)) AS last_number
     FROM products WHERE sku REGEXP '^UN[0-9]+$'`);
  return `UN${String(Number(row.last_number || 0) + 1).padStart(4, '0')}`;
}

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

router.get('/next-code', role('admin', 'manager', 'storekeeper'), async (req, res) => {
  try {
    res.json({ code: await getNextItemCode(pool) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not get the next item code' });
  }
});

router.post('/', role('admin', 'manager', 'storekeeper'), async (req, res) => {
  const p = req.body;
  if (!p.name || p.cost_price == null || p.sell_price == null)
    return res.status(400).json({ error: 'name, cost_price, sell_price required' });
  const conn = await pool.getConnection();
  let hasLock = false;
  try {
    const [[lock]] = await conn.query('SELECT GET_LOCK(?, 10) AS acquired', [ITEM_CODE_LOCK]);
    if (lock.acquired !== 1) {
      return res.status(503).json({ error: 'Item code generation is busy; please retry' });
    }
    hasLock = true;
    const sku = await getNextItemCode(conn);
    const [r] = await conn.query(
      `INSERT INTO products (sku,name,category,unit,cost_price,sell_price,reorder_level,standard_cert,tracks_expiry,tracks_serial,supplier_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [sku, p.name, p.category, p.unit || 'pcs', p.cost_price, p.sell_price, p.reorder_level || 0,
       p.standard_cert, p.tracks_expiry ? 1 : 0, p.tracks_serial ? 1 : 0, p.supplier_id || null]);
    res.status(201).json({ id: r.insertId, sku });
  } catch (e) {
    console.error(e);
    res.status(e.code === 'ER_DUP_ENTRY' ? 409 : 500).json({ error: 'Could not create product' });
  } finally {
    let reusable = true;
    if (hasLock) {
      try {
        const [[lock]] = await conn.query('SELECT RELEASE_LOCK(?) AS released', [ITEM_CODE_LOCK]);
        if (lock.released !== 1) throw new Error('Item code lock was not released');
      } catch (e) {
        console.error(e);
        reusable = false;
      }
    }
    if (reusable) conn.release();
    else conn.destroy();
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
