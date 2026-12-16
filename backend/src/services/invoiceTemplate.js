const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;

const DEFAULT_TEMPLATE = [
  { id: 'company_name', kind: 'text', label: 'Company name', text: '{{company_name}}', x: 40, y: 24, w: 320, h: 20, fontSize: 17, color: '#ffffff', bold: true, align: 'left' },
  { id: 'tagline', kind: 'text', label: 'Company tagline', text: '{{tagline}}', x: 40, y: 45, w: 310, h: 14, fontSize: 9, color: '#cfd8e3', bold: false, align: 'left' },
  { id: 'company_contact', kind: 'text', label: 'Company contact details', text: '{{company_address}} | {{company_phone}}\n{{company_email}} | {{tax_id}}', x: 40, y: 59, w: 320, h: 29, fontSize: 8, color: '#cfd8e3', bold: false, align: 'left' },
  { id: 'document_title', kind: 'text', label: 'Invoice / quotation title', text: '{{document_title}}', x: 365, y: 22, w: 190, h: 25, fontSize: 18, color: '#ffa94d', bold: true, align: 'right' },
  { id: 'document_number', kind: 'text', label: 'Document number', text: '{{document_number}}', x: 365, y: 48, w: 190, h: 16, fontSize: 12, color: '#ffffff', bold: true, align: 'right' },
  { id: 'payment_status', kind: 'text', label: 'Payment status', text: '{{payment_status}}', x: 467, y: 71, w: 88, h: 18, fontSize: 8, color: '#ffffff', bold: true, align: 'center' },
  { id: 'bill_to_label', kind: 'text', label: 'Bill-to heading', text: 'BILL TO', x: 52, y: 134, w: 242, h: 12, fontSize: 8.5, color: '#d9480f', bold: true, align: 'left' },
  { id: 'customer_name', kind: 'text', label: 'Customer name', text: '{{customer_name}}', x: 52, y: 148, w: 242, h: 18, fontSize: 10.5, color: '#1c2733', bold: true, align: 'left' },
  { id: 'customer_contact', kind: 'text', label: 'Customer contact and address', text: '{{customer_contact}}', x: 52, y: 167, w: 242, h: 42, fontSize: 8.8, color: '#495057', bold: false, align: 'left' },
  { id: 'details_heading', kind: 'text', label: 'Document details heading', text: 'DOCUMENT DETAILS', x: 327, y: 134, w: 220, h: 12, fontSize: 8.5, color: '#d9480f', bold: true, align: 'left' },
  { id: 'issue_date', kind: 'text', label: 'Issue date row', text: 'Issue Date: {{issue_date}}', x: 327, y: 149, w: 220, h: 11, fontSize: 8.5, color: '#1c2733', bold: false, align: 'left' },
  { id: 'due_date', kind: 'text', label: 'Due date row', text: '{{due_label}} {{due_date}}', x: 327, y: 161, w: 220, h: 11, fontSize: 8.5, color: '#1c2733', bold: false, align: 'left' },
  { id: 'payment_method', kind: 'text', label: 'Payment method row', text: 'Payment Method: {{payment_method}}', x: 327, y: 173, w: 220, h: 11, fontSize: 8.5, color: '#1c2733', bold: false, align: 'left' },
  { id: 'last_received', kind: 'text', label: 'Last received date row', text: '{{last_received}}', x: 327, y: 185, w: 220, h: 11, fontSize: 8.5, color: '#1c2733', bold: false, align: 'left' },
  { id: 'prepared_by', kind: 'text', label: 'Prepared by row', text: 'Prepared By: {{prepared_by}}', x: 327, y: 197, w: 220, h: 11, fontSize: 8.5, color: '#1c2733', bold: false, align: 'left' },
  { id: 'column_number', kind: 'header', label: 'Items column: number', text: '#', x: 48, y: 233, w: 18, h: 12, fontSize: 8.5, color: '#ffffff', bold: true, align: 'left' },
  { id: 'column_item', kind: 'header', label: 'Items column: item', text: 'ITEM / CERTIFICATION', x: 68, y: 233, w: 195, h: 12, fontSize: 8.5, color: '#ffffff', bold: true, align: 'left' },
  { id: 'column_batch', kind: 'header', label: 'Items column: batch', text: 'BATCH / EXP', x: 268, y: 233, w: 92, h: 12, fontSize: 8.5, color: '#ffffff', bold: true, align: 'left' },
  { id: 'column_quantity', kind: 'header', label: 'Items column: quantity', text: 'QTY', x: 364, y: 233, w: 42, h: 12, fontSize: 8.5, color: '#ffffff', bold: true, align: 'right' },
  { id: 'column_unit_price', kind: 'header', label: 'Items column: unit price', text: 'UNIT PRICE', x: 412, y: 233, w: 68, h: 12, fontSize: 8.5, color: '#ffffff', bold: true, align: 'right' },
  { id: 'column_amount', kind: 'header', label: 'Items column: amount', text: 'AMOUNT', x: 484, y: 233, w: 64, h: 12, fontSize: 8.5, color: '#ffffff', bold: true, align: 'right' },
  { id: 'bank_heading', kind: 'text', label: 'Payment details heading', text: 'PAYMENT DETAILS', x: 52, y: 574, w: 250, h: 12, fontSize: 8.5, color: '#d9480f', bold: true, align: 'left' },
  { id: 'bank_name', kind: 'text', label: 'Bank name', text: 'Bank: {{bank_name}}', x: 52, y: 589, w: 250, h: 11, fontSize: 8.4, color: '#1c2733', bold: false, align: 'left' },
  { id: 'account_name', kind: 'text', label: 'Account name', text: 'Account Name: {{account_name}}', x: 52, y: 602, w: 250, h: 11, fontSize: 8.4, color: '#1c2733', bold: false, align: 'left' },
  { id: 'account_number', kind: 'text', label: 'Account number', text: 'Account No: {{account_number}}', x: 52, y: 615, w: 250, h: 11, fontSize: 8.4, color: '#1c2733', bold: false, align: 'left' },
  { id: 'bank_branch', kind: 'text', label: 'Bank branch', text: 'Branch: {{bank_branch}}', x: 52, y: 628, w: 250, h: 11, fontSize: 8.4, color: '#1c2733', bold: false, align: 'left' },
  { id: 'bank_reference', kind: 'text', label: 'Bank SWIFT and reference', text: 'SWIFT: {{swift}} | Ref: {{document_number}}', x: 52, y: 641, w: 250, h: 11, fontSize: 8.4, color: '#1c2733', bold: false, align: 'left' },
  { id: 'total_subtotal', kind: 'total', label: 'Subtotal', text: 'Subtotal', value: '{{subtotal}}', x: 354, y: 560, w: 190, h: 14, fontSize: 9, color: '#1c2733', bold: false, align: 'right' },
  { id: 'total_discount', kind: 'total', label: 'Discount', text: 'Discount', value: '{{discount}}', x: 354, y: 576, w: 190, h: 14, fontSize: 9, color: '#c92a2a', bold: false, align: 'right' },
  { id: 'total_net', kind: 'total', label: 'Net total', text: 'Net Total', value: '{{total}}', x: 354, y: 592, w: 190, h: 14, fontSize: 9.5, color: '#1c2733', bold: true, align: 'right' },
  { id: 'total_paid', kind: 'total', label: 'Amount paid', text: 'Amount Paid', value: '{{paid_amount}}', x: 354, y: 608, w: 190, h: 14, fontSize: 9, color: '#2b8a3e', bold: false, align: 'right' },
  { id: 'total_balance', kind: 'total', label: 'Balance due', text: 'Balance Due', value: '{{balance}}', x: 354, y: 626, w: 190, h: 18, fontSize: 10, color: '#1c2733', bold: true, align: 'right' },
  { id: 'discount_note', kind: 'text', label: 'Discount note', text: '{{discount_note}}', x: 40, y: 682, w: 515, h: 12, fontSize: 8.5, color: '#495057', bold: false, align: 'left' },
  { id: 'order_notes', kind: 'text', label: 'Order notes', text: '{{order_notes}}', x: 40, y: 696, w: 515, h: 24, fontSize: 8.5, color: '#495057', bold: false, align: 'left' },
  { id: 'footer', kind: 'text', label: 'Invoice footer', text: '{{footer_text}}', x: 40, y: 770, w: 515, h: 24, fontSize: 8, color: '#6b7785', bold: false, align: 'center' },
];

const PLACEHOLDERS = {
  company_name: 'SafeGuard Equipment Supplies (Pvt) Ltd',
  tagline: 'Certified Industrial Safety & PPE Supplier',
  company_address: 'No. 42, Industrial Park Road, Colombo 03',
  company_phone: '+94 11 245 7890',
  company_email: 'sales@safeguard-pos.example',
  tax_id: 'VAT-REG-2026-8841',
  document_title: 'TAX INVOICE',
  document_number: 'UIS0001',
  payment_status: 'PAID',
  customer_name: 'Example Customer Ltd',
  customer_contact: 'Attn: Contact Person\n+94 11 234 5678 | buyer@example.com\nCustomer address',
  due_label: 'Due Date:',
  due_date: '16 Dec 2026',
  payment_method: 'CASH',
  last_received: 'Last Received: 16 Dec 2026',
  prepared_by: 'Staff Member',
  issue_date: '16 Dec 2026',
  footer_text: 'All safety equipment is supplied with batch/expiry traceability (FIFO). Please retain this invoice for inspection & warranty records.',
  bank_name: 'Commercial Bank',
  account_name: 'SafeGuard Equipment Supplies',
  account_number: '1004 5829 3301',
  bank_branch: 'Colombo Corporate Branch',
  swift: 'CCEYLKLX',
  subtotal: '100.00',
  discount: '0.00',
  total: '100.00',
  paid_amount: '100.00',
  balance: '0.00',
  discount_note: '',
  order_notes: 'Sample invoice notes',
};

function validateTemplate(template) {
  if (!Array.isArray(template) || template.length !== DEFAULT_TEMPLATE.length) {
    throw new Error('Template must contain every supported invoice field.');
  }
  const allowed = new Map(DEFAULT_TEMPLATE.map((field) => [field.id, field]));
  const seen = new Set();
  const clean = template.map((candidate) => {
    if (!candidate || typeof candidate !== 'object' || !allowed.has(candidate.id) || seen.has(candidate.id)) {
      throw new Error('Template contains an unknown or duplicate field.');
    }
    seen.add(candidate.id);
    const base = allowed.get(candidate.id);
    const text = String(candidate.text ?? '');
    if (text.length > 300) throw new Error(`${base.label} text must be 300 characters or fewer.`);
    const result = { ...base, text };
    if (base.kind === 'total') {
      result.value = String(candidate.value ?? base.value);
      if (result.value.length > 120) throw new Error(`${base.label} value must be 120 characters or fewer.`);
    }
    for (const key of ['x', 'y', 'w', 'h', 'fontSize']) {
      const value = Number(candidate[key]);
      if (!Number.isFinite(value)) throw new Error(`${base.label} has an invalid ${key}.`);
      result[key] = value;
    }
    if (result.x < 0 || result.y < 0 || result.w < 8 || result.h < 6 ||
        result.x + result.w > PAGE_WIDTH || result.y + result.h > PAGE_HEIGHT ||
        result.fontSize < 5 || result.fontSize > 30) {
      throw new Error(`${base.label} must fit on the A4 page and use a font size from 5 to 30.`);
    }
    if (!/^#[0-9a-f]{6}$/i.test(String(candidate.color || ''))) {
      throw new Error(`${base.label} has an invalid text color.`);
    }
    if (!['left', 'center', 'right'].includes(candidate.align)) {
      throw new Error(`${base.label} has an invalid alignment.`);
    }
    result.color = candidate.color;
    result.align = candidate.align;
    result.bold = Boolean(candidate.bold);
    return result;
  });
  return clean;
}

function renderTemplateText(text, values) {
  return String(text || '').replace(/\{\{([a-z_]+)\}\}/g, (placeholder, key) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key] ?? '') : placeholder
  );
}

module.exports = {
  DEFAULT_TEMPLATE,
  PAGE_WIDTH,
  PAGE_HEIGHT,
  PLACEHOLDERS,
  validateTemplate,
  renderTemplateText,
};
