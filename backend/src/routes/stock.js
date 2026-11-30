const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');

router.use(auth);

// List batches (FEFO order)
router.get('/batches', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT b.*, p.name AS product_name, p.sku FROM stock_batches b JOIN products p ON p.id=b.product_id
     WHERE b.quantity_remaining>0 ${req.query.product_id ? 'AND b.product_id=?' : ''}
     ORDER BY b.expiry_date IS NULL, b.expiry_date, b.received_at`,
    req.query.product_id ? [req.query.product_id] : []);
  res.json(rows);
});

// Receive goods (GRN): body { purchase_order_id?, items:[{product_id,batch_no,quantity,expiry_date?,inspection_due_date?,serial_no?}] }
router.post('/grn', role('admin', 'manager', 'storekeeper'), async (req, res) => {
  const { purchase_order_id, items } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'items required' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [g] = await conn.query('INSERT INTO grn (purchase_order_id,received_by) VALUES (?,?)',
      [purchase_order_id || null, req.user.id]);
    for (const i of items) {
      if (!i.product_id || !i.batch_no || !(i.quantity > 0)) throw new Error('Invalid item');
      const [b] = await conn.query(
        `INSERT INTO stock_batches (product_id,grn_id,batch_no,serial_no,quantity_received,quantity_remaining,expiry_date,inspection_due_date)
         VALUES (?,?,?,?,?,?,?,?)`,
        [i.product_id, g.insertId, i.batch_no, i.serial_no || null, i.quantity, i.quantity, i.expiry_date || null, i.inspection_due_date || null]);
      await conn.query(
        `INSERT INTO stock_movements (product_id,batch_id,type,quantity,reason,user_id) VALUES (?,?,'grn',?,?,?)`,
        [i.product_id, b.insertId, i.quantity, `GRN ${g.insertId}`, req.user.id]);
    }
    if (purchase_order_id) await conn.query("UPDATE purchase_orders SET status='received' WHERE id=?", [purchase_order_id]);
    await conn.commit();
    res.status(201).json({ grn_id: g.insertId });
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally { conn.release(); }
});

// Manual adjustment with mandatory reason (raises a review alert)
router.post('/adjust', role('admin', 'manager', 'storekeeper'), async (req, res) => {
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
      [b.product_id, batch_id, change, reason, req.user.id]);
    await conn.query(`INSERT INTO alerts (type,product_id,batch_id,message) VALUES ('review',?,?,?)`,
      [b.product_id, batch_id, `Stock adjustment ${change} on batch ${b.batch_no}: ${reason}`]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) { await conn.rollback(); res.status(400).json({ error: e.message }); }
  finally { conn.release(); }
});

module.exports = router;
