const router = require('express').Router();
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

const ROLES = ['admin', 'manager', 'cashier', 'storekeeper', 'purchasing', 'finance'];

pool.query('ALTER TABLE users ADD COLUMN permissions TEXT NULL').catch(() => {});

router.use(auth, role('admin'));

router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    'SELECT id, name, email, role, active, permissions, created_at FROM users ORDER BY created_at ASC'
  );
  res.json(rows.map((r) => ({ ...r, permissions: r.permissions ? JSON.parse(r.permissions) : null })));
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'user id');
  const [[target]] = await pool.query('SELECT id, name, email, role, active FROM users WHERE id=?', [id]);
  if (!target) return res.status(404).json({ error: 'User not found' });

  const nextName = req.body.name !== undefined ? String(req.body.name).trim() : target.name;
  const nextEmail = req.body.email !== undefined ? String(req.body.email).trim().toLowerCase() : target.email;
  const nextRole = req.body.role !== undefined ? req.body.role : target.role;
  const nextActive = req.body.active !== undefined ? Boolean(req.body.active) : Boolean(target.active);
  const nextPermissions =
    req.body.permissions !== undefined
      ? Array.isArray(req.body.permissions)
        ? JSON.stringify(req.body.permissions.map(String))
        : null
      : undefined;

  if (!nextName) return res.status(400).json({ error: 'Name is required' });
  if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) return res.status(400).json({ error: 'Valid email is required' });
  if (!ROLES.includes(nextRole)) return res.status(400).json({ error: 'Invalid role' });
  if (id === req.user.id && (!nextActive || nextRole !== 'admin')) {
    return res.status(400).json({ error: 'You cannot deactivate or demote your own admin account' });
  }

  const [[dup]] = await pool.query('SELECT id FROM users WHERE email=? AND id<>?', [nextEmail, id]);
  if (dup) return res.status(409).json({ error: 'Email is already in use by another user' });

  if (nextPermissions !== undefined) {
    await pool.query('UPDATE users SET name=?, email=?, role=?, active=?, permissions=? WHERE id=?', [
      nextName,
      nextEmail,
      nextRole,
      nextActive ? 1 : 0,
      nextPermissions,
      id,
    ]);
  } else {
    await pool.query('UPDATE users SET name=?, email=?, role=?, active=? WHERE id=?', [
      nextName,
      nextEmail,
      nextRole,
      nextActive ? 1 : 0,
      id,
    ]);
  }
  res.json({ ok: true });
}));

router.post('/:id/reset-password', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'user id');
  const { password } = req.body;
  if (!password || String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  const [r] = await pool.query('UPDATE users SET password_hash=? WHERE id=?', [
    await bcrypt.hash(String(password), 10),
    id,
  ]);
  if (!r.affectedRows) return res.status(404).json({ error: 'User not found' });
  res.json({ ok: true });
}));

module.exports = router;

