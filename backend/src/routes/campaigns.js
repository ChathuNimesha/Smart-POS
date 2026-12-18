const router = require('express').Router();
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { complete, detectProvider } = require('../services/llm');
const { buildSnapshot } = require('../services/snapshot');
const { sendEmail } = require('../services/email');

router.use(auth, role('admin', 'manager'));

router.get('/context', async (_req, res) => {
  try {
    const [customers] = await pool.query(
      'SELECT id, name, email, phone, marketing_consent, unsubscribed_at FROM customers ORDER BY name'
    );
    const [promotions] = await pool.query(
      'SELECT id, title, discount_pct, start_date, end_date, active FROM promotions ORDER BY id DESC LIMIT 20'
    );
    res.json({ customers, promotions });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/logs', async (_req, res) => {
  try {
    const [logs] = await pool.query(
      `SELECT l.id, l.to_email, l.subject, l.type, l.status, l.sent_at, l.error, c.name AS customer_name
       FROM email_log l
       LEFT JOIN customers c ON c.id = l.customer_id
       ORDER BY l.id DESC
       LIMIT 50`
    );
    res.json(logs);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/generate', async (req, res) => {
  const type = String(req.body.type || 'promotion');
  const hint = String(req.body.hint || '').trim().slice(0, 300);

  try {
    const snapshot = await buildSnapshot();

    if (detectProvider() === 'local') {
      const subject =
        type === 'reminder'
          ? 'Friendly Reminder: Safety Equipment Inspection & Reorder'
          : 'Special Safety Equipment Promotion — Limited Time Offer';
      const body =
        type === 'reminder'
          ? 'Dear Valued Customer,\n\nThis is a friendly reminder to check your safety equipment stock and upcoming inspection schedules. Reply to this email or visit us to reorder.\n\nBest regards,\nSafety Equipment POS Team'
          : 'Dear Valued Customer,\n\nTake advantage of our latest safety equipment promotions! Contact us today to place your order while stocks last.\n\nBest regards,\nSafety Equipment POS Team';
      return res.json({ subject, body });
    }

    const system = `You are a marketing & customer-success copywriter for a safety-equipment supplier.
Use ONLY facts from the provided business JSON snapshot (products, promotions, stock). Never invent discounts or prices not in the data.
Return valid JSON ONLY in this exact format: {"subject":"...","body":"..."}
Keep the body concise (3-5 short sentences), professional, and ready to send as an email.`;

    const user = `CAMPAIGN TYPE: ${type}
EXTRA INSTRUCTIONS: ${hint || 'None'}
BUSINESS DATA:
${JSON.stringify(snapshot)}`;

    const raw = await complete({ system, user, max_tokens: 500 });
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (parsed.subject && parsed.body) {
        return res.json({ subject: String(parsed.subject), body: String(parsed.body) });
      }
    }
    res.json({
      subject: type === 'reminder' ? 'Safety Equipment Reminder' : 'Safety Equipment Promotion',
      body: raw,
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

router.post('/send', async (req, res) => {
  const customerIds = Array.isArray(req.body.customerIds) ? req.body.customerIds : [];
  const type = req.body.type === 'transactional' ? 'transactional' : 'promotional';
  const subject = String(req.body.subject || '').trim().slice(0, 200);
  const body = String(req.body.body || '').trim();

  if (!customerIds.length) return res.status(400).json({ error: 'Select at least one customer' });
  if (!subject || !body) return res.status(400).json({ error: 'Subject and message body are required' });

  const esc = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = body
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br/>')}</p>`)
    .join('');

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const results = [];

  for (const cid of customerIds) {
    const r = await sendEmail({ customerId: cid, type, subject, html });
    if (r.sent) sent++;
    else if (r.skipped) skipped++;
    else failed++;
    results.push({ customerId: cid, ...r });
  }

  res.json({ sent, skipped, failed, results });
});

module.exports = router;
