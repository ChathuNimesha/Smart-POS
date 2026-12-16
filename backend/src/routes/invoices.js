const router = require('express').Router();
const PDFDocument = require('pdfkit');
const pool = require('../db');
const company = require('../config/company');
const { auth } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');
const { DEFAULT_TEMPLATE, validateTemplate } = require('../services/invoiceTemplate');
const { renderInvoicePdf } = require('../services/invoicePdf');

router.get('/:id.pdf', auth, asyncHandler(async (req, res) => {
  const saleId = parseId(req.params.id, 'invoice id');
  const [[sale]] = await pool.query(
    `SELECT s.*, c.company_name, c.contact_person, c.phone, c.address, c.email, u.name AS created_by_name,
            (SELECT COALESCE(MAX(pay.payment_date), DATE(MAX(pay.paid_at))) FROM payments pay WHERE pay.sale_id=s.id) AS last_payment_date
     FROM sales s
     LEFT JOIN customers c ON c.id=s.customer_id
     LEFT JOIN users u ON u.id=s.created_by
     WHERE s.id=?`,
    [saleId]
  );
  if (!sale) return res.status(404).json({ error: 'Not found' });

  const [items] = await pool.query(
    `SELECT p.name, p.sku, p.unit, p.standard_cert, b.batch_no, b.expiry_date, si.quantity AS qty, si.unit_price
     FROM sale_items si
     JOIN products p ON p.id=si.product_id
     LEFT JOIN stock_batches b ON b.id=si.batch_id
     WHERE si.sale_id=?
     ORDER BY si.id`,
    [sale.id]
  );
  const [[saved]] = await pool.query('SELECT template FROM invoice_templates WHERE id=1');
  let template = DEFAULT_TEMPLATE;
  if (saved) {
    const stored = typeof saved.template === 'string' ? JSON.parse(saved.template) : saved.template;
    template = validateTemplate(stored);
  }

  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.type('application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${sale.invoice_no}.pdf"`);
  doc.pipe(res);
  renderInvoicePdf({ doc, template, sale, items, company });
}));

module.exports = router;
