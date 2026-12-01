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

router.post('/', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const { name, email = null, phone = null, lead_time_days = 7 } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Supplier name is required' });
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

