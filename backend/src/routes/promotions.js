const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { createCampaign, sendCampaign, recipients } = require('../services/promotions');
const { complete, detectProvider } = require('../services/llm');
const { buildSnapshot } = require('../services/snapshot');
const { draftCampaignLocally } = require('../services/localAi');
const { asyncHandler, parseId, sanitizeEmailHtml } = require('../utils/http');

router.use(auth, role('admin', 'manager'));

router.get('/rules', asyncHandler(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM promotion_rules ORDER BY id');
  res.json(rows);
}));

router.post('/rules', asyncHandler(async (req, res) => {
  const { name, trigger_type, params = {}, requires_approval = true } = req.body;
  if (!name || !['near_expiry', 'slow_moving', 'repeat_reminder', 'new_product', 'manual'].includes(trigger_type)) {
    return res.status(400).json({ error: 'Valid name and trigger_type required' });
  }
  const [r] = await pool.query(
    'INSERT INTO promotion_rules (name,trigger_type,params,requires_approval) VALUES (?,?,?,?)',
    [String(name).trim(), trigger_type, JSON.stringify(params), requires_approval ? 1 : 0]
  );
  res.status(201).json({ id: r.insertId });
}));

router.put('/rules/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'rule id');
  const [[rule]] = await pool.query('SELECT * FROM promotion_rules WHERE id=?', [id]);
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
    if (!Array.isArray(productIds) || productIds.some((pid) => !Number.isInteger(pid) || pid < 1) || productIds.length > 200)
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
    [active ? 1 : 0, requiresApproval ? 1 : 0, JSON.stringify(params), id]);
  res.json({ ok: true });
}));

router.post('/rules/:id/run', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'rule id');
  const [[rule]] = await pool.query('SELECT * FROM promotion_rules WHERE id=?', [id]);
  if (!rule) return res.status(404).json({ error: 'Rule not found' });
  const campaignId = await createCampaign(rule);
  res.json(campaignId ? { campaign_id: campaignId } : { message: 'Nothing to send, or a campaign is already waiting for approval' });
}));

router.get('/campaigns', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT c.*, u.name AS approved_by_name,
            (SELECT COUNT(*) FROM email_log l WHERE l.campaign_id=c.id AND l.status='sent') sent_count,
            (SELECT COUNT(*) FROM email_log l WHERE l.campaign_id=c.id AND l.status='failed') failed_count
     FROM email_campaigns c LEFT JOIN users u ON u.id=c.approved_by
     ORDER BY c.created_at DESC LIMIT 50`
  );
  res.json(rows);
}));

// Manual campaign draft
router.post('/campaigns', asyncHandler(async (req, res) => {
  const subject = String(req.body.subject || '').trim();
  const bodyHtml = sanitizeEmailHtml(req.body.body_html || '');
  if (!subject || !bodyHtml.trim()) return res.status(400).json({ error: 'subject and body_html are required' });
  const [r] = await pool.query(
    "INSERT INTO email_campaigns (subject,body_html,status,drafted_by_ai) VALUES (?,?, 'pending_approval', 0)",
    [subject, bodyHtml]
  );
  res.status(201).json({ campaign_id: r.insertId });
}));

// Edit a draft/pending campaign before approving
router.put('/campaigns/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'campaign id');
  const [[c]] = await pool.query('SELECT * FROM email_campaigns WHERE id=?', [id]);
  if (!c) return res.status(404).json({ error: 'Campaign not found' });
  if (!['draft', 'pending_approval'].includes(c.status)) {
    return res.status(409).json({ error: 'Only draft or pending campaigns can be edited' });
  }
  const subject = String(req.body.subject || c.subject || '').trim();
  const bodyHtml = sanitizeEmailHtml(req.body.body_html !== undefined ? req.body.body_html : c.body_html);
  if (!subject || !bodyHtml.trim()) return res.status(400).json({ error: 'subject and body_html are required' });
  await pool.query('UPDATE email_campaigns SET subject=?, body_html=? WHERE id=?', [subject, bodyHtml, id]);
  res.json({ ok: true });
}));

// A person approves; only then are emails sent (consented customers only)
router.post('/campaigns/:id/approve', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'campaign id');
  try { res.json(await sendCampaign(id, req.user.id)); }
  catch (e) { res.status(400).json({ error: e.message }); }
}));

router.post('/campaigns/:id/cancel', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'campaign id');
  await pool.query("UPDATE email_campaigns SET status='cancelled' WHERE id=? AND status<>'sent'", [id]);
  res.json({ ok: true });
}));

router.get('/recipients-count', asyncHandler(async (req, res) => {
  res.json({ count: (await recipients(null)).length });
}));

// AI drafts a campaign from live data; it is saved as pending_approval, never sent automatically
router.post('/campaigns/ai-draft', asyncHandler(async (req, res) => {
  try {
    const d = await buildSnapshot();
    let j;
    if (detectProvider() === 'local') {
      j = draftCampaignLocally(req.body.goal, d);
    } else {
      const text = await complete({
        system: 'You write short, professional B2B promotional emails for a safety-equipment supplier. Use ONLY the data given; do not invent products, prices or discounts that are not in it. Reply with JSON only: {"subject":"...","html":"..."}. html uses only <p>, <ul>, <li>, <b>.',
        user: `Goal: ${req.body.goal || 'Promote items that need to move'}\nDATA: ${JSON.stringify({ expiring: d.batches_expiring_90_days, slow: d.slow_moving_no_sales_90_days })}`,
      });
      const cleaned = text.replace(/```json|```/g, '').trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      j = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
    }
    const [r] = await pool.query(
      "INSERT INTO email_campaigns (subject,body_html,status,drafted_by_ai) VALUES (?,?, 'pending_approval', 1)",
      [String(j.subject || 'Safety Stock Offer').slice(0, 200), sanitizeEmailHtml(j.html)]
    );
    res.status(201).json({ campaign_id: r.insertId });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
}));

// Email templates (FR15)
router.get('/templates', asyncHandler(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM email_templates ORDER BY id DESC');
  res.json(rows);
}));

router.post('/templates', asyncHandler(async (req, res) => {
  const { name, type = 'promotional', subject, body_html } = req.body;
  if (!name || !subject || !body_html || !['transactional', 'promotional'].includes(type)) {
    return res.status(400).json({ error: 'name, type, subject and body_html required' });
  }
  const [r] = await pool.query(
    'INSERT INTO email_templates (name,type,subject,body_html) VALUES (?,?,?,?)',
    [String(name).trim(), type, String(subject).trim(), sanitizeEmailHtml(body_html)]
  );
  res.status(201).json({ id: r.insertId });
}));

router.put('/templates/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'template id');
  const { name, type = 'promotional', subject, body_html } = req.body;
  if (!name || !subject || !body_html || !['transactional', 'promotional'].includes(type)) {
    return res.status(400).json({ error: 'name, type, subject and body_html required' });
  }
  const [r] = await pool.query(
    'UPDATE email_templates SET name=?, type=?, subject=?, body_html=? WHERE id=?',
    [String(name).trim(), type, String(subject).trim(), sanitizeEmailHtml(body_html), id]
  );
  if (!r.affectedRows) return res.status(404).json({ error: 'Template not found' });
  res.json({ ok: true });
}));

// Email delivery log (FR15)
router.get('/email-log', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT l.*, c.company_name, s.invoice_no
     FROM email_log l
     LEFT JOIN customers c ON c.id = l.customer_id
     LEFT JOIN sales s ON s.id = l.sale_id
     ORDER BY l.id DESC LIMIT 100`
  );
  res.json(rows);
}));

module.exports = router;
