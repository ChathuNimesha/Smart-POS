import { useEffect, useState } from 'react';
import { api, money, openPdf } from '../api';
import { Icons } from '../components/Icons.jsx';
import { toast } from '../components/Toast.jsx';

const addDaysYmd = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + Number(days || 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function POS({ user }) {
  const [tab, setTab] = useState('register');
  const [viewMode, setViewMode] = useState('grid');
  const [q, setQ] = useState('');
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [sales, setSales] = useState([]);
  const [filterType, setFilterType] = useState('all');
  const [nextDocNo, setNextDocNo] = useState('');

  const [cart, setCart] = useState([]);
  const [docType, setDocType] = useState('invoice');
  const [customer, setCustomer] = useState('');
  const [pay, setPay] = useState('cash');
  const [due, setDue] = useState('');
  const [discMode, setDiscMode] = useState('amount');
  const [disc, setDisc] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [convertPay, setConvertPay] = useState({});

  const loadCustomers = () => api('/customers').then(setCustomers).catch(() => {});
  const loadNextNo = (t = docType) =>
    api(`/sales/next-number?type=${t}`).then((r) => setNextDocNo(r.code)).catch(() => {});
  const loadSales = () =>
    api(`/sales${filterType === 'all' ? '' : `?type=${filterType}`}`).then(setSales).catch((e) => setErr(e.message));

  useEffect(() => { loadCustomers(); }, []);
  useEffect(() => { loadNextNo(docType); }, [docType, msg]);
  useEffect(() => {
    const t = setTimeout(() => api('/products?q=' + encodeURIComponent(q)).then(setProducts).catch(() => {}), 150);
    return () => clearTimeout(t);
  }, [q, msg]);
  useEffect(() => { if (tab === 'history') loadSales(); }, [tab, filterType]);

  const selectedCustomer = customers.find((c) => String(c.id) === String(customer));

  const add = (p) => {
    setErr('');
    const maxStock = Number(p.stock);
    setCart((c) => {
      const existing = c.find((i) => i.id === p.id);
      if (existing) {
        if (docType === 'invoice' && existing.qty + 1 > maxStock) {
          const m = `Only ${maxStock} sellable units available for ${p.name}`;
          setErr(m);
          toast.error(m);
          return c;
        }
        return c.map((i) => (i.id === p.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...c, { ...p, qty: 1 }];
    });
  };

  const setQty = (id, rawQty) => {
    const item = cart.find((i) => i.id === id);
    const maxStock = Number(item?.stock || 999999);
    let qty = parseInt(rawQty, 10);
    if (Number.isNaN(qty) || qty <= 0) {
      setCart((c) => c.filter((i) => i.id !== id));
      return;
    }
    if (docType === 'invoice' && qty > maxStock) qty = maxStock;
    setCart((c) => c.map((i) => (i.id === id ? { ...i, qty } : i)));
  };

  const handleScanEnter = (e) => {
    if (e.key !== 'Enter') return;
    const exact = products.find((p) => p.sku.toLowerCase() === q.trim().toLowerCase());
    if (exact && (docType === 'quotation' || Number(exact.stock) > 0)) {
      add(exact);
      toast.info(`Added ${exact.name}`);
      setQ('');
    }
  };

  const onCustomerChange = (cid) => {
    setCustomer(cid);
    const c = customers.find((x) => String(x.id) === String(cid));
    if (pay === 'credit' && c?.credit_days > 0) setDue(addDaysYmd(c.credit_days));
  };

  const onPayChange = (method) => {
    setPay(method);
    if (method === 'credit' && selectedCustomer?.credit_days > 0 && !due) {
      setDue(addDaysYmd(selectedCustomer.credit_days));
    }
  };

  const subtotal = cart.reduce((a, i) => a + i.qty * Number(i.sell_price), 0);
  const discAmount = discMode === 'pct' ? +(subtotal * ((+disc || 0) / 100)).toFixed(2) : (+disc || 0);
  const discPct = subtotal > 0 ? (discAmount / subtotal) * 100 : 0;
  const total = Math.max(0, subtotal - discAmount);

  const checkout = async () => {
    setErr(''); setMsg(null); setBusy(true);
    if (!cart.length) {
      const message = 'Add at least one product to the cart';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    if (pay === 'credit' && !customer) {
      const message = 'A customer is required for credit payment';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    if (discAmount > 0 && !reason.trim()) {
      const message = 'A discount reason is required';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    if (discMode === 'pct' && ((Number(disc) < 0) || (Number(disc) > 100))) {
      const message = 'Discount percentage must be between 0 and 100';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    if (discMode === 'amount' && (Number(disc) < 0 || discAmount > subtotal)) {
      const message = 'Discount amount cannot be negative or exceed the subtotal';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    try {
      const r = await api('/sales', {
        method: 'POST',
        body: {
          type: docType,
          customer_id: customer || null,
          payment_method: pay,
          due_date: pay === 'credit' || docType === 'quotation' ? due || null : null,
          discount: discMode === 'amount' ? (+disc || 0) : 0,
          discount_pct: discMode === 'pct' ? (+disc || 0) : 0,
          discount_reason: reason,
          notes,
          items: cart.map((i) => ({ product_id: i.id, quantity: i.qty })),
        },
      });
      setMsg(r);
      toast.success(`${r.type === 'quotation' ? 'Quotation' : 'Invoice'} ${r.invoice_no} created`);
      setCart([]);
      setDisc('');
      setReason('');
      setNotes('');
      loadCustomers();
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const convertQuotation = async (sale) => {
    setErr(''); setBusy(true);
    try {
      const method = convertPay[sale.id] || 'cash';
      const res = await api(`/sales/${sale.id}/convert`, { method: 'POST', body: { payment_method: method } });
      setMsg({ sale_id: res.sale_id, invoice_no: res.invoice_no, type: 'invoice' });
      toast.success(`Converted ${sale.invoice_no} → ${res.invoice_no}`);
      loadSales();
      loadCustomers();
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const emailDoc = async (saleId) => {
    setErr('');
    try {
      await api(`/sales/${saleId}/send-email`, { method: 'POST', body: { kind: 'document' } });
      toast.success('Document email sent / logged.');
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    }
  };

  const creditPct = selectedCustomer && Number(selectedCustomer.credit_limit) > 0
    ? Math.min(100, (Number(selectedCustomer.unpaid_balance) / Number(selectedCustomer.credit_limit)) * 100)
    : 0;

  return (
    <>
      <div className="tabs">
        <button className={`tab ${tab === 'register' ? 'on' : ''}`} onClick={() => setTab('register')}>POS Register</button>
        <button className={`tab ${tab === 'history' ? 'on' : ''}`} onClick={() => setTab('history')}>Invoices &amp; Quotations</button>
      </div>

      {err && <div className="err">{err}</div>}
      {msg && (
        <div className="okmsg row">
          <span>{msg.type === 'quotation' ? 'Quotation' : 'Invoice'} <b>{msg.invoice_no}</b> saved.</span>
          <button className="btn alt sm" onClick={() => openPdf(`/invoices/${msg.sale_id}.pdf`).catch((e) => setErr(e.message))}>
            <Icons.File size={14} /> Open PDF
          </button>
        </div>
      )}

      {tab === 'register' && (
        <div className="two">
          <div className="card">
            <div className="row" style={{ marginBottom: 10 }}>
              <h2 style={{ flex: 1, margin: 0 }}>Catalog</h2>
              <div className="tabs" style={{ marginBottom: 0 }}>
                <button className={`tab ${viewMode === 'grid' ? 'on' : ''}`} onClick={() => setViewMode('grid')}>Cards</button>
                <button className={`tab ${viewMode === 'table' ? 'on' : ''}`} onClick={() => setViewMode('table')}>List</button>
              </div>
            </div>
            <input
              placeholder="Search name, category, or scan SKU + Enter…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={handleScanEnter}
            />

            {viewMode === 'grid' ? (
              <div className="pos-grid">
                {products.map((p) => {
                  const disabled = docType === 'invoice' && Number(p.stock) < 1;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      className="pos-item"
                      disabled={disabled}
                      onClick={() => add(p)}
                    >
                      <div className="pos-item-top">
                        <span className="pos-sku">{p.sku}</span>
                        {p.standard_cert && <span className="tag blue">{p.standard_cert}</span>}
                      </div>
                      <div className="pos-name">{p.name}</div>
                      <div className="pos-foot">
                        <span className="pos-price">{money(p.sell_price)}</span>
                        <span className={`tag ${Number(p.stock) <= p.reorder_level ? 'red' : 'green'}`}>
                          {p.stock} {p.unit || 'pcs'}
                        </span>
                      </div>
                    </button>
                  );
                })}
                {!products.length && <p className="muted">No products match your search.</p>}
              </div>
            ) : (
              <div className="table-scroll" style={{ marginTop: 10 }}>
                <table>
                  <thead><tr><th>SKU</th><th>Name</th><th>Cert</th><th className="num">Price</th><th className="num">Stock</th><th /></tr></thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td><b>{p.sku}</b></td>
                        <td>{p.name}</td>
                        <td>{p.standard_cert || '—'}</td>
                        <td className="num">{money(p.sell_price)}</td>
                        <td className="num">
                          {Number(p.stock) <= p.reorder_level ? <span className="tag red">{p.stock}</span> : p.stock}
                        </td>
                        <td>
                          <button className="btn sm" disabled={docType === 'invoice' && Number(p.stock) < 1} onClick={() => add(p)}>Add</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="row" style={{ marginBottom: 8 }}>
              <div style={{ flex: 1 }}>
                <h2 style={{ margin: 0 }}>{docType === 'quotation' ? 'New Quotation' : 'Current Sale'}</h2>
                {nextDocNo && <span className="muted">Next: <b>{nextDocNo}</b></span>}
              </div>
              <select style={{ width: 'auto' }} value={docType} onChange={(e) => setDocType(e.target.value)}>
                <option value="invoice">Invoice (UIS)</option>
                <option value="quotation">Quotation (UNQU_)</option>
              </select>
            </div>

            {docType === 'quotation' && (
              <div className="tag blue" style={{ display: 'block', marginBottom: 10, padding: '7px 10px', borderRadius: 10 }}>
                Quotation mode saves a formal price quote without deducting FIFO stock.
              </div>
            )}

            <div style={{ display: 'grid', gap: 8, margin: '10px 0' }}>
              {cart.map((i) => (
                <div className="row" key={i.id} style={{ padding: '8px 10px', background: 'var(--surface-2)', borderRadius: 10, border: '1px solid var(--line)' }}>
                  <div style={{ flex: 1, minWidth: 110 }}>
                    <div style={{ fontWeight: 650, fontSize: 13.5 }}>{i.name}</div>
                    <div className="muted">{money(i.sell_price)} × {i.qty} = <b>{money(i.qty * Number(i.sell_price))}</b></div>
                  </div>
                  <div className="stepper">
                    <button type="button" onClick={() => setQty(i.id, i.qty - 1)} aria-label="Decrease quantity">−</button>
                    <input type="number" min="1" max={docType === 'invoice' ? i.stock : undefined} value={i.qty} onChange={(e) => setQty(i.id, e.target.value)} />
                    <button type="button" onClick={() => setQty(i.id, i.qty + 1)} aria-label="Increase quantity">+</button>
                  </div>
                </div>
              ))}
              {!cart.length && <p className="muted">Cart is empty — click any product card or scan SKU.</p>}
            </div>

            <label>Customer {pay === 'credit' && '(required for credit)'}</label>
            <select value={customer} onChange={(e) => onCustomerChange(e.target.value)}>
              <option value="">Walk-in customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.company_name}</option>
              ))}
            </select>
            {selectedCustomer && (
              <div style={{ marginTop: 6, padding: '8px 10px', background: 'var(--surface-2)', borderRadius: 8 }}>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span className="muted">Credit used: <b>{money(selectedCustomer.unpaid_balance)}</b></span>
                  <span className="muted">Limit: <b>{Number(selectedCustomer.credit_limit) > 0 ? money(selectedCustomer.credit_limit) : 'No limit'}</b></span>
                </div>
                {Number(selectedCustomer.credit_limit) > 0 && (
                  <div className="meter-track">
                    <div className={`meter-fill ${creditPct > 85 ? 'bad' : creditPct > 60 ? 'warn' : 'ok'}`} style={{ width: `${creditPct}%` }} />
                  </div>
                )}
              </div>
            )}

            {docType === 'invoice' && (
              <>
                <label>Payment method</label>
                <select value={pay} onChange={(e) => onPayChange(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="credit">Credit account</option>
                </select>
              </>
            )}

            {(pay === 'credit' || docType === 'quotation') && (
              <>
                <label>{docType === 'quotation' ? 'Valid until' : 'Due date'}</label>
                <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              </>
            )}

            <label>Discount {discMode === 'amount' ? '(Rs)' : '(%)'}</label>
            <div className="row">
              <select style={{ width: 88 }} value={discMode} onChange={(e) => setDiscMode(e.target.value)}>
                <option value="amount">Amt</option>
                <option value="pct">%</option>
              </select>
              <input style={{ flex: 1 }} type="number" min="0" step="0.01" value={disc} onChange={(e) => setDisc(e.target.value)} />
            </div>
            {discPct > 10 && <div className="muted" style={{ color: 'var(--amber)', marginTop: 4 }}>Exceeds 10% — flagged for manager review.</div>}

            {discAmount > 0 && (
              <>
                <label>Discount reason (required)</label>
                <input value={reason} onChange={(e) => setReason(e.target.value)} />
              </>
            )}

            <label>Notes (optional)</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="PO reference or delivery note" />

            <div style={{ margin: '14px 0', paddingTop: 10, borderTop: '1px solid var(--line)' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted">Subtotal</span>
                <span>{money(subtotal)}</span>
              </div>
              {discAmount > 0 && (
                <div className="row" style={{ justifyContent: 'space-between', color: 'var(--bad)' }}>
                  <span>Discount</span>
                  <span>−{money(discAmount)}</span>
                </div>
              )}
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
                <b>Total</b>
                <span className="stat" style={{ margin: 0 }}>{money(total)}</span>
              </div>
            </div>

            <button className="btn" style={{ width: '100%' }} disabled={!cart.length || busy} onClick={checkout}>
              {busy ? 'Processing…' : docType === 'quotation' ? 'Save Quotation' : 'Complete Sale'}
            </button>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="card">
          <div className="row" style={{ marginBottom: 12 }}>
            <h2 style={{ flex: 1, margin: 0 }}>Recent Invoices &amp; Quotations</h2>
            <select style={{ width: 'auto' }} value={filterType} onChange={(e) => setFilterType(e.target.value)}>
              <option value="all">All documents</option>
              <option value="invoice">Invoices only</option>
              <option value="quotation">Quotations only</option>
            </select>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Document No</th><th>Type</th><th>Customer</th><th>Date</th><th>Status</th>
                  <th className="num">Total</th><th className="num">Balance</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.invoice_no}</b></td>
                    <td><span className={`tag ${s.type === 'quotation' ? 'blue' : ''}`}>{s.type}</span></td>
                    <td>{s.company_name || 'Walk-in'}</td>
                    <td>{String(s.created_at).slice(0, 10)}</td>
                    <td>
                      {s.type === 'quotation' ? (
                        <span className="tag amber">awaiting approval</span>
                      ) : (
                        <span className={`tag ${s.payment_status === 'paid' ? 'green' : s.payment_status === 'partial' ? 'blue' : 'amber'}`}>
                          {s.payment_status} ({s.payment_method})
                        </span>
                      )}
                    </td>
                    <td className="num">{money(s.total)}</td>
                    <td className="num">{s.type === 'invoice' ? money(s.remaining_balance) : '—'}</td>
                    <td>
                      <div className="row">
                        <button className="btn alt sm" onClick={() => openPdf(`/invoices/${s.id}.pdf`).catch((e) => setErr(e.message))}>PDF</button>
                        {s.customer_email && (
                          <button className="btn alt sm" onClick={() => emailDoc(s.id)}>Email</button>
                        )}
                        {s.type === 'quotation' && ['admin', 'manager', 'cashier'].includes(user.role) && (
                          <>
                            <select
                              style={{ width: 'auto', padding: 4 }}
                              value={convertPay[s.id] || 'cash'}
                              onChange={(e) => setConvertPay({ ...convertPay, [s.id]: e.target.value })}
                            >
                              <option value="cash">Cash</option>
                              <option value="credit">Credit</option>
                            </select>
                            <button className="btn sm" disabled={busy} onClick={() => convertQuotation(s)}>Convert</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!sales.length && <tr><td colSpan="8" className="muted">No documents found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
