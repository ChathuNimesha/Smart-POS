const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');

const ROLES = ['admin', 'manager', 'cashier', 'storekeeper'];

// First user becomes admin (bootstrap); afterwards only admins can create users.
router.post('/register', asyncHandler(async (req, res, next) => {
  const [[{ c }]] = await pool.query('SELECT COUNT(*) c FROM users');
  if (c === 0) { req.first = true; return next(); }
  auth(req, res, () => role('admin')(req, res, next));
}), asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const userRole = req.first ? 'admin' : req.body.role;
  if (!name || !email || !password || password.length < 8 || !ROLES.includes(userRole)) {
    return res.status(400).json({ error: 'name, email, password (8+ chars) and valid role required' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const [r] = await pool.query(
      'INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
      [String(name).trim(), String(email).trim().toLowerCase(), hash, userRole]
    );
    res.status(201).json({ id: r.insertId, role: userRole });
  } catch (e) {
    res.status(e.code === 'ER_DUP_ENTRY' ? 409 : 500).json({ error: 'Could not create user' });
  }
}));

router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const [rows] = await pool.query('SELECT * FROM users WHERE email=? AND active=1', [normalizedEmail]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(password || '', u.password_hash))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const token = jwt.sign({ id: u.id, role: u.role, name: u.name }, process.env.JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, user: { id: u.id, name: u.name, email: u.email, role: u.role } });
}));

router.get('/me', auth, asyncHandler(async (req, res) => {
  const [[u]] = await pool.query('SELECT id, name, email, role, active FROM users WHERE id=?', [req.user.id]);
  if (!u || !u.active) return res.status(401).json({ error: 'Account inactive or not found' });
  res.json({ user: { id: u.id, name: u.name, email: u.email, role: u.role } });
}));

module.exports = router;
