import { useEffect, useState } from 'react';
import { api, money, openPdf } from '../api';

const addDaysYmd = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + Number(days || 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function POS({ user }) {
  const [tab, setTab] = useState('register');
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
          setErr(`Only ${maxStock} sellable units available for ${p.name}`);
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
    let qty = Math.max(1, parseInt(rawQty, 10) || 1);
    if (docType === 'invoice' && qty > maxStock) qty = maxStock;
    setCart((c) => c.map((i) => (i.id === id ? { ...i, qty } : i)));
  };

  const handleScanEnter = (e) => {
    if (e.key !== 'Enter') return;
    const exact = products.find((p) => p.sku.toLowerCase() === q.trim().toLowerCase());
    if (exact && (docType === 'quotation' || Number(exact.stock) > 0)) {
      add(exact);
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
      setCart([]);
      setDisc('');
      setReason('');
      setNotes('');
      loadCustomers();
    } catch (e) {
      setErr(e.message);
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
      loadSales();
      loadCustomers();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const emailDoc = async (saleId) => {
    setErr('');
    try {
      await api(`/sales/${saleId}/send-email`, { method: 'POST', body: { kind: 'document' } });
      alert('Email sent / logged.');
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <>
      <div className="tabs">
        <button className={`tab ${tab === 'register' ? 'on' : ''}`} onClick={() => setTab('register')}>POS Register</button>
        <button className={`tab ${tab === 'history' ? 'on' : ''}`} onClick={() => setTab('history')}>Invoices & Quotations</button>
      </div>

      {err && <div className="err">{err}</div>}
      {msg && (
        <div className="okmsg row">
          <span>{msg.type === 'quotation' ? 'Quotation' : 'Invoice'} <b>{msg.invoice_no}</b> saved.</span>
          <button className="btn alt sm" onClick={() => openPdf(`/invoices/${msg.sale_id}.pdf`).catch((e) => setErr(e.message))}>
            Open PDF
          </button>
        </div>
      )}

      {tab === 'register' && (
        <div className="two">
          <div className="card">
            <h2>Products</h2>
            <input
              placeholder="Search name, category, or scan SKU + Enter…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={handleScanEnter}
            />
            <div className="table-scroll" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>SKU</th><th>Name</th><th>Cert</th><th className="num">Price</th><th className="num">Stock</th><th /></tr></thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td>{p.sku}</td>
                      <td>{p.name}</td>
                      <td>{p.standard_cert || '—'}</td>
                      <td className="num">{money(p.sell_price)}</td>
                      <td className="num">
                        {Number(p.stock) <= p.reorder_level
                          ? <span className="tag red">{p.stock}</span>
                          : p.stock}
                        {Number(p.expired_stock) > 0 && <span className="tag amber" style={{ marginLeft: 4 }}>+{p.expired_stock} exp</span>}
                      </td>
                      <td>
                        <button
                          className="btn sm"
                          disabled={docType === 'invoice' && Number(p.stock) < 1}
                          onClick={() => add(p)}
                        >
                          Add
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="row" style={{ marginBottom: 6 }}>
              <div style={{ flex: 1 }}>
                <h2 style={{ margin: 0 }}>{docType === 'quotation' ? 'New Quotation' : 'New Invoice'}</h2>
                {nextDocNo && <span className="muted">Next No: <b>{nextDocNo}</b></span>}
              </div>
              <select style={{ width: 'auto' }} value={docType} onChange={(e) => setDocType(e.target.value)}>
                <option value="invoice">Invoice (UNIN_)</option>
                <option value="quotation">Quotation (UNQU_)</option>
              </select>
            </div>

            {docType === 'quotation' && (
              <div className="tag blue" style={{ display: 'block', marginBottom: 10, padding: '6px 10px' }}>
                Quotation mode saves a formal price quote without deducting stock. Convert it to an invoice once the customer confirms.
              </div>
            )}

            {cart.map((i) => (
              <div className="row" key={i.id} style={{ marginBottom: 6 }}>
                <span style={{ flex: 1 }}>{i.name} <span className="muted">({money(i.sell_price)})</span></span>
                <input type="number" min="1" max={docType === 'invoice' ? i.stock : undefined} style={{ width: 68 }} value={i.qty} onChange={(e) => setQty(i.id, e.target.value)} />
                <button className="btn alt sm" onClick={() => setCart(cart.filter((c) => c.id !== i.id))}>✕</button>
              </div>
            ))}
            {!cart.length && <p className="muted">Cart is empty — click Add or scan SKU.</p>}

            <label>Customer {pay === 'credit' && '(required for credit)'}</label>
            <select value={customer} onChange={(e) => onCustomerChange(e.target.value)}>
              <option value="">Walk-in customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.company_name}</option>
              ))}
            </select>
            {selectedCustomer && (
              <div className="muted" style={{ marginTop: 4 }}>
                Credit limit: {Number(selectedCustomer.credit_limit) > 0 ? money(selectedCustomer.credit_limit) : 'No limit'} |
                Outstanding: {money(selectedCustomer.unpaid_balance)}
              </div>
            )}

            {docType === 'invoice' && (
              <>
                <label>Payment method</label>
                <select value={pay} onChange={(e) => onPayChange(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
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

            <label>Discount</label>
            <div className="row">
              <select style={{ width: 90 }} value={discMode} onChange={(e) => setDiscMode(e.target.value)}>
                <option value="amount">Amt</option>
                <option value="pct">%</option>
              </select>
              <input style={{ flex: 1 }} type="number" min="0" step="0.01" value={disc} onChange={(e) => setDisc(e.target.value)} />
            </div>
            {discPct > 10 && <div className="muted" style={{ color: '#9c6b00' }}>Discount exceeds 10% — will be flagged for review.</div>}

            {discAmount > 0 && (
              <>
                <label>Discount reason (required)</label>
                <input value={reason} onChange={(e) => setReason(e.target.value)} />
              </>
            )}

            <label>Notes (optional)</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="PO reference or delivery note" />

            <p>
              Subtotal {money(subtotal)} {discAmount > 0 && `− ${money(discAmount)}`}
              <br />
              <span className="stat">{money(total)}</span>
            </p>
            <button className="btn" style={{ width: '100%' }} disabled={!cart.length || busy} onClick={checkout}>
              {busy ? 'Processing…' : docType === 'quotation' ? 'Save Quotation' : 'Complete Sale'}
            </button>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="card">
          <div className="row" style={{ marginBottom: 12 }}>
            <h2 style={{ flex: 1, margin: 0 }}>Recent Invoices & Quotations</h2>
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
                              <option value="card">Card</option>
                              <option value="credit">Credit</option>
                            </select>
                            <button className="btn sm" disabled={busy} onClick={() => convertQuotation(s)}>Convert to Invoice</button>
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
