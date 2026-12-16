const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');
const { DEFAULT_TEMPLATE, validateTemplate } = require('../services/invoiceTemplate');

router.use(auth, role('admin', 'finance'));

router.get('/', asyncHandler(async (req, res) => {
  const [[saved]] = await pool.query('SELECT template, updated_at FROM invoice_templates WHERE id=1');
  res.json({
    template: saved ? (typeof saved.template === 'string' ? JSON.parse(saved.template) : saved.template) : DEFAULT_TEMPLATE,
    updated_at: saved?.updated_at || null,
  });
}));

router.put('/', asyncHandler(async (req, res) => {
  let template;
  try {
    template = validateTemplate(req.body.template);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  await pool.query(
    `INSERT INTO invoice_templates (id, template, updated_by)
     VALUES (1, ?, ?)
     ON DUPLICATE KEY UPDATE template=VALUES(template), updated_by=VALUES(updated_by), updated_at=CURRENT_TIMESTAMP`,
    [JSON.stringify(template), req.user.id]
  );
  res.json({ ok: true, template });
}));

router.post('/reset', asyncHandler(async (req, res) => {
  await pool.query('DELETE FROM invoice_templates WHERE id=1');
  res.json({ ok: true, template: DEFAULT_TEMPLATE });
}));

module.exports = router;
