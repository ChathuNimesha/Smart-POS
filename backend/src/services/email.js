const nodemailer = require('nodemailer');
const jwt = require('jsonwebtoken');
const pool = require('../db');

// With no SMTP_HOST configured, emails are generated but not sent (safe for development).
const transport = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST, port: +process.env.SMTP_PORT || 587,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
  : nodemailer.createTransport({ jsonTransport: true });

const unsubscribeLink = (customerId) => {
  const token = jwt.sign({ cid: customerId }, process.env.JWT_SECRET, { expiresIn: '365d' });
  return `${process.env.PUBLIC_URL || 'http://localhost:4000'}/api/public/unsubscribe?token=${token}`;
};

/** type: 'transactional' | 'promotional'. Promotional mail requires consent and no unsubscribe. */
async function sendEmail({ customerId, type, subject, html, saleId = null, campaignId = null }) {
  const [rows] = await pool.query('SELECT * FROM customers WHERE id=?', [customerId]);
  const c = rows[0];
  if (!c || !c.email) return { skipped: 'no email' };
  if (type === 'promotional' && (!c.marketing_consent || c.unsubscribed_at)) return { skipped: 'no consent' };

  const footer = type === 'promotional'
    ? `<hr><p style="font-size:12px">Don't want these emails? <a href="${unsubscribeLink(c.id)}">Unsubscribe</a></p>` : '';
  const [log] = await pool.query(
    'INSERT INTO email_log (customer_id,campaign_id,sale_id,type,to_email,subject) VALUES (?,?,?,?,?,?)',
    [c.id, campaignId, saleId, type, c.email, subject]);
  try {
    await transport.sendMail({ from: process.env.MAIL_FROM, to: c.email, subject, html: html + footer });
    await pool.query("UPDATE email_log SET status='sent', sent_at=NOW() WHERE id=?", [log.insertId]);
    return { sent: true };
  } catch (e) {
    await pool.query("UPDATE email_log SET status='failed', error=? WHERE id=?", [String(e.message), log.insertId]);
    return { error: e.message };
  }
}

module.exports = { sendEmail };
