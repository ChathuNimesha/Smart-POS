const nodemailer = require('nodemailer');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const company = require('../config/company');

// With no SMTP_HOST configured, emails are generated and logged but not delivered (safe for development).
const transport = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: +process.env.SMTP_PORT || 587,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : nodemailer.createTransport({ jsonTransport: true });

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const unsubscribeLink = (customerId) => {
  const token = jwt.sign({ cid: customerId }, process.env.JWT_SECRET, { expiresIn: '365d' });
  return `${process.env.PUBLIC_URL || 'http://localhost:4000'}/api/public/unsubscribe?token=${token}`;
};

function wrapEmailHtml({ title, subtitle = '', bodyHtml, footerNote = '' }) {
  return `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#f4f6f8;padding:24px 12px;color:#1c2733;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e3e8ee;border-radius:10px;overflow:hidden;">
      <div style="background:#1c2733;padding:20px 24px;border-bottom:4px solid #d9480f;">
        <div style="color:#ffa94d;font-size:12px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">${esc(company.name)}</div>
        <h2 style="margin:6px 0 0;color:#ffffff;font-size:20px;">${esc(title)}</h2>
        ${subtitle ? `<div style="color:#cfd8e3;font-size:13px;margin-top:4px;">${esc(subtitle)}</div>` : ''}
      </div>
      <div style="padding:22px 24px;font-size:14px;line-height:1.6;color:#1c2733;">
        ${bodyHtml}
      </div>
      <div style="background:#f8f9fb;padding:14px 24px;border-top:1px solid #e3e8ee;font-size:12px;color:#6b7785;">
        <div><b>${esc(company.name)}</b> · ${esc(company.address)} · ${esc(company.phone)}</div>
        ${footerNote ? `<div style="margin-top:6px;">${footerNote}</div>` : ''}
      </div>
    </div>
  </div>`;
}

function buildDocumentEmail({ docNo, type, customerName, total, paidAmount = 0, dueDate = null, isReminder = false }) {
  const isQuote = type === 'quotation';
  const balance = Math.max(0, Number(total) - Number(paidAmount || 0));
  const label = isQuote ? 'Quotation' : 'Invoice';
  const dueStr = dueDate ? String(dueDate).slice(0, 10) : 'On receipt';

  const bankBlock = !isQuote
    ? `<div style="background:#f8f9fb;border:1px solid #e3e8ee;border-radius:8px;padding:12px 14px;margin-top:14px;font-size:13px;">
         <div style="font-weight:700;color:#d9480f;margin-bottom:4px;">Bank Transfer Details (Ref: ${esc(docNo)})</div>
         <div>Bank: <b>${esc(company.bank.bankName)}</b></div>
         <div>Account Name: ${esc(company.bank.accountName)}</div>
         <div>Account No: <b>${esc(company.bank.accountNumber)}</b> · ${esc(company.bank.branch)}</div>
       </div>`
    : '';

  const bodyHtml = `
    <p>Dear ${esc(customerName || 'Valued Customer')},</p>
    <p>${
      isReminder
        ? `This is a friendly reminder regarding outstanding balance on Invoice <b>${esc(docNo)}</b>.`
        : isQuote
          ? `Thank you for your enquiry. Please find your formal quotation summary below.`
          : `Thank you for your business. Your invoice <b>${esc(docNo)}</b> has been issued.`
    }</p>
    <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">
      <tr><td style="padding:8px;border-bottom:1px solid #e3e8ee;color:#6b7785;">${label} Number</td><td style="padding:8px;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700;">${esc(docNo)}</td></tr>
      <tr><td style="padding:8px;border-bottom:1px solid #e3e8ee;color:#6b7785;">Total Amount</td><td style="padding:8px;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700;">Rs ${Number(total).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>
      ${!isQuote ? `<tr><td style="padding:8px;border-bottom:1px solid #e3e8ee;color:#6b7785;">Balance Due</td><td style="padding:8px;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700;color:#d9480f;">Rs ${balance.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>` : ''}
      <tr><td style="padding:8px;color:#6b7785;">${isQuote ? 'Valid Until' : 'Due Date'}</td><td style="padding:8px;text-align:right;">${esc(dueStr)}</td></tr>
    </table>
    ${bankBlock}
    <p style="margin-top:16px;">If you have any questions, reply to this email or call ${esc(company.phone)}.</p>
  `;

  return wrapEmailHtml({
    title: isReminder ? `Payment Reminder — ${docNo}` : `${label} ${docNo}`,
    subtitle: company.tagline,
    bodyHtml,
  });
}

/** type: 'transactional' | 'promotional'. Promotional mail requires consent and no unsubscribe. */
async function sendEmail({ customerId, type, subject, html, saleId = null, campaignId = null }) {
  const [rows] = await pool.query('SELECT * FROM customers WHERE id=?', [customerId]);
  const c = rows[0];
  if (!c || !c.email) return { skipped: 'no email' };
  if (type === 'promotional' && (!c.marketing_consent || c.unsubscribed_at)) return { skipped: 'no consent' };

  const wrapped =
    type === 'promotional'
      ? wrapEmailHtml({
          title: subject,
          subtitle: company.tagline,
          bodyHtml: html,
          footerNote: `You are receiving this because you opted in to safety equipment updates. <a href="${unsubscribeLink(c.id)}" style="color:#d9480f;">Unsubscribe</a>`,
        })
      : html;

  const [log] = await pool.query(
    'INSERT INTO email_log (customer_id,campaign_id,sale_id,type,to_email,subject) VALUES (?,?,?,?,?,?)',
    [c.id, campaignId, saleId, type, c.email, subject]
  );
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM || `${company.name} <${company.email}>`,
      to: c.email,
      subject,
      html: wrapped,
    });
    await pool.query("UPDATE email_log SET status='sent', sent_at=NOW() WHERE id=?", [log.insertId]);
    return { sent: true };
  } catch (e) {
    await pool.query("UPDATE email_log SET status='failed', error=? WHERE id=?", [String(e.message), log.insertId]);
    return { error: e.message };
  }
}

async function sendPasswordResetEmail({ toEmail, name, code }) {
  const html = wrapEmailHtml({
    title: 'Password Reset Code',
    subtitle: 'Smart POS Account Security',
    bodyHtml: `
      <p>Hello ${esc(name || 'User')},</p>
      <p>Use the 6-digit verification code below to reset your Smart POS password. This code expires in <b>15 minutes</b>.</p>
      <div style="margin:18px 0;padding:14px;background:#f8f9fb;border:1px dashed #d9480f;border-radius:8px;text-align:center;font-size:26px;font-weight:700;letter-spacing:6px;color:#1c2733;">
        ${esc(code)}
      </div>
      <p style="color:#6b7785;font-size:13px;">If you did not request a password reset, you can safely ignore this email.</p>
    `,
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM || `${company.name} <${company.email}>`,
    to: toEmail,
    subject: 'Smart POS — Password Reset Verification Code',
    html,
  });
}

module.exports = { sendEmail, wrapEmailHtml, buildDocumentEmail, sendPasswordResetEmail };
