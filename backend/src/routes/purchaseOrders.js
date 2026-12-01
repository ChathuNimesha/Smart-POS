const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

router.use(auth, role('admin', 'manager', 'storekeeper'));

router.get('/', asyncHandler(async (req, res) => {
  const [orders] = await pool.query(
    `SELECT po.*, s.name AS supplier_name, u.name AS created_by_name,
            COALESCE(SUM(poi.quantity * poi.unit_cost), 0) AS total_cost,
            COUNT(poi.id) AS line_count
     FROM purchase_orders po
     JOIN suppliers s ON s.id = po.supplier_id
     LEFT JOIN users u ON u.id = po.created_by
     LEFT JOIN purchase_order_items poi ON poi.purchase_order_id = po.id
     GROUP BY po.id
     ORDER BY po.created_at DESC LIMIT 100`
  );
  res.json(orders);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'purchase order id');
  const [[po]] = await pool.query(
    `SELECT po.*, s.name AS supplier_name, s.email AS supplier_email, s.lead_time_days
     FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.id=?`,
    [id]
  );
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  const [items] = await pool.query(
    `SELECT poi.*, p.sku, p.name AS product_name, p.unit
     FROM purchase_order_items poi JOIN products p ON p.id = poi.product_id
     WHERE poi.purchase_order_id=?`,
    [id]
  );
  res.json({ ...po, items });
}));

router.post('/', asyncHandler(async (req, res) => {
  const { supplier_id, status = 'draft', notes = null, items } = req.body;
  const supplierId = parseId(supplier_id, 'supplier');
  if (!['draft', 'sent'].includes(status)) return res.status(400).json({ error: 'Initial status must be draft or sent' });
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'At least one item is required' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[sup]] = await conn.query('SELECT id FROM suppliers WHERE id=?', [supplierId]);
    if (!sup) { await conn.rollback(); return res.status(404).json({ error: 'Supplier not found' }); }

    const [po] = await conn.query(
      'INSERT INTO purchase_orders (supplier_id, status, notes, created_by) VALUES (?,?,?,?)',
      [supplierId, status, notes ? String(notes).slice(0, 255) : null, req.user.id]
    );
    for (const item of items) {
      const pid = parseId(item.product_id, 'product');
      const qty = Number(item.quantity);
      const cost = Number(item.unit_cost);
      if (!Number.isInteger(qty) || qty < 1 || !Number.isFinite(cost) || cost < 0) {
        throw new Error('Each PO item requires a positive integer quantity and valid unit_cost');
      }
      await conn.query(
        'INSERT INTO purchase_order_items (purchase_order_id, product_id, quantity, unit_cost) VALUES (?,?,?,?)',
        [po.insertId, pid, qty, cost]
      );
    }
    await conn.commit();
    res.status(201).json({ id: po.insertId });
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally {
    conn.release();
  }
}));

router.post('/:id/status', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'purchase order id');
  const { status } = req.body;
  if (!['sent', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Status can only transition to sent or cancelled (use GRN to receive)' });
  }
  const [[po]] = await pool.query('SELECT id, status FROM purchase_orders WHERE id=?', [id]);
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  if (po.status === 'received' || po.status === 'cancelled') {
    return res.status(409).json({ error: `Cannot change a ${po.status} purchase order` });
  }
  await pool.query('UPDATE purchase_orders SET status=? WHERE id=?', [status, id]);
  res.json({ ok: true, status });
}));

module.exports = router;

