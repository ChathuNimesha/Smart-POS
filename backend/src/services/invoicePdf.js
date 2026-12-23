const { PAGE_WIDTH, DEFAULT_TEMPLATE, renderTemplateText } = require('./invoiceTemplate');

const money = (value) => `Rs ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDate = (date) => (date ? new Date(date).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: '2-digit' }) : '—');

function drawText(doc, field, text, y = field.y) {
  doc.fillColor(field.color)
    .font(field.bold ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(field.fontSize)
    .text(text, field.x, y, { width: field.w, height: field.h, align: field.align, lineBreak: true });
}

function renderInvoicePdf({ doc, template = DEFAULT_TEMPLATE, sale, items, company }) {
  const isQuote = sale.type === 'quotation';
  const paid = Number(sale.paid_amount || 0);
  const balance = Math.max(0, Number(sale.total) - paid);
  const values = {
    company_name: company.name,
    tagline: company.tagline,
    company_address: company.address,
    company_phone: company.phone,
    company_email: company.email,
    tax_id: company.taxId,
    document_title: isQuote ? 'QUOTATION' : 'TAX INVOICE',
    document_number: sale.invoice_no,
    payment_status: isQuote ? 'QUOTATION' : String(sale.payment_status || 'unpaid').toUpperCase(),
    customer_name: sale.company_name || 'Walk-in Customer',
    customer_contact: [
      sale.contact_person ? `Attn: ${sale.contact_person}` : '',
      [sale.phone, sale.email].filter(Boolean).join(' · '),
      sale.address || '',
    ].filter(Boolean).join('\n'),
    due_label: isQuote ? 'Valid Until:' : 'Due Date:',
    due_date: formatDate(sale.due_date),
    issue_date: formatDate(sale.created_at),
    payment_method: isQuote ? 'Upon conversion' : String(sale.payment_method || '').toUpperCase(),
    last_received: !isQuote && sale.last_payment_date ? `Last Received: ${formatDate(sale.last_payment_date)}` : '',
    prepared_by: sale.created_by_name || 'Staff',
    bank_name: company.bank.bankName,
    account_name: company.bank.accountName,
    account_number: company.bank.accountNumber,
    bank_branch: company.bank.branch,
    swift: company.bank.swift,
    subtotal: money(sale.subtotal),
    discount: Number(sale.discount) > 0 ? `-${money(sale.discount)}` : money(0),
    total: money(sale.total),
    paid_amount: money(paid),
    balance: money(balance),
    discount_note: sale.discount_reason ? `Discount note: ${sale.discount_reason}` : '',
    order_notes: sale.notes ? `Order notes: ${sale.notes}` : '',
    footer_text: isQuote
      ? 'Quotation only — prices subject to stock availability; FIFO batch stock is allocated upon conversion to invoice.'
      : 'All safety equipment is supplied with batch/expiry traceability (FIFO). Please retain this invoice for inspection & warranty records.',
  };
  const fields = template || DEFAULT_TEMPLATE;
  const byId = new Map(fields.map((field) => [field.id, field]));
  const headers = fields.filter((field) => field.kind === 'header');
  const headerY = Math.min(...headers.map((field) => field.y));
  const lastTotalY = Math.min(...fields.filter((field) => field.kind === 'total').map((field) => field.y));

  doc.rect(0, 0, PAGE_WIDTH, 108).fill('#1c2733');
  doc.rect(0, 104, PAGE_WIDTH, 4).fill('#d9480f');
  doc.roundedRect(40, 124, 265, 94, 6).fillAndStroke('#f8f9fb', '#e3e8ee');
  doc.roundedRect(315, 124, PAGE_WIDTH - 355, 94, 6).fillAndStroke('#f8f9fb', '#e3e8ee');

  for (const field of fields) {
    if (field.kind !== 'text' && field.kind !== 'header') continue;
    if (field.id.startsWith('column_')) continue;
    const text = renderTemplateText(field.text, values);
    if (!text) continue;
    if (field.id === 'payment_status') {
      const statusColor = isQuote ? '#1971c2' : sale.payment_status === 'paid' ? '#2b8a3e' : sale.payment_status === 'partial' ? '#d97706' : '#c92a2a';
      doc.roundedRect(field.x, field.y - 2, field.w, field.h + 2, 4).fill(statusColor);
    }
    drawText(doc, field, text);
  }

  const drawTableHeader = (y) => {
    const x = Math.min(...headers.map((field) => field.x)) - 8;
    const right = Math.max(...headers.map((field) => field.x + field.w)) + 8;
    doc.rect(x, y, right - x, 24).fill('#1c2733');
    for (const field of headers) {
      const offset = field.y - headerY;
      drawText(doc, field, renderTemplateText(field.text, values), y + offset);
    }
    return y + 24;
  };

  let y = drawTableHeader(headerY);
  items.forEach((item, index) => {
    if (y > 690) {
      doc.addPage();
      y = drawTableHeader(40);
    }
    const rowHeight = 28;
    const cell = (id) => byId.get(id);
    if (index % 2 === 1) {
      const x = Math.min(...headers.map((field) => field.x)) - 8;
      const right = Math.max(...headers.map((field) => field.x + field.w)) + 8;
      doc.rect(x, y, right - x, rowHeight).fill('#f8f9fb');
    }
    doc.moveTo(Math.min(...headers.map((field) => field.x)) - 8, y + rowHeight)
      .lineTo(Math.max(...headers.map((field) => field.x + field.w)) + 8, y + rowHeight)
      .lineWidth(0.5).strokeColor('#e3e8ee').stroke();

    const title = `${item.name} (${item.sku})${item.standard_cert ? ` · ${item.standard_cert}` : ''}`;
    const batch = item.batch_no
      ? `${item.batch_no}${item.expiry_date ? `\nExp ${String(item.expiry_date).slice(0, 10)}` : ''}`
      : 'Unallocated';
    const cells = [
      ['column_number', String(index + 1), '#6b7785', false],
      ['column_item', title, '#1c2733', true],
      ['column_batch', batch, '#495057', false],
      ['column_quantity', `${item.qty} ${item.unit || ''}`.trim(), '#1c2733', false],
      ['column_unit_price', money(item.unit_price), '#1c2733', false],
      ['column_amount', money(Number(item.qty) * Number(item.unit_price)), '#1c2733', true],
    ];
    for (const [id, text, color, bold] of cells) {
      const field = cell(id);
      if (field) drawText(doc, { ...field, color, bold, h: rowHeight - 4 }, text, y + 6);
    }
    y += rowHeight;
  });

  if (y > 550) {
    doc.addPage();
    y = 40;
  }
  const totalStart = Math.max(lastTotalY, y + 14);
  const shift = totalStart - lastTotalY;
  const totalFields = fields.filter((field) => field.kind === 'total');
  const totalX = Math.min(...totalFields.map((field) => field.x)) - 10;
  const totalRight = Math.max(...totalFields.map((field) => field.x + field.w)) + 6;
  const totalTop = Math.min(...totalFields.map((field) => field.y - lastTotalY + totalStart)) - 8;
  const totalBottom = Math.max(...totalFields.map((field) => field.y - lastTotalY + totalStart + field.h)) + 8;
  doc.roundedRect(totalX, totalTop, totalRight - totalX, totalBottom - totalTop, 6).fillAndStroke('#ffffff', '#cdd5df');
  const bankFields = fields.filter((field) =>
    field.kind === 'text' &&
    (field.id.startsWith('bank_') || field.id === 'account_name' || field.id === 'account_number')
  );
  if (bankFields.length) {
    const bankX = Math.min(...bankFields.map((field) => field.x)) - 12;
    const bankRight = Math.max(...bankFields.map((field) => field.x + field.w)) + 12;
    const bankTop = Math.min(...bankFields.map((field) => field.y + shift)) - 14;
    const bankBottom = Math.max(...bankFields.map((field) => field.y + shift + field.h)) + 12;
    doc.roundedRect(bankX, bankTop, bankRight - bankX, bankBottom - bankTop, 6).fillAndStroke('#f8f9fb', '#e3e8ee');
  }

  for (const field of fields) {
    if (field.kind === 'total') {
      if (field.id === 'total_discount' && Number(sale.discount) <= 0) continue;
      if (isQuote && ['total_paid', 'total_balance'].includes(field.id)) continue;
      const rowY = field.y - lastTotalY + totalStart;
      doc.fillColor(field.color).font(field.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(field.fontSize)
        .text(field.text, field.x, rowY, { width: field.w * 0.58, height: field.h });
      doc.fillColor(field.color).font(field.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(field.fontSize)
        .text(renderTemplateText(field.value, values), field.x + field.w * 0.58, rowY, { width: field.w * 0.42, height: field.h, align: 'right' });
      continue;
    }
    if (field.kind !== 'text' || field.y < 500) continue;
    const text = renderTemplateText(field.text, values);
    if (text) drawText(doc, field, text, field.y + shift);
  }

  doc.end();
}

module.exports = { renderInvoicePdf };
