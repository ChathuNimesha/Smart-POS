import { useEffect, useRef, useState } from 'react';
import { api, money, openPdf } from '../api';
import { toast } from '../components/Toast.jsx';

const PREVIEW_VALUES = {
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
  bank_name: 'Commercial Bank',
  account_name: 'SafeGuard Equipment Supplies',
  account_number: '1004 5829 3301',
  bank_branch: 'Colombo Corporate Branch',
  swift: 'CCEYLKLX',
  subtotal: '100.00',
  discount: '-0.00',
  total: '100.00',
  paid_amount: '100.00',
  balance: '0.00',
  discount_note: '',
  order_notes: 'Sample invoice notes',
  footer_text: 'All safety equipment is supplied with batch/expiry traceability (FIFO). Please retain this invoice for inspection & warranty records.',
};

const previewText = (text = '') =>
  String(text).replace(/\{\{([a-z_]+)\}\}/g, (match, key) => PREVIEW_VALUES[key] ?? match);

export default function InvoiceTemplate() {
  const [tab, setTab] = useState('editor');
  const [fields, setFields] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [invoices, setInvoices] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const canvasRef = useRef(null);
  const dragRef = useRef(null);

  const loadTemplate = () => api('/invoice-template').then((result) => {
    setFields(result.template);
    setUpdatedAt(result.updated_at);
    setSelectedId((current) => current || result.template[0]?.id || '');
  });

  useEffect(() => {
    loadTemplate().catch((e) => setErr(e.message)).finally(() => setLoading(false));
    api('/sales?type=invoice').then(setInvoices).catch((e) => setErr(e.message));
  }, []);

  const selected = fields.find((field) => field.id === selectedId);

  const updateField = (id, patch) => {
    setFields((current) => current.map((field) => field.id === id ? { ...field, ...patch } : field));
  };

  const startDrag = (event, field) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedId(field.id);
    const bounds = canvasRef.current.getBoundingClientRect();
    dragRef.current = { id: field.id, startX: event.clientX, startY: event.clientY, x: field.x, y: field.y, scale: bounds.width / 595.28 };
  };

  const moveDrag = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    const field = fields.find((item) => item.id === drag.id);
    if (!field) return;
    const x = Math.max(0, Math.min(595.28 - field.w, drag.x + (event.clientX - drag.startX) / drag.scale));
    const y = Math.max(0, Math.min(841.89 - field.h, drag.y + (event.clientY - drag.startY) / drag.scale));
    updateField(drag.id, { x: Math.round(x), y: Math.round(y) });
  };

  const finishDrag = () => { dragRef.current = null; };

  const save = async () => {
    setErr('');
    setSaving(true);
    try {
      const result = await api('/invoice-template', { method: 'PUT', body: { template: fields } });
      setFields(result.template);
      setUpdatedAt(new Date().toISOString());
      toast.success('Invoice template saved. Changes apply to existing and future invoice PDFs.');
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!window.confirm('Restore the shared invoice template to its default layout?')) return;
    setErr('');
    try {
      const result = await api('/invoice-template/reset', { method: 'POST' });
      setFields(result.template);
      setUpdatedAt(null);
      setSelectedId(result.template[0]?.id || '');
      toast.success('Default invoice layout restored.');
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    }
  };

  return (
    <>
      <div className="tabs">
        <button className={`tab ${tab === 'editor' ? 'on' : ''}`} onClick={() => setTab('editor')}>Template editor</button>
        <button className={`tab ${tab === 'invoices' ? 'on' : ''}`} onClick={() => setTab('invoices')}>Invoice history &amp; PDFs</button>
      </div>
      {err && <div className="err" role="alert">{err}</div>}

      {tab === 'editor' && (
        <>
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ margin: 0 }}>Invoice PDF layout</h2>
                <p className="muted">Drag a text box to move it. Select a box to edit its text, size, color, and alignment.</p>
              </div>
              <div className="row">
                <button className="btn alt" onClick={reset}>Restore defaults</button>
                <button className="btn" disabled={saving || loading} onClick={save}>{saving ? 'Saving…' : 'Save template'}</button>
              </div>
            </div>
            {updatedAt && <p className="muted">Last saved: {new Date(updatedAt).toLocaleString()}</p>}
            <p className="muted">
              Placeholders: {'{{company_name}}'}, {'{{tagline}}'}, {'{{company_address}}'}, {'{{company_phone}}'}, {'{{company_email}}'}, {'{{tax_id}}'}, {'{{document_title}}'}, {'{{document_number}}'}, {'{{payment_status}}'}, {'{{customer_name}}'}, {'{{customer_contact}}'}, {'{{issue_date}}'}, {'{{due_label}}'}, {'{{due_date}}'}, {'{{payment_method}}'}, {'{{last_received}}'}, {'{{prepared_by}}'}, {'{{bank_name}}'}, {'{{account_name}}'}, {'{{account_number}}'}, {'{{bank_branch}}'}, {'{{swift}}'}, {'{{subtotal}}'}, {'{{discount}}'}, {'{{total}}'}, {'{{paid_amount}}'}, {'{{balance}}'}, {'{{discount_note}}'}, {'{{order_notes}}'}, {'{{footer_text}}'}.
            </p>
          </div>

          <div className="invoice-template-workspace">
            <div className="invoice-template-canvas-wrap">
              {loading ? <div className="card">Loading template…</div> : (
                <div
                  className="invoice-template-canvas"
                  ref={canvasRef}
                  onPointerMove={moveDrag}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                >
                  <div className="template-header-bg" />
                  <div className="template-panel template-customer-panel" />
                  <div className="template-panel template-details-panel" />
                  <div className="template-panel template-bank-panel" />
                  <div className="template-panel template-total-panel" />
                  <div className="template-table-header" />
                  <div className="template-sample-row">Sample product · batch · qty · price · amount</div>
                  {fields.map((field) => (
                    <div
                      key={field.id}
                      className={`template-textbox ${field.id === selectedId ? 'selected' : ''} ${field.kind === 'header' ? 'template-column-header' : ''}`}
                      style={{
                        left: `${field.x / 595.28 * 100}%`,
                        top: `${field.y / 841.89 * 100}%`,
                        width: `${field.w / 595.28 * 100}%`,
                        height: `${field.h / 841.89 * 100}%`,
                        fontSize: `${field.fontSize / 595.28 * 100}cqw`,
                        color: field.color,
                        fontWeight: field.bold ? 700 : 400,
                        textAlign: field.align,
                      }}
                      onPointerDown={(event) => startDrag(event, field)}
                      title={`${field.label} — drag to move`}
                    >
                      {field.kind === 'total' ? (
                        <><span>{previewText(field.text)}</span><span>{previewText(field.value)}</span></>
                      ) : previewText(field.text)}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card invoice-template-inspector">
              <h3>{selected ? selected.label : 'Select a text box'}</h3>
              {selected ? (
                <>
                  <label>Text</label>
                  <textarea rows="3" value={selected.text} onChange={(e) => updateField(selected.id, { text: e.target.value })} />
                  {selected.kind === 'total' && (
                    <>
                      <label>Value template</label>
                      <input value={selected.value} onChange={(e) => updateField(selected.id, { value: e.target.value })} />
                    </>
                  )}
                  <div className="template-number-grid">
                    {[
                      ['x', 'X position'], ['y', 'Y position'],
                      ['w', 'Width'], ['h', 'Height'],
                      ['fontSize', 'Font size'],
                    ].map(([key, label]) => (
                      <label key={key}>{label}
                        <input
                          type="number"
                          min={key === 'fontSize' ? 5 : 0}
                          max={key === 'fontSize' ? 30 : undefined}
                          step="1"
                          value={selected[key]}
                          onChange={(e) => updateField(selected.id, { [key]: Number(e.target.value) })}
                        />
                      </label>
                    ))}
                  </div>
                  <label>Text color</label>
                  <input type="color" value={selected.color} onChange={(e) => updateField(selected.id, { color: e.target.value })} />
                  <label>Alignment</label>
                  <select value={selected.align} onChange={(e) => updateField(selected.id, { align: e.target.value })}>
                    <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                  </select>
                  <label className="template-bold-toggle">
                    <input type="checkbox" checked={selected.bold} onChange={(e) => updateField(selected.id, { bold: e.target.checked })} />
                    Bold text
                  </label>
                </>
              ) : <p className="muted">Select a box in the preview to edit it.</p>}
            </div>
          </div>
        </>
      )}

      {tab === 'invoices' && (
        <div className="card">
          <h2>Invoice history</h2>
          <p className="muted">Open any PDF to preview the currently saved template. Template changes apply to all invoices.</p>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Status</th><th className="num">Total</th><th /></tr></thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td><b>{invoice.invoice_no}</b></td>
                    <td>{invoice.company_name || 'Walk-in'}</td>
                    <td>{String(invoice.created_at).slice(0, 10)}</td>
                    <td>{invoice.payment_status}</td>
                    <td className="num">{money(invoice.total)}</td>
                    <td><button className="btn alt sm" onClick={() => openPdf(`/invoices/${invoice.id}.pdf`).catch((e) => setErr(e.message))}>Open PDF</button></td>
                  </tr>
                ))}
                {!invoices.length && <tr><td colSpan="6" className="muted">No invoices found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
