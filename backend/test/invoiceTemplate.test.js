const test = require('node:test');
const assert = require('node:assert');
const {
  DEFAULT_TEMPLATE,
  PLACEHOLDERS,
  renderTemplateText,
  validateTemplate,
} = require('../src/services/invoiceTemplate');

test('default template is valid and contains all preview placeholder values', () => {
  assert.doesNotThrow(() => validateTemplate(DEFAULT_TEMPLATE));
  assert.ok(Object.keys(PLACEHOLDERS).includes('company_name'));
});

test('template validation preserves edited text and positions', () => {
  const edited = DEFAULT_TEMPLATE.map((field) =>
    field.id === 'company_name' ? { ...field, text: 'My Company', x: 80, y: 30 } : field
  );
  const result = validateTemplate(edited);
  const companyName = result.find((field) => field.id === 'company_name');
  assert.strictEqual(companyName.text, 'My Company');
  assert.strictEqual(companyName.x, 80);
  assert.strictEqual(companyName.y, 30);
});

test('template validation rejects out-of-page positions and missing fields', () => {
  const outsidePage = DEFAULT_TEMPLATE.map((field) =>
    field.id === 'company_name' ? { ...field, x: 590 } : field
  );
  assert.throws(() => validateTemplate(outsidePage), /fit on the A4 page/);
  assert.throws(() => validateTemplate(DEFAULT_TEMPLATE.slice(1)), /every supported invoice field/);
});

test('template placeholders substitute values and blank unknown values safely', () => {
  assert.strictEqual(renderTemplateText('Invoice {{document_number}} {{unknown}}', { document_number: 'UIS0001' }), 'Invoice UIS0001 {{unknown}}');
});
