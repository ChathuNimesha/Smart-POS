const router = require('express').Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { sendPasswordResetEmail } = require('../services/email');
const { asyncHandler } = require('../utils/http');

const ROLES = ['admin', 'manager', 'cashier', 'storekeeper', 'purchasing', 'finance'];

const hashResetCode = (email, code) =>
  crypto.createHash('sha256').update(`${String(email).trim().toLowerCase()}:${String(code).trim()}`).digest('hex');

// First user becomes admin (bootstrap); afterwards only admins can create users.
router.post('/register', asyncHandler(async (req, res, next) => {
  const [[{ c }]] = await pool.query('SELECT COUNT(*) c FROM users');
  if (c === 0) { req.first = true; return next(); }
  auth(req, res, () => role('admin')(req, res, next));
}), asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const userRole = req.first ? 'admin' : req.body.role;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!String(name || '').trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || !password || password.length < 8 || !ROLES.includes(userRole)) {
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
  res.json({
    token,
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      permissions: u.permissions ? JSON.parse(u.permissions) : null,
    },
  });
}));

router.get('/me', auth, asyncHandler(async (req, res) => {
  const [[u]] = await pool.query('SELECT id, name, email, role, active, permissions FROM users WHERE id=?', [req.user.id]);
  if (!u || !u.active) return res.status(401).json({ error: 'Account inactive or not found' });
  res.json({
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      permissions: u.permissions ? JSON.parse(u.permissions) : null,
    },
  });
}));

// Request a 6-digit password reset code (15-minute expiry)
router.post('/forgot-password', asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }

  const [[user]] = await pool.query('SELECT id, name, email, active FROM users WHERE email=?', [email]);
  let devCode;

  if (user && user.active) {
    const code = String(crypto.randomInt(100000, 1000000));
    const tokenHash = hashResetCode(email, code);
    await pool.query('UPDATE password_resets SET used_at=NOW() WHERE user_id=? AND used_at IS NULL', [user.id]);
    await pool.query(
      'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))',
      [user.id, tokenHash]
    );
    await sendPasswordResetEmail({ toEmail: user.email, name: user.name, code }).catch(() => {});
    if (!process.env.SMTP_HOST && process.env.NODE_ENV !== 'production') {
      devCode = code;
    }
  }

  res.json({
    ok: true,
    message: 'If an active account exists for this email, a 6-digit reset code has been sent.',
    ...(devCode ? { dev_code: devCode } : {}),
  });
}));

// Verify 6-digit code and set a new password
router.post('/reset-password', asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const code = String(req.body.code || '').trim();
  const newPassword = String(req.body.new_password || '');

  if (!email || !/^\d{6}$/.test(code) || newPassword.length < 8) {
    return res.status(400).json({ error: 'Email, 6-digit verification code, and password (8+ chars) are required' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[user]] = await conn.query('SELECT id, active FROM users WHERE email=? FOR UPDATE', [email]);
    if (!user || !user.active) {
      await conn.rollback();
      return res.status(400).json({ error: 'Invalid or expired verification code' });
    }

    const tokenHash = hashResetCode(email, code);
    const [[reset]] = await conn.query(
      `SELECT id FROM password_resets
       WHERE user_id=? AND token_hash=? AND used_at IS NULL AND expires_at > NOW()
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [user.id, tokenHash]
    );
    if (!reset) {
      await conn.rollback();
      return res.status(400).json({ error: 'Invalid or expired verification code' });
    }

    const hash = await bcrypt.hash(newPassword, 10);
    await conn.query('UPDATE users SET password_hash=? WHERE id=?', [hash, user.id]);
    await conn.query('UPDATE password_resets SET used_at=NOW() WHERE id=?', [reset.id]);
    await conn.commit();
    res.json({ ok: true, message: 'Password has been reset. You can now log in.' });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

module.exports = router;
