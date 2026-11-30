const router = require('express').Router();
const jwt = require('jsonwebtoken');
const pool = require('../db');

router.get('/unsubscribe', async (req, res) => {
  try {
    const { cid } = jwt.verify(req.query.token, process.env.JWT_SECRET);
    await pool.query('UPDATE customers SET marketing_consent=0, unsubscribed_at=NOW() WHERE id=?', [cid]);
    res.send('<p>You have been unsubscribed from promotional emails.</p>');
  } catch { res.status(400).send('Invalid or expired link.'); }
});

module.exports = router;
