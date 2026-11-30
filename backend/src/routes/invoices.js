const router = require('express').Router();
const PDFDocument = require('pdfkit');
const pool = require('../db');
const { auth } = require('../middleware/auth');

router.get('/:id.pdf', auth, async (req, res) => {
  const [[s]] = await pool.query(
    `SELECT s.*, c.company_name, c.address, c.email FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.id=?`, [req.params.id]);
  if (!s) return res.status(404).json({ error: 'Not found' });
  const [items] = await pool.query(
    `SELECT p.name, p.sku, b.batch_no, SUM(si.quantity) qty, si.unit_price FROM sale_items si
     JOIN products p ON p.id=si.product_id LEFT JOIN stock_batches b ON b.id=si.batch_id
     WHERE si.sale_id=? GROUP BY si.id`, [s.id]);

  const doc = new PDFDocument({ margin: 50 });
  res.type('application/pdf');
  doc.pipe(res);
  doc.fontSize(20).text('INVOICE', { align: 'right' });
  doc.fontSize(10).text(`No: ${s.invoice_no}`, { align: 'right' }).text(`Date: ${new Date(s.created_at).toLocaleDateString()}`, { align: 'right' });
  doc.moveDown().fontSize(12).text(`Bill to: ${s.company_name || 'Walk-in customer'}`);
  if (s.address) doc.fontSize(10).text(s.address);
  doc.moveDown();
  const y0 = doc.y;
  doc.fontSize(10).text('Item', 50, y0).text('Batch', 270, y0).text('Qty', 360, y0).text('Price', 410, y0).text('Amount', 480, y0);
  doc.moveTo(50, y0 + 14).lineTo(550, y0 + 14).stroke();
  let y = y0 + 22;
  for (const i of items) {
    doc.text(`${i.name} (${i.sku})`, 50, y, { width: 210 }).text(i.batch_no || '-', 270, y).text(String(i.qty), 360, y)
      .text(Number(i.unit_price).toFixed(2), 410, y).text((i.qty * i.unit_price).toFixed(2), 480, y);
    y += 20;
  }
  doc.moveTo(50, y).lineTo(550, y).stroke();
  doc.text(`Subtotal: ${Number(s.subtotal).toFixed(2)}`, 400, y + 10);
  if (Number(s.discount) > 0) doc.text(`Discount: -${Number(s.discount).toFixed(2)}`, 400);
  doc.fontSize(12).text(`Total: ${Number(s.total).toFixed(2)}`, 400);
  doc.fontSize(9).text(`Payment: ${s.payment_method} (${s.payment_status})${s.due_date ? ` – due ${new Date(s.due_date).toLocaleDateString()}` : ''}`, 50, y + 70);
  doc.end();
});

module.exports = router;
