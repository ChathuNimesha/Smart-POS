const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');

router.use(auth);

router.get('/', async (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const [rows] = await pool.query(
    'SELECT * FROM customers WHERE company_name LIKE ? OR contact_person LIKE ? OR email LIKE ? ORDER BY company_name LIMIT 200', [q, q, q]);
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM customers WHERE id=?', [req.params.id]);
  rows[0] ? res.json(rows[0]) : res.status(404).json({ error: 'Not found' });
});

router.post('/', role('admin', 'manager', 'cashier'), async (req, res) => {
  const c = req.body;
  if (!c.company_name) return res.status(400).json({ error: 'company_name required' });
  const consent = c.marketing_consent ? 1 : 0;
  const [r] = await pool.query(
    `INSERT INTO customers (company_name,contact_person,email,phone,address,credit_limit,credit_days,marketing_consent,consent_date)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [c.company_name, c.contact_person, c.email, c.phone, c.address, c.credit_limit || 0, c.credit_days || 0,
     consent, consent ? new Date() : null]);
  res.status(201).json({ id: r.insertId });
});

router.put('/:id', role('admin', 'manager', 'cashier'), async (req, res) => {
  const c = req.body;
  await pool.query(
    `UPDATE customers SET company_name=?,contact_person=?,email=?,phone=?,address=?,credit_limit=?,credit_days=? WHERE id=?`,
    [c.company_name, c.contact_person, c.email, c.phone, c.address, c.credit_limit || 0, c.credit_days || 0, req.params.id]);
  res.json({ ok: true });
});

// Record consent change (kept explicit so it can be audited)
router.post('/:id/consent', role('admin', 'manager', 'cashier'), async (req, res) => {
  const give = !!req.body.consent;
  await pool.query(
    'UPDATE customers SET marketing_consent=?, consent_date=?, unsubscribed_at=? WHERE id=?',
    [give ? 1 : 0, give ? new Date() : null, give ? null : new Date(), req.params.id]);
  res.json({ ok: true });
});

module.exports = router;
