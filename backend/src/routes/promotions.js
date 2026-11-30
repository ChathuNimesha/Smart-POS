const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { createCampaign, sendCampaign, recipients } = require('../services/promotions');
const { complete } = require('../services/llm');
const { buildSnapshot } = require('../services/snapshot');

router.use(auth, role('admin', 'manager'));

router.get('/rules', async (req, res) => res.json((await pool.query('SELECT * FROM promotion_rules ORDER BY id'))[0]));

router.post('/rules', async (req, res) => {
  const { name, trigger_type, params = {}, requires_approval = true } = req.body;
  const [r] = await pool.query('INSERT INTO promotion_rules (name,trigger_type,params,requires_approval) VALUES (?,?,?,?)',
    [name, trigger_type, JSON.stringify(params), requires_approval ? 1 : 0]);
  res.status(201).json({ id: r.insertId });
});

router.put('/rules/:id', async (req, res) => {
  const [[rule]] = await pool.query('SELECT * FROM promotion_rules WHERE id=?', [req.params.id]);
  if (!rule) return res.status(404).json({ error: 'Rule not found' });

  let params;
  try { params = req.body.params === undefined ? (typeof rule.params === 'string' ? JSON.parse(rule.params) : rule.params || {}) : req.body.params; }
  catch { return res.status(400).json({ error: 'Invalid rule parameters' }); }
  if (!params || typeof params !== 'object' || Array.isArray(params))
    return res.status(400).json({ error: 'Rule parameters must be an object' });

  if (['near_expiry', 'slow_moving'].includes(rule.trigger_type)) {
    const discountPct = params.discount_pct === undefined ? 15 : Number(params.discount_pct);
    if (!Number.isFinite(discountPct) || discountPct <= 0 || discountPct > 100)
      return res.status(400).json({ error: 'Discount percentage must be greater than 0 and no more than 100' });
    const productIds = params.product_ids === undefined ? [] : params.product_ids;
    if (!Array.isArray(productIds) || productIds.some((id) => !Number.isInteger(id) || id < 1) || productIds.length > 200)
      return res.status(400).json({ error: 'Select valid products for the promotion' });
    const selectedIds = [...new Set(productIds)];
    if (selectedIds.length) {
      const placeholders = selectedIds.map(() => '?').join(',');
      const [products] = await pool.query(`SELECT id FROM products WHERE active=1 AND id IN (${placeholders})`, selectedIds);
      if (products.length !== selectedIds.length)
        return res.status(400).json({ error: 'One or more selected products are unavailable' });
    }
    params = { ...params, discount_pct: discountPct, product_ids: selectedIds };
  }

  const active = typeof req.body.active === 'boolean' ? req.body.active : Boolean(rule.active);
  const requiresApproval = typeof req.body.requires_approval === 'boolean'
    ? req.body.requires_approval : Boolean(rule.requires_approval);
  await pool.query('UPDATE promotion_rules SET active=?, requires_approval=?, params=? WHERE id=?',
    [active ? 1 : 0, requiresApproval ? 1 : 0, JSON.stringify(params), req.params.id]);
  res.json({ ok: true });
});

router.post('/rules/:id/run', async (req, res) => {
  const [[rule]] = await pool.query('SELECT * FROM promotion_rules WHERE id=?', [req.params.id]);
  if (!rule) return res.status(404).json({ error: 'Rule not found' });
  const id = await createCampaign(rule);
  res.json(id ? { campaign_id: id } : { message: 'Nothing to send, or a campaign is already waiting for approval' });
});

router.get('/campaigns', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT c.*, (SELECT COUNT(*) FROM email_log l WHERE l.campaign_id=c.id AND l.status='sent') sent_count
     FROM email_campaigns c ORDER BY c.created_at DESC LIMIT 50`);
  res.json(rows);
});

// A person approves; only then are emails sent (consented customers only)
router.post('/campaigns/:id/approve', async (req, res) => {
  try { res.json(await sendCampaign(req.params.id, req.user.id)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/campaigns/:id/cancel', async (req, res) => {
  await pool.query("UPDATE email_campaigns SET status='cancelled' WHERE id=? AND status<>'sent'", [req.params.id]);
  res.json({ ok: true });
});

router.get('/recipients-count', async (req, res) => res.json({ count: (await recipients(null)).length }));

// AI drafts a campaign from live data; it is saved as pending_approval, never sent automatically
router.post('/campaigns/ai-draft', async (req, res) => {
  try {
    const d = await buildSnapshot();
    const text = await complete({
      system: 'You write short, professional B2B promotional emails for a safety-equipment supplier. Use ONLY the data given; do not invent products, prices or discounts that are not in it. Reply with JSON only: {"subject":"...","html":"..."}. html uses only <p>, <ul>, <li>, <b>.',
      user: `Goal: ${req.body.goal || 'Promote items that need to move'}\nDATA: ${JSON.stringify({ expiring: d.batches_expiring_90_days, slow: d.slow_moving_no_sales_90_days })}`,
    });
    const j = JSON.parse(text.replace(/```json|```/g, '').trim());
    const [r] = await pool.query(
      "INSERT INTO email_campaigns (subject,body_html,status,drafted_by_ai) VALUES (?,?, 'pending_approval', 1)", [j.subject, j.html]);
    res.status(201).json({ campaign_id: r.insertId });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

module.exports = router;
