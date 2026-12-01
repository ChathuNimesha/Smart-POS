const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { resolveExpiryDate } = require('../services/salesCalc');
const { asyncHandler, parseId } = require('../utils/http');

router.use(auth);

// List batches (FEFO order)
router.get('/batches', asyncHandler(async (req, res) => {
  const includeEmpty = req.query.include_empty === '1';
  const params = [];
  const filters = [];
  if (!includeEmpty) filters.push('b.quantity_remaining > 0');
  if (req.query.product_id) {
    filters.push('b.product_id = ?');
    params.push(parseId(req.query.product_id, 'product id'));
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const [rows] = await pool.query(
    `SELECT b.*, p.name AS product_name, p.sku, p.tracks_expiry, p.tracks_serial,
            CASE WHEN b.expiry_date IS NOT NULL AND b.expiry_date < CURDATE() THEN 1 ELSE 0 END AS is_expired
     FROM stock_batches b JOIN products p ON p.id=b.product_id
     ${where}
     ORDER BY b.expiry_date IS NULL, b.expiry_date, b.received_at`,
    params
  );
  res.json(rows);
}));

// Item-wise Stock Availability & Movement Search Engine
router.get('/item-lookup', asyncHandler(async (req, res) => {
  const qRaw = String(req.query.q || '').trim();
  const q = `%${qRaw}%`;
  const [products] = await pool.query(
    `SELECT p.id, p.sku, p.name, p.category, p.unit, p.cost_price, p.sell_price, p.reorder_level, p.standard_cert,
            s.name AS supplier_name,
            COALESCE(SUM(CASE WHEN b.expiry_date IS NULL OR b.expiry_date >= CURDATE() THEN b.quantity_remaining ELSE 0 END), 0) AS sellable_stock,
            COALESCE(SUM(CASE WHEN b.expiry_date IS NOT NULL AND b.expiry_date < CURDATE() THEN b.quantity_remaining ELSE 0 END), 0) AS expired_stock,
            COALESCE((
              SELECT SUM(poi.quantity)
              FROM purchase_order_items poi JOIN purchase_orders po ON po.id = poi.purchase_order_id
              WHERE poi.product_id = p.id AND po.status IN ('draft','sent')
            ), 0) AS on_order_qty
     FROM products p
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     LEFT JOIN stock_batches b ON b.product_id = p.id
     WHERE p.active = 1
       AND (p.sku LIKE ? OR p.name LIKE ? OR COALESCE(p.category,'') LIKE ? OR COALESCE(p.standard_cert,'') LIKE ?
            OR EXISTS (SELECT 1 FROM stock_batches sb WHERE sb.product_id=p.id AND (sb.batch_no LIKE ? OR COALESCE(sb.serial_no,'') LIKE ?)))
     GROUP BY p.id
     ORDER BY p.name
     LIMIT 30`,
    [q, q, q, q, q, q]
  );

  let selected = null;
  const targetId = req.query.product_id ? parseId(req.query.product_id, 'product id') : products[0]?.id;
  if (targetId) {
    const [[prod]] = await pool.query(
      `SELECT p.*, s.name AS supplier_name
       FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?`,
      [targetId]
    );
    if (prod) {
      const [batches] = await pool.query(
        `SELECT b.*,
                CASE WHEN b.expiry_date IS NOT NULL AND b.expiry_date < CURDATE() THEN 1 ELSE 0 END AS is_expired,
                DATEDIFF(b.expiry_date, CURDATE()) AS days_to_expiry
         FROM stock_batches b
         WHERE b.product_id=?
         ORDER BY b.quantity_remaining > 0 DESC, b.expiry_date IS NULL, b.expiry_date, b.received_at DESC`,
        [targetId]
      );
      const [movements] = await pool.query(
        `SELECT sm.*, b.batch_no, u.name AS user_name
         FROM stock_movements sm
         LEFT JOIN stock_batches b ON b.id = sm.batch_id
         LEFT JOIN users u ON u.id = sm.user_id
         WHERE sm.product_id=?
         ORDER BY sm.created_at DESC, sm.id DESC
         LIMIT 100`,
        [targetId]
      );
      selected = { product: prod, batches, movements };
    }
  }

  res.json({ matches: products, selected });
}));

// Stock movement audit log (FR10)
router.get('/movements', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const params = [];
  const filters = [];
  if (req.query.product_id) {
    filters.push('sm.product_id = ?');
    params.push(parseId(req.query.product_id, 'product id'));
  }
  if (req.query.type) {
    filters.push('sm.type = ?');
    params.push(req.query.type);
  }
  if (req.query.q) {
    const q = `%${req.query.q}%`;
    filters.push('(p.sku LIKE ? OR p.name LIKE ? OR COALESCE(b.batch_no,"") LIKE ? OR COALESCE(sm.reason,"") LIKE ?)');
    params.push(q, q, q, q);
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const [rows] = await pool.query(
    `SELECT sm.*, p.sku, p.name AS product_name, b.batch_no, u.name AS user_name
     FROM stock_movements sm
     JOIN products p ON p.id = sm.product_id
     LEFT JOIN stock_batches b ON b.id = sm.batch_id
     LEFT JOIN users u ON u.id = sm.user_id
     ${where}
     ORDER BY sm.created_at DESC, sm.id DESC
     LIMIT 200`,
    params
  );
  res.json(rows);
}));

// Receive goods (GRN): requires expiry_date OR shelf_life_value + shelf_life_unit
router.post('/grn', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const { purchase_order_id, items } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'items required' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    let poId = null;
    if (purchase_order_id) {
      poId = parseId(purchase_order_id, 'purchase order id');
      const [[po]] = await conn.query('SELECT id, status FROM purchase_orders WHERE id=? FOR UPDATE', [poId]);
      if (!po) throw new Error('Purchase order not found');
      if (po.status === 'received' || po.status === 'cancelled') {
        throw new Error(`Purchase order is already ${po.status}`);
      }
    }

    const [g] = await conn.query('INSERT INTO grn (purchase_order_id,received_by) VALUES (?,?)',
      [poId, req.user.id]);
    for (const i of items) {
      const qty = Number(i.quantity);
      if (!i.product_id || !i.batch_no || !Number.isInteger(qty) || qty <= 0) {
        throw new Error('Each item needs product_id, batch_no and a positive whole-number quantity');
      }
      const computedExpiry = resolveExpiryDate({
        expiry_date: i.expiry_date,
        shelf_life_value: i.shelf_life_value,
        shelf_life_unit: i.shelf_life_unit,
      });
      if (!computedExpiry) {
        throw new Error('Expiry date or shelf-life time period (days, months, or years) is required for GRN');
      }
      const [b] = await conn.query(
        `INSERT INTO stock_batches (product_id,grn_id,batch_no,serial_no,quantity_received,quantity_remaining,expiry_date,inspection_due_date)
         VALUES (?,?,?,?,?,?,?,?)`,
        [i.product_id, g.insertId, String(i.batch_no).trim(), i.serial_no || null, qty, qty, computedExpiry, i.inspection_due_date || null]
      );
      await conn.query(
        `INSERT INTO stock_movements (product_id,batch_id,type,quantity,reason,user_id) VALUES (?,?,'grn',?,?,?)`,
        [i.product_id, b.insertId, qty, poId ? `GRN ${g.insertId} (PO #${poId})` : `GRN ${g.insertId}`, req.user.id]
      );
    }
    if (poId) await conn.query("UPDATE purchase_orders SET status='received' WHERE id=?", [poId]);
    await conn.commit();
    res.status(201).json({ grn_id: g.insertId });
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally { conn.release(); }
}));

// Manual adjustment with mandatory reason (raises a review alert)
router.post('/adjust', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const { batch_id, change, reason } = req.body;
  if (!Number.isInteger(batch_id) || batch_id < 1 ||
      !Number.isInteger(change) || change === 0 ||
      typeof reason !== 'string' || !reason.trim())
    return res.status(400).json({ error: 'A valid batch, non-zero whole-number change and reason are required' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[b]] = await conn.query('SELECT * FROM stock_batches WHERE id=? FOR UPDATE', [batch_id]);
    if (!b || b.quantity_remaining + change < 0) throw new Error('Invalid adjustment');
    await conn.query('UPDATE stock_batches SET quantity_remaining=quantity_remaining+? WHERE id=?', [change, batch_id]);
    await conn.query(`INSERT INTO stock_movements (product_id,batch_id,type,quantity,reason,user_id) VALUES (?,?,'adjustment',?,?,?)`,
      [b.product_id, batch_id, change, reason.trim(), req.user.id]);
    await conn.query(`INSERT INTO alerts (type,product_id,batch_id,message) VALUES ('review',?,?,?)`,
      [b.product_id, batch_id, `Stock adjustment ${change} on batch ${b.batch_no}: ${reason.trim()}`]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) { await conn.rollback(); res.status(400).json({ error: e.message }); }
  finally { conn.release(); }
}));

// Write off expired or damaged stock from a batch
router.post('/write-off', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const batchId = parseId(req.body.batch_id, 'batch');
  const quantity = Number(req.body.quantity);
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (!Number.isInteger(quantity) || quantity < 1 || !reason) {
    return res.status(400).json({ error: 'Positive whole-number quantity and reason are required' });
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[b]] = await conn.query('SELECT * FROM stock_batches WHERE id=? FOR UPDATE', [batchId]);
    if (!b) throw new Error('Batch not found');
    if (quantity > b.quantity_remaining) throw new Error('Write-off quantity exceeds remaining batch stock');
    await conn.query('UPDATE stock_batches SET quantity_remaining = quantity_remaining - ? WHERE id=?', [quantity, batchId]);
    await conn.query(
      `INSERT INTO stock_movements (product_id, batch_id, type, quantity, reason, user_id) VALUES (?,?,'write_off',?,?,?)`,
      [b.product_id, batchId, -quantity, reason, req.user.id]
    );
    if (b.quantity_remaining - quantity === 0) {
      await conn.query("UPDATE alerts SET status='resolved' WHERE batch_id=? AND type IN ('expiry_risk','inspection_due') AND status='open'", [batchId]);
    }
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally {
    conn.release();
  }
}));

module.exports = router;
