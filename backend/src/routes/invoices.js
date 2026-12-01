const router = require('express').Router();
const PDFDocument = require('pdfkit');
const pool = require('../db');
const company = require('../config/company');
const { auth } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

const fmtMoney = (n) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: '2-digit' }) : '—');

router.get('/:id.pdf', auth, asyncHandler(async (req, res) => {
  const saleId = parseId(req.params.id, 'invoice id');
  const [[s]] = await pool.query(
    `SELECT s.*, c.company_name, c.contact_person, c.phone, c.address, c.email, u.name AS created_by_name
     FROM sales s
     LEFT JOIN customers c ON c.id=s.customer_id
     LEFT JOIN users u ON u.id=s.created_by
     WHERE s.id=?`,
    [saleId]
  );
  if (!s) return res.status(404).json({ error: 'Not found' });

  const [items] = await pool.query(
    `SELECT p.name, p.sku, p.unit, p.standard_cert, b.batch_no, b.expiry_date, si.quantity AS qty, si.unit_price
     FROM sale_items si
     JOIN products p ON p.id=si.product_id
     LEFT JOIN stock_batches b ON b.id=si.batch_id
     WHERE si.sale_id=?
     ORDER BY si.id`,
    [s.id]
  );

  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.type('application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${s.invoice_no}.pdf"`);
  doc.pipe(res);

  const pageWidth = 595.28;
  const left = 40;
  const right = pageWidth - 40;
  const contentWidth = right - left;
  const isQuote = s.type === 'quotation';

  // Top Header Banner
  doc.rect(0, 0, pageWidth, 108).fill('#1c2733');
  doc.rect(0, 104, pageWidth, 4).fill('#d9480f');

  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(17).text(company.name, left, 24, { width: 320 });
  doc.fillColor('#cfd8e3').font('Helvetica').fontSize(9)
    .text(company.tagline, left, 45)
    .text(`${company.address}  |  ${company.phone}`, left, 58)
    .text(`${company.email}  |  ${company.taxId}`, left, 71);

  // Document Type & Number Badge
  doc.fillColor('#ffa94d').font('Helvetica-Bold').fontSize(20)
    .text(isQuote ? 'QUOTATION' : 'TAX INVOICE', right - 190, 22, { width: 190, align: 'right' });
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(12)
    .text(s.invoice_no, right - 190, 48, { width: 190, align: 'right' });

  const statusText = isQuote ? 'QUOTATION' : String(s.payment_status || 'unpaid').toUpperCase();
  const statusColor = isQuote ? '#1971c2' : s.payment_status === 'paid' ? '#2b8a3e' : s.payment_status === 'partial' ? '#d97706' : '#c92a2a';
  doc.roundedRect(right - 88, 68, 88, 19, 4).fill(statusColor);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5)
    .text(statusText, right - 88, 73, { width: 88, align: 'center' });

  // Bill To & Document Details Cards
  let y = 124;
  doc.roundedRect(left, y, 265, 86, 6).fillAndStroke('#f8f9fb', '#e3e8ee');
  doc.roundedRect(left + 275, y, contentWidth - 275, 86, 6).fillAndStroke('#f8f9fb', '#e3e8ee');

  doc.fillColor('#d9480f').font('Helvetica-Bold').fontSize(8.5).text('BILL TO', left + 12, y + 10);
  doc.fillColor('#1c2733').font('Helvetica-Bold').fontSize(10.5)
    .text(s.company_name || 'Walk-in Customer', left + 12, y + 24, { width: 242 });
  doc.fillColor('#495057').font('Helvetica').fontSize(8.8);
  let billY = y + 39;
  if (s.contact_person) { doc.text(`Attn: ${s.contact_person}`, left + 12, billY, { width: 242 }); billY += 12; }
  if (s.phone || s.email) { doc.text([s.phone, s.email].filter(Boolean).join(' · '), left + 12, billY, { width: 242 }); billY += 12; }
  if (s.address) { doc.text(s.address, left + 12, billY, { width: 242, height: 24 }); }

  const metaX = left + 287;
  doc.fillColor('#d9480f').font('Helvetica-Bold').fontSize(8.5).text('DOCUMENT DETAILS', metaX, y + 10);
  const metaRows = [
    ['Document No:', s.invoice_no],
    ['Issue Date:', fmtDate(s.created_at)],
    [isQuote ? 'Valid Until:' : 'Due Date:', fmtDate(s.due_date)],
    ['Payment Method:', isQuote ? 'Upon conversion' : String(s.payment_method || '').toUpperCase()],
    ['Prepared By:', s.created_by_name || 'Staff'],
  ];
  let my = y + 25;
  for (const [k, v] of metaRows) {
    doc.fillColor('#6b7785').font('Helvetica').fontSize(8.5).text(k, metaX, my, { width: 90 });
    doc.fillColor('#1c2733').font('Helvetica-Bold').fontSize(8.5).text(String(v), metaX + 92, my, { width: 136, align: 'right' });
    my += 12;
  }

  // Table Header
  y = 226;
  const drawTableHeader = (yPos) => {
    doc.rect(left, yPos, contentWidth, 24).fill('#1c2733');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5)
      .text('#', left + 8, yPos + 7, { width: 18 })
      .text('ITEM / CERTIFICATION', left + 28, yPos + 7, { width: 195 })
      .text('BATCH / EXP', left + 228, yPos + 7, { width: 92 })
      .text('QTY', left + 324, yPos + 7, { width: 42, align: 'right' })
      .text('UNIT PRICE', left + 372, yPos + 7, { width: 68, align: 'right' })
      .text('AMOUNT', left + 444, yPos + 7, { width: 64, align: 'right' });
    return yPos + 24;
  };

  y = drawTableHeader(y);

  items.forEach((item, idx) => {
    if (y > 690) {
      doc.addPage();
      y = drawTableHeader(40);
    }
    const rowH = 26;
    if (idx % 2 === 1) doc.rect(left, y, contentWidth, rowH).fill('#f8f9fb');
    doc.moveTo(left, y + rowH).lineTo(right, y + rowH).lineWidth(0.5).strokeColor('#e3e8ee').stroke();

    const lineTotal = Number(item.qty) * Number(item.unit_price);
    const title = `${item.name} (${item.sku})${item.standard_cert ? ` · ${item.standard_cert}` : ''}`;
    const batchText = item.batch_no
      ? `${item.batch_no}${item.expiry_date ? `\nExp ${String(item.expiry_date).slice(0, 10)}` : ''}`
      : 'Unallocated';

    doc.fillColor('#6b7785').font('Helvetica').fontSize(8.5).text(String(idx + 1), left + 8, y + 7, { width: 18 });
    doc.fillColor('#1c2733').font('Helvetica-Bold').fontSize(8.5).text(title, left + 28, y + 6, { width: 195, height: 18 });
    doc.fillColor('#495057').font('Helvetica').fontSize(7.8).text(batchText, left + 228, y + 5, { width: 92, height: 20 });
    doc.fillColor('#1c2733').font('Helvetica').fontSize(8.5)
      .text(`${item.qty} ${item.unit || ''}`.trim(), left + 324, y + 7, { width: 42, align: 'right' })
      .text(fmtMoney(item.unit_price), left + 372, y + 7, { width: 68, align: 'right' });
    doc.font('Helvetica-Bold').text(fmtMoney(lineTotal), left + 444, y + 7, { width: 64, align: 'right' });

    y += rowH;
  });

  if (y > 600) {
    doc.addPage();
    y = 40;
  }
  y += 14;

  // Left: Bank Transfer Details Box | Right: Totals Summary Box
  const paid = Number(s.paid_amount || 0);
  const balance = Math.max(0, Number(s.total) - paid);

  doc.roundedRect(left, y, 275, 96, 6).fillAndStroke('#f8f9fb', '#e3e8ee');
  doc.fillColor('#d9480f').font('Helvetica-Bold').fontSize(8.5).text('BANK TRANSFER / PAYMENT DETAILS', left + 12, y + 10);
  doc.fillColor('#1c2733').font('Helvetica').fontSize(8.4)
    .text(`Bank: ${company.bank.bankName}`, left + 12, y + 25, { width: 252 })
    .text(`Account Name: ${company.bank.accountName}`, left + 12, y + 38, { width: 252 })
    .text(`Account No: ${company.bank.accountNumber}`, left + 12, y + 51, { width: 252 })
    .text(`Branch: ${company.bank.branch}`, left + 12, y + 64, { width: 252 })
    .text(`SWIFT: ${company.bank.swift}  |  Ref: ${s.invoice_no}`, left + 12, y + 77, { width: 252 });

  const sumX = left + 290;
  const sumW = contentWidth - 290;
  doc.roundedRect(sumX, y, sumW, 96, 6).fillAndStroke('#ffffff', '#cdd5df');

  let sy = y + 12;
  const sumRow = (label, val, bold = false, color = '#1c2733') => {
    doc.fillColor('#6b7785').font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).text(label, sumX + 12, sy, { width: 100 });
    doc.fillColor(color).font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).text(val, sumX + 112, sy, { width: sumW - 124, align: 'right' });
    sy += 16;
  };
  sumRow('Subtotal', fmtMoney(s.subtotal));
  if (Number(s.discount) > 0) sumRow('Discount', `-${fmtMoney(s.discount)}`, false, '#c92a2a');
  sumRow('Net Total', fmtMoney(s.total), true);
  if (!isQuote) {
    sumRow('Amount Paid', fmtMoney(paid), false, '#2b8a3e');
    doc.rect(sumX + 8, sy - 2, sumW - 16, 22).fill('#1c2733');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5).text('Balance Due', sumX + 14, sy + 4, { width: 95 });
    doc.fillColor('#ffa94d').font('Helvetica-Bold').fontSize(10.5).text(fmtMoney(balance), sumX + 112, sy + 3, { width: sumW - 126, align: 'right' });
  }

  // Notes & Footer
  y += 110;
  if (s.discount_reason || s.notes) {
    doc.fillColor('#495057').font('Helvetica').fontSize(8.5);
    if (s.discount_reason) { doc.text(`Discount note: ${s.discount_reason}`, left, y); y += 12; }
    if (s.notes) { doc.text(`Order notes: ${s.notes}`, left, y); y += 12; }
  }

  const footerY = Math.max(y + 10, 760);
  doc.moveTo(left, footerY).lineTo(right, footerY).lineWidth(0.5).strokeColor('#e3e8ee').stroke();
  doc.fillColor('#6b7785').font('Helvetica').fontSize(8)
    .text(
      isQuote
        ? 'Quotation only — prices subject to stock availability; FEFO batch stock is allocated upon conversion to invoice.'
        : 'All safety equipment is supplied with batch/expiry traceability (FEFO). Please retain this invoice for inspection & warranty records.',
      left,
      footerY + 8,
      { width: contentWidth, align: 'center' }
    );

  doc.end();
}));

module.exports = router;
