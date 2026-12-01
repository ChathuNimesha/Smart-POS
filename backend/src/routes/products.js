const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

const ITEM_CODE_LOCK = 'smart_pos_item_code_sequence';

async function getNextItemCode(db) {
  const [[row]] = await db.query(
    `SELECT MAX(CAST(SUBSTRING(sku, 3) AS UNSIGNED)) AS last_number
     FROM products WHERE sku REGEXP '^UN[0-9]+$'`
  );
  return `UN${String(Number(row.last_number || 0) + 1).padStart(4, '0')}`;
}

function validateProductPayload(p) {
  if (!p.name || !String(p.name).trim()) return 'Product name is required';
  const cost = Number(p.cost_price);
  const sell = Number(p.sell_price);
  const reorder = p.reorder_level === undefined || p.reorder_level === '' ? 0 : Number(p.reorder_level);
  if (!Number.isFinite(cost) || cost < 0) return 'Valid non-negative cost_price is required';
  if (!Number.isFinite(sell) || sell < 0) return 'Valid non-negative sell_price is required';
  if (!Number.isInteger(reorder) || reorder < 0) return 'reorder_level must be a non-negative integer';
  return null;
}

router.use(auth);

router.get('/', asyncHandler(async (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const includeInactive = req.query.include_inactive === '1';
  const [rows] = await pool.query(
    `SELECT p.*,
            s.name AS supplier_name,
            COALESCE(SUM(CASE WHEN b.expiry_date IS NULL OR b.expiry_date >= CURDATE() THEN b.quantity_remaining ELSE 0 END), 0) AS stock,
            COALESCE(SUM(CASE WHEN b.expiry_date IS NOT NULL AND b.expiry_date < CURDATE() THEN b.quantity_remaining ELSE 0 END), 0) AS expired_stock
     FROM products p
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     LEFT JOIN stock_batches b ON b.product_id = p.id
     WHERE ${includeInactive ? '1=1' : 'p.active=1'} AND (p.name LIKE ? OR p.sku LIKE ? OR COALESCE(p.category,'') LIKE ?)
     GROUP BY p.id
     ORDER BY p.name LIMIT 200`,
    [q, q, q]
  );
  res.json(rows);
}));

router.get('/next-code', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  res.json({ code: await getNextItemCode(pool) });
}));

router.get('/:id/price-history', role('admin', 'manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'product id');
  const [rows] = await pool.query(
    `SELECT ph.*, u.name AS changed_by_name
     FROM price_history ph LEFT JOIN users u ON u.id = ph.changed_by
     WHERE ph.product_id=? ORDER BY ph.changed_at DESC LIMIT 50`,
    [id]
  );
  res.json(rows);
}));

router.post('/', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const p = req.body;
  const err = validateProductPayload(p);
  if (err) return res.status(400).json({ error: err });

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
      [
        sku,
        String(p.name).trim(),
        p.category || null,
        p.unit || 'pcs',
        Number(p.cost_price),
        Number(p.sell_price),
        Number(p.reorder_level || 0),
        p.standard_cert || null,
        p.tracks_expiry ? 1 : 0,
        p.tracks_serial ? 1 : 0,
        p.supplier_id ? Number(p.supplier_id) : null,
      ]
    );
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
}));

router.put('/:id', role('admin', 'manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'product id');
  const p = req.body;
  const err = validateProductPayload(p);
  if (err) return res.status(400).json({ error: err });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[existing]] = await conn.query('SELECT * FROM products WHERE id=? FOR UPDATE', [id]);
    if (!existing) {
      await conn.rollback();
      return res.status(404).json({ error: 'Product not found' });
    }

    const newCost = Number(p.cost_price);
    const newSell = Number(p.sell_price);
    await conn.query(
      `UPDATE products SET name=?,category=?,unit=?,cost_price=?,sell_price=?,reorder_level=?,standard_cert=?,
       tracks_expiry=?,tracks_serial=?,supplier_id=?,active=? WHERE id=?`,
      [
        String(p.name).trim(),
        p.category || null,
        p.unit || existing.unit || 'pcs',
        newCost,
        newSell,
        Number(p.reorder_level || 0),
        p.standard_cert || null,
        p.tracks_expiry !== undefined ? (p.tracks_expiry ? 1 : 0) : existing.tracks_expiry,
        p.tracks_serial !== undefined ? (p.tracks_serial ? 1 : 0) : existing.tracks_serial,
        p.supplier_id !== undefined ? (p.supplier_id ? Number(p.supplier_id) : null) : existing.supplier_id,
        p.active !== undefined ? (p.active ? 1 : 0) : existing.active,
        id,
      ]
    );

    if (Number(existing.cost_price) !== newCost || Number(existing.sell_price) !== newSell) {
      await conn.query(
        `INSERT INTO price_history (product_id, old_cost_price, new_cost_price, old_sell_price, new_sell_price, changed_by, reason)
         VALUES (?,?,?,?,?,?,?)`,
        [id, existing.cost_price, newCost, existing.sell_price, newSell, req.user.id, p.price_reason || null]
      );
    }

    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

module.exports = router;
