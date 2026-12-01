const router = require('express').Router();
const PDFDocument = require('pdfkit');
const pool = require('../db');
const { auth } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

router.get('/:id.pdf', auth, asyncHandler(async (req, res) => {
  const saleId = parseId(req.params.id, 'invoice id');
  const [[s]] = await pool.query(
    `SELECT s.*, c.company_name, c.contact_person, c.phone, c.address, c.email
     FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.id=?`,
    [saleId]
  );
  if (!s) return res.status(404).json({ error: 'Not found' });
  const [items] = await pool.query(
    `SELECT p.name, p.sku, b.batch_no, si.quantity AS qty, si.unit_price
     FROM sale_items si
     JOIN products p ON p.id=si.product_id
     LEFT JOIN stock_batches b ON b.id=si.batch_id
     WHERE si.sale_id=?
     ORDER BY si.id`,
    [s.id]
  );

  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  res.type('application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${s.invoice_no}.pdf"`);
  doc.pipe(res);

  const title = s.type === 'quotation' ? 'QUOTATION' : 'INVOICE';
  doc.fontSize(20).text(title, { align: 'right' });
  doc.fontSize(10)
    .text(`No: ${s.invoice_no}`, { align: 'right' })
    .text(`Date: ${new Date(s.created_at).toLocaleDateString()}`, { align: 'right' });

  doc.moveDown().fontSize(12).text(`Bill to: ${s.company_name || 'Walk-in customer'}`);
  if (s.contact_person) doc.fontSize(10).text(`Attn: ${s.contact_person}`);
  if (s.phone) doc.fontSize(10).text(`Phone: ${s.phone}`);
  if (s.address) doc.fontSize(10).text(s.address);
  doc.moveDown();

  const drawHeader = (yPos) => {
    doc.fontSize(10)
      .text('Item', 50, yPos)
      .text('Batch', 260, yPos)
      .text('Qty', 350, yPos, { width: 40, align: 'right' })
      .text('Price', 400, yPos, { width: 65, align: 'right' })
      .text('Amount', 475, yPos, { width: 70, align: 'right' });
    doc.moveTo(50, yPos + 15).lineTo(545, yPos + 15).stroke();
    return yPos + 24;
  };

  let y = drawHeader(doc.y);
  for (const i of items) {
    if (y > 710) {
      doc.addPage();
      y = drawHeader(50);
    }
    doc.fontSize(9.5)
      .text(`${i.name} (${i.sku})`, 50, y, { width: 205 })
      .text(i.batch_no || '—', 260, y, { width: 85 })
      .text(String(i.qty), 350, y, { width: 40, align: 'right' })
      .text(Number(i.unit_price).toFixed(2), 400, y, { width: 65, align: 'right' })
      .text((Number(i.qty) * Number(i.unit_price)).toFixed(2), 475, y, { width: 70, align: 'right' });
    y += 22;
  }

  if (y > 650) { doc.addPage(); y = 50; }
  doc.moveTo(50, y).lineTo(545, y).stroke();
  y += 12;

  doc.fontSize(10).text(`Subtotal: ${Number(s.subtotal).toFixed(2)}`, 360, y, { width: 185, align: 'right' });
  y += 16;
  if (Number(s.discount) > 0) {
    doc.text(`Discount: -${Number(s.discount).toFixed(2)}`, 360, y, { width: 185, align: 'right' });
    y += 16;
  }
  doc.fontSize(12).text(`Total: ${Number(s.total).toFixed(2)}`, 360, y, { width: 185, align: 'right' });
  y += 20;

  if (s.type === 'invoice') {
    const paid = Number(s.paid_amount || 0);
    const balance = Math.max(0, Number(s.total) - paid);
    doc.fontSize(10).text(`Paid: ${paid.toFixed(2)}  |  Balance due: ${balance.toFixed(2)}`, 300, y, { width: 245, align: 'right' });
    y += 20;
  }

  doc.fontSize(9).text(
    s.type === 'quotation'
      ? 'Quotation only — stock is allocated upon conversion to an invoice.'
      : `Payment: ${s.payment_method} (${s.payment_status})${s.due_date ? ` – due ${new Date(s.due_date).toLocaleDateString()}` : ''}`,
    50,
    y + 10
  );
  if (s.notes) doc.fontSize(9).text(`Notes: ${s.notes}`, 50, y + 26);
  doc.end();
}));

module.exports = router;
