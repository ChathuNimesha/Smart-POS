const pool = require('../db');
const { sendEmail } = require('./email');

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const productTable = (rows, pct) => `
  <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">
    <thead>
      <tr style="background:#f8f9fb;border-bottom:2px solid #e3e8ee;">
        <th style="text-align:left;padding:8px;">Product</th>
        <th style="text-align:right;padding:8px;">Standard Price</th>
        <th style="text-align:right;padding:8px;color:#d9480f;">Offer (${pct}% Off)</th>
      </tr>
    </thead>
    <tbody>
      ${rows.map((r) => {
        const price = Number(r.sell_price || 0);
        const offer = price * (1 - pct / 100);
        return `<tr>
          <td style="padding:8px;border-bottom:1px solid #e3e8ee;"><b>${esc(r.name)}</b></td>
          <td style="padding:8px;border-bottom:1px solid #e3e8ee;text-align:right;color:#6b7785;text-decoration:line-through;">Rs ${price.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          <td style="padding:8px;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700;color:#2b8a3e;">Rs ${offer.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>`;
      }).join('')}
    </tbody>
  </table>`;

/** Build campaign content from a rule. Returns null when there is nothing worth sending. */
async function buildContent(rule) {
  const params = typeof rule.params === 'string' ? JSON.parse(rule.params) : rule.params || {};
  const pct = Number(params.discount_pct ?? 15);
  const productIds = params.product_ids ?? [];
  if (!Array.isArray(productIds) || productIds.some((id) => !Number.isInteger(id) || id < 1))
    throw new Error('Invalid product selection in promotion rule');
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100)
    throw new Error('Invalid discount percentage in promotion rule');
  const productFilter = productIds.length ? `AND p.id IN (${productIds.map(() => '?').join(',')})` : '';
  if (rule.trigger_type === 'near_expiry') {
    const daysToExpiry = Math.max(1, Number(params.days_to_expiry || 60));
    const [rows] = await pool.query(
      `SELECT p.name, p.sell_price, MIN(b.expiry_date) expiry FROM stock_batches b JOIN products p ON p.id=b.product_id
       WHERE p.active=1 AND b.quantity_remaining>0 AND b.expiry_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL ? DAY)
       ${productFilter} GROUP BY p.id LIMIT 20`, [daysToExpiry, ...productIds]);
    if (!rows.length) return null;
    return {
      subject: `${pct}% Off Certified Safety Stock — Limited Batch Availability`,
      html: `<p>Dear Safety Partner,</p><p>Take advantage of <b>${pct}% savings</b> on fresh, certified safety stock available for immediate dispatch:</p>${productTable(rows, pct)}<p>Reply to reserve quantities or request an official quotation.</p>`,
    };
  }
  if (rule.trigger_type === 'slow_moving') {
    const [rows] = await pool.query(
      `SELECT p.name, p.sell_price FROM products p JOIN stock_batches b ON b.product_id=p.id AND b.quantity_remaining>0
       WHERE p.active=1 AND (b.expiry_date IS NULL OR b.expiry_date >= CURDATE())
       AND NOT EXISTS (SELECT 1 FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE si.product_id=p.id AND s.type='invoice' AND s.created_at>=DATE_SUB(NOW(),INTERVAL 90 DAY))
       ${productFilter} GROUP BY p.id LIMIT 20`, productIds);
    if (!rows.length) return null;
    return {
      subject: `Special B2B Pricing: ${pct}% Off Selected PPE & Signage`,
      html: `<p>Dear Safety Partner,</p><p>We are offering special <b>${pct}% discount</b> pricing on in-stock industrial safety lines:</p>${productTable(rows, pct)}<p>Contact our sales team for bulk quotes and fast delivery.</p>`,
    };
  }
  if (rule.trigger_type === 'repeat_reminder')
    return {
      subject: 'Safety Stock & Inspection Check-In',
      html: '<p>Dear Safety Partner,</p><p>It has been a while since your last safety equipment order. We recommend reviewing expiry and statutory inspection due dates across your fire extinguishers, respirators, harnesses, and first-aid kits.</p><p>Reply anytime to request a tailored restock quotation.</p>',
    };
  return null;
}

async function recipients(rule) {
  const base = `SELECT c.id FROM customers c WHERE c.email IS NOT NULL AND c.marketing_consent=1 AND c.unsubscribed_at IS NULL`;
  if (rule && rule.trigger_type === 'repeat_reminder') {
    const params = typeof rule.params === 'string' ? JSON.parse(rule.params) : rule.params || {};
    const days = Math.max(1, Number(params.days || 90));
    const [r] = await pool.query(`${base} AND EXISTS (SELECT 1 FROM sales s WHERE s.customer_id=c.id AND s.type='invoice')
      AND (SELECT MAX(s.created_at) FROM sales s WHERE s.customer_id=c.id AND s.type='invoice') < DATE_SUB(NOW(), INTERVAL ? DAY)`, [days]);
    return r;
  }
  return (await pool.query(base))[0];
}

async function createCampaign(rule) {
  const content = await buildContent(rule);
  if (!content) return null;
  const [dup] = await pool.query("SELECT id FROM email_campaigns WHERE rule_id=? AND status IN ('draft','pending_approval')", [rule.id]);
  if (dup.length) return null;
  const [r] = await pool.query(
    "INSERT INTO email_campaigns (rule_id,subject,body_html,status) VALUES (?,?,?,'pending_approval')", [rule.id, content.subject, content.html]);
  return r.insertId;
}

async function sendCampaign(campaignId, approvedBy = null) {
  const [[c]] = await pool.query('SELECT * FROM email_campaigns WHERE id=?', [campaignId]);
  if (!c || !['pending_approval', 'draft', 'approved'].includes(c.status)) throw new Error('Campaign not sendable');
  let rule = null;
  if (c.rule_id) [[rule]] = await pool.query('SELECT * FROM promotion_rules WHERE id=?', [c.rule_id]);
  const list = await recipients(rule);
  let sent = 0, skipped = 0;
  for (const r of list) {
    const res = await sendEmail({ customerId: r.id, type: 'promotional', subject: c.subject, html: c.body_html, campaignId });
    res.sent ? sent++ : skipped++;
  }
  await pool.query("UPDATE email_campaigns SET status='sent', approved_by=? WHERE id=?", [approvedBy, campaignId]);
  return { sent, skipped };
}

module.exports = { createCampaign, sendCampaign, recipients };
