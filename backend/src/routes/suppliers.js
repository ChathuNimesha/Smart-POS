const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

router.use(auth);

router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT s.*,
            (SELECT COUNT(*) FROM products p WHERE p.supplier_id = s.id AND p.active = 1) AS product_count,
            (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id AND po.status IN ('draft','sent')) AS open_po_count
     FROM suppliers s ORDER BY s.name`
  );
  res.json(rows);
}));

// Supplier-wise performance summary
router.get('/performance', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT s.id, s.name, s.email, s.phone, s.lead_time_days,
            (SELECT COUNT(*) FROM products p WHERE p.supplier_id = s.id AND p.active = 1) AS product_count,
            (SELECT COALESCE(SUM(CASE WHEN b.expiry_date IS NULL OR b.expiry_date >= CURDATE() THEN b.quantity_remaining * p.cost_price ELSE 0 END), 0)
             FROM products p LEFT JOIN stock_batches b ON b.product_id = p.id WHERE p.supplier_id = s.id AND p.active = 1) AS stock_cost_value,
            (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id) AS total_pos,
            (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id AND po.status = 'received') AS received_pos,
            (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id AND po.status IN ('draft','sent')) AS open_pos,
            (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id AND po.status = 'cancelled') AS cancelled_pos,
            (SELECT COALESCE(SUM(poi.quantity * poi.unit_cost), 0)
             FROM purchase_orders po JOIN purchase_order_items poi ON poi.purchase_order_id = po.id
             WHERE po.supplier_id = s.id AND po.status = 'received') AS total_spend,
            (SELECT ROUND(AVG(GREATEST(TIMESTAMPDIFF(HOUR, po.created_at, g.received_at) / 24, 0)), 1)
             FROM purchase_orders po JOIN grn g ON g.purchase_order_id = po.id
             WHERE po.supplier_id = s.id AND po.status = 'received') AS avg_actual_lead_days,
            (SELECT COUNT(*)
             FROM purchase_orders po JOIN grn g ON g.purchase_order_id = po.id
             WHERE po.supplier_id = s.id AND po.status = 'received'
               AND TIMESTAMPDIFF(DAY, po.created_at, g.received_at) <= s.lead_time_days) AS on_time_pos
     FROM suppliers s
     ORDER BY total_spend DESC, s.name`
  );

  res.json(
    rows.map((r) => {
      const nonCancelled = Number(r.total_pos) - Number(r.cancelled_pos);
      const fulfillmentPct = nonCancelled > 0 ? +((Number(r.received_pos) / nonCancelled) * 100).toFixed(1) : null;
      const onTimePct = Number(r.received_pos) > 0 ? +((Number(r.on_time_pos) / Number(r.received_pos)) * 100).toFixed(1) : null;
      return {
        ...r,
        product_count: Number(r.product_count),
        stock_cost_value: +Number(r.stock_cost_value || 0).toFixed(2),
        total_pos: Number(r.total_pos),
        received_pos: Number(r.received_pos),
        open_pos: Number(r.open_pos),
        cancelled_pos: Number(r.cancelled_pos),
        total_spend: +Number(r.total_spend || 0).toFixed(2),
        avg_actual_lead_days: r.avg_actual_lead_days !== null ? Number(r.avg_actual_lead_days) : null,
        fulfillment_pct: fulfillmentPct,
        on_time_pct: onTimePct,
      };
    })
  );
}));

// Detailed scorecard for a single supplier
router.get('/:id/performance', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'supplier id');
  const [[supplier]] = await pool.query('SELECT * FROM suppliers WHERE id=?', [id]);
  if (!supplier) return res.status(404).json({ error: 'Supplier not found' });

  const [products] = await pool.query(
    `SELECT p.id, p.sku, p.name, p.category, p.cost_price, p.sell_price, p.reorder_level,
            COALESCE(SUM(CASE WHEN b.expiry_date IS NULL OR b.expiry_date >= CURDATE() THEN b.quantity_remaining ELSE 0 END), 0) AS sellable_stock,
            COALESCE((
              SELECT SUM(si.quantity) FROM sale_items si JOIN sales s ON s.id = si.sale_id
              WHERE si.product_id = p.id AND s.type = 'invoice' AND s.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
            ), 0) AS sold_30_days
     FROM products p LEFT JOIN stock_batches b ON b.product_id = p.id
     WHERE p.supplier_id = ? AND p.active = 1
     GROUP BY p.id ORDER BY p.name`,
    [id]
  );

  const [orders] = await pool.query(
    `SELECT po.id, po.status, po.notes, po.created_at, g.received_at,
            ROUND(GREATEST(TIMESTAMPDIFF(HOUR, po.created_at, g.received_at) / 24, 0), 1) AS actual_lead_days,
            COALESCE(SUM(poi.quantity * poi.unit_cost), 0) AS total_cost
     FROM purchase_orders po
     LEFT JOIN grn g ON g.purchase_order_id = po.id
     LEFT JOIN purchase_order_items poi ON poi.purchase_order_id = po.id
     WHERE po.supplier_id = ?
     GROUP BY po.id, g.received_at
     ORDER BY po.created_at DESC LIMIT 30`,
    [id]
  );

  res.json({ supplier, products, orders });
}));

router.post('/', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const { name, email = null, phone = null, lead_time_days = 7 } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Supplier name is required' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) return res.status(400).json({ error: 'Valid supplier email is required' });
  const lead = Number(lead_time_days);
  if (!Number.isInteger(lead) || lead < 0) return res.status(400).json({ error: 'lead_time_days must be a non-negative integer' });
  const [r] = await pool.query(
    'INSERT INTO suppliers (name, email, phone, lead_time_days) VALUES (?,?,?,?)',
    [String(name).trim(), email ? String(email).trim() : null, phone ? String(phone).trim() : null, lead]
  );
  res.status(201).json({ id: r.insertId });
}));

router.put('/:id', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'supplier id');
  const { name, email = null, phone = null, lead_time_days = 7 } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Supplier name is required' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) return res.status(400).json({ error: 'Valid supplier email is required' });
  const lead = Number(lead_time_days);
  if (!Number.isInteger(lead) || lead < 0) return res.status(400).json({ error: 'lead_time_days must be a non-negative integer' });
  const [r] = await pool.query(
    'UPDATE suppliers SET name=?, email=?, phone=?, lead_time_days=? WHERE id=?',
    [String(name).trim(), email ? String(email).trim() : null, phone ? String(phone).trim() : null, lead, id]
  );
  if (!r.affectedRows) return res.status(404).json({ error: 'Supplier not found' });
  res.json({ ok: true });
}));

module.exports = router;
