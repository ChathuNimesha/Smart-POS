const router = require('express').Router();
const pool = require('../db');

router.get('/', async (req, res) => {
  const configured = Boolean(process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME);
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected', configured });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      database: 'unreachable',
      configured,
      error: err.message,
    });
  }
});

module.exports = router;
