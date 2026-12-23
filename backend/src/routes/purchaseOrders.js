const router = require('express').Router();
const PDFDocument = require('pdfkit');
const pool = require('../db');
const { auth, role } = require('../middleware/auth');
const { asyncHandler, parseId } = require('../utils/http');

const PO_READ_ROLES = ['admin', 'manager', 'storekeeper', 'purchasing'];
const PO_CREATE_ROLES = ['admin', 'manager', 'storekeeper', 'purchasing'];
router.use(auth);

router.get('/', role(...PO_READ_ROLES), asyncHandler(async (req, res) => {
  const [orders] = await pool.query(
    `SELECT po.*, s.name AS supplier_name, u.name AS created_by_name,
            COALESCE(SUM(poi.quantity * poi.unit_cost), 0) AS total_cost,
            COUNT(poi.id) AS line_count
     FROM purchase_orders po
     JOIN suppliers s ON s.id = po.supplier_id
     LEFT JOIN users u ON u.id = po.created_by
     LEFT JOIN purchase_order_items poi ON poi.purchase_order_id = po.id
     GROUP BY po.id
     ORDER BY po.created_at DESC LIMIT 100`
  );
  res.json(orders);
}));

router.get('/:id.pdf', role(...PO_READ_ROLES), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'purchase order id');
  const [[po]] = await pool.query(
    `SELECT po.*, s.name AS supplier_name, s.email AS supplier_email, s.phone AS supplier_phone,
            s.lead_time_days, u.name AS created_by_name
     FROM purchase_orders po
     JOIN suppliers s ON s.id=po.supplier_id
     LEFT JOIN users u ON u.id=po.created_by
     WHERE po.id=?`,
    [id]
  );
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  const [items] = await pool.query(
    `SELECT poi.quantity, poi.unit_cost, p.sku, p.name AS product_name, p.unit
     FROM purchase_order_items poi
     JOIN products p ON p.id=poi.product_id
     WHERE poi.purchase_order_id=? ORDER BY poi.id`,
    [id]
  );

  const doc = new PDFDocument({ margin: 42, size: 'A4' });
  res.type('application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="PO-${po.id}.pdf"`);
  doc.pipe(res);
  const left = 42;
  const right = 553;
  const width = right - left;
  const money = (value) => `Rs ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const drawHeader = (y) => {
    doc.rect(left, y, width, 25).fill('#1c2733');
    doc.fillColor('#fff').font('Helvetica-Bold').fontSize(8.5)
      .text('#', left + 8, y + 8, { width: 22 })
      .text('SKU / PRODUCT', left + 34, y + 8, { width: 215 })
      .text('QTY', left + 258, y + 8, { width: 55, align: 'right' })
      .text('UNIT COST', left + 325, y + 8, { width: 75, align: 'right' })
      .text('LINE TOTAL', left + 410, y + 8, { width: 88, align: 'right' });
    return y + 25;
  };

  doc.rect(0, 0, 595.28, 94).fill('#1c2733');
  doc.rect(0, 91, 595.28, 3).fill('#d9480f');
  doc.fillColor('#fff').font('Helvetica-Bold').fontSize(18).text('PURCHASE ORDER', left, 24);
  doc.fillColor('#ffa94d').font('Helvetica-Bold').fontSize(14).text(`PO-${po.id}`, right - 140, 27, { width: 140, align: 'right' });

  let y = 116;
  doc.roundedRect(left, y, 250, 80, 5).fillAndStroke('#f8f9fb', '#e3e8ee');
  doc.roundedRect(left + 262, y, width - 262, 80, 5).fillAndStroke('#f8f9fb', '#e3e8ee');
  doc.fillColor('#d9480f').font('Helvetica-Bold').fontSize(8.5).text('SUPPLIER', left + 12, y + 10);
  doc.fillColor('#1c2733').font('Helvetica-Bold').fontSize(11).text(po.supplier_name, left + 12, y + 25, { width: 226 });
  doc.fillColor('#495057').font('Helvetica').fontSize(9);
  if (po.supplier_email) doc.text(po.supplier_email, left + 12, y + 43, { width: 226 });
  if (po.supplier_phone) doc.text(po.supplier_phone, left + 12, y + 57, { width: 226 });

  const metaX = left + 274;
  doc.fillColor('#d9480f').font('Helvetica-Bold').fontSize(8.5).text('ORDER DETAILS', metaX, y + 10);
  const metadata = [
    ['Order Date:', new Date(po.created_at).toLocaleDateString('en-GB')],
    ['Status:', String(po.status).toUpperCase()],
    ['Prepared By:', po.created_by_name || 'Staff'],
    ['Lead Time:', `${po.lead_time_days} days`],
  ];
  let metaY = y + 25;
  for (const [label, value] of metadata) {
    doc.fillColor('#6b7785').font('Helvetica').fontSize(8.5).text(label, metaX, metaY, { width: 83 });
    doc.fillColor('#1c2733').font('Helvetica-Bold').fontSize(8.5).text(value, metaX + 85, metaY, { width: 136, align: 'right' });
    metaY += 12;
  }

  y = drawHeader(214);
  let total = 0;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (y > 710) {
      doc.addPage();
      y = drawHeader(42);
    }
    const lineTotal = Number(item.quantity) * Number(item.unit_cost);
    total += lineTotal;
    if (index % 2 === 1) doc.rect(left, y, width, 27).fill('#f8f9fb');
    doc.fillColor('#6b7785').font('Helvetica').fontSize(8.5).text(String(index + 1), left + 8, y + 8, { width: 22 });
    doc.fillColor('#1c2733').font('Helvetica-Bold').fontSize(8.5)
      .text(`${item.sku} — ${item.product_name}`, left + 34, y + 8, { width: 215 });
    doc.font('Helvetica').text(`${item.quantity} ${item.unit || ''}`.trim(), left + 258, y + 8, { width: 55, align: 'right' })
      .text(money(item.unit_cost), left + 325, y + 8, { width: 75, align: 'right' });
    doc.font('Helvetica-Bold').text(money(lineTotal), left + 410, y + 8, { width: 88, align: 'right' });
    y += 27;
  }

  y += 18;
  if (y > 700) {
    doc.addPage();
    y = 42;
  }
  doc.roundedRect(right - 205, y, 205, 48, 5).fillAndStroke('#f8f9fb', '#e3e8ee');
  doc.fillColor('#6b7785').font('Helvetica').fontSize(9).text('TOTAL', right - 190, y + 17, { width: 70 });
  doc.fillColor('#1c2733').font('Helvetica-Bold').fontSize(12).text(money(total), right - 110, y + 15, { width: 94, align: 'right' });
  if (po.notes) {
    y += 62;
    doc.fillColor('#d9480f').font('Helvetica-Bold').fontSize(8.5).text('NOTES', left, y);
    doc.fillColor('#495057').font('Helvetica').fontSize(9).text(po.notes, left, y + 14, { width });
  }
  doc.end();
}));

router.get('/:id', role(...PO_READ_ROLES), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'purchase order id');
  const [[po]] = await pool.query(
    `SELECT po.*, s.name AS supplier_name, s.email AS supplier_email, s.lead_time_days
     FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.id=?`,
    [id]
  );
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  const [items] = await pool.query(
    `SELECT poi.*, p.sku, p.name AS product_name, p.unit
     FROM purchase_order_items poi JOIN products p ON p.id = poi.product_id
     WHERE poi.purchase_order_id=?`,
    [id]
  );
  res.json({ ...po, items });
}));

router.post('/', role(...PO_CREATE_ROLES), asyncHandler(async (req, res) => {
  const { supplier_id, status = 'draft', notes = null, items } = req.body;
  const supplierId = parseId(supplier_id, 'supplier');
  if (!['draft', 'sent'].includes(status)) return res.status(400).json({ error: 'Initial status must be draft or sent' });
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'At least one item is required' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[sup]] = await conn.query('SELECT id FROM suppliers WHERE id=?', [supplierId]);
    if (!sup) { await conn.rollback(); return res.status(404).json({ error: 'Supplier not found' }); }

    const [po] = await conn.query(
      'INSERT INTO purchase_orders (supplier_id, status, notes, created_by) VALUES (?,?,?,?)',
      [supplierId, status, notes ? String(notes).slice(0, 255) : null, req.user.id]
    );
    for (const item of items) {
      const pid = parseId(item.product_id, 'product');
      const qty = Number(item.quantity);
      const cost = Number(item.unit_cost);
      if (!Number.isInteger(qty) || qty < 1 || !Number.isFinite(cost) || cost < 0) {
        throw new Error('Each PO item requires a positive integer quantity and valid unit_cost');
      }
      await conn.query(
        'INSERT INTO purchase_order_items (purchase_order_id, product_id, quantity, unit_cost) VALUES (?,?,?,?)',
        [po.insertId, pid, qty, cost]
      );
    }
    await conn.commit();
    res.status(201).json({ id: po.insertId });
  } catch (e) {
    await conn.rollback();
    res.status(400).json({ error: e.message });
  } finally {
    conn.release();
  }
}));

router.post('/:id/status', role('admin', 'manager', 'storekeeper'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'purchase order id');
  const { status } = req.body;
  if (!['sent', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Status can only transition to sent or cancelled (use GRN to receive)' });
  }
  const [[po]] = await pool.query('SELECT id, status FROM purchase_orders WHERE id=?', [id]);
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  if (po.status === 'received' || po.status === 'cancelled') {
    return res.status(409).json({ error: `Cannot change a ${po.status} purchase order` });
  }
  await pool.query('UPDATE purchase_orders SET status=? WHERE id=?', [status, id]);
  res.json({ ok: true, status });
}));

module.exports = router;

