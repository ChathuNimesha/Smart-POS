import { useEffect, useState } from 'react';
import { api, money } from '../api';
import { toast } from '../components/Toast.jsx';
import { isEmail, nonNegativeNumber, requiredText } from '../validation';

const blank = {
  company_name: '',
  contact_person: '',
  email: '',
  phone: '',
  address: '',
  credit_limit: 0,
  credit_days: 30,
  marketing_consent: false,
};

export default function Customers() {
  const [tab, setTab] = useState('directory');
  const [rows, setRows] = useState([]);
  const [perf, setPerf] = useState([]);
  const [q, setQ] = useState('');
  const [f, setF] = useState(blank);
  const [editingId, setEditingId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [err, setErr] = useState('');

  const load = () => {
    api('/customers?q=' + encodeURIComponent(q)).then(setRows).catch((e) => setErr(e.message));
  };
  const loadPerf = () => {
    api('/customers/performance').then(setPerf).catch((e) => setErr(e.message));
  };

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (tab === 'performance') loadPerf();
  }, [tab]);

  const save = async () => {
    setErr('');
    if (!requiredText(f.company_name)) {
      const message = 'Company name is required';
      setErr(message); toast.error(message); return;
    }
    if (!isEmail(f.email)) {
      const message = 'Enter a valid email address';
      setErr(message); toast.error(message); return;
    }
    if (!nonNegativeNumber(f.credit_limit) || !Number.isInteger(Number(f.credit_days)) || Number(f.credit_days) < 0) {
      const message = 'Credit limit and credit days must be valid non-negative numbers';
      setErr(message); toast.error(message); return;
    }
    try {
      if (editingId) {
        await api(`/customers/${editingId}`, { method: 'PUT', body: f });
        toast.success('Customer updated');
      } else {
        await api('/customers', { method: 'POST', body: f });
        toast.success('Customer created');
      }
      setF(blank);
      setEditingId(null);
      load();
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    }
  };

  const startEdit = (c) => {
    setTab('directory');
    setEditingId(c.id);
    setF({
      company_name: c.company_name || '',
      contact_person: c.contact_person || '',
      email: c.email || '',
      phone: c.phone || '',
      address: c.address || '',
      credit_limit: c.credit_limit ?? 0,
      credit_days: c.credit_days ?? 30,
      marketing_consent: !!c.marketing_consent,
    });
  };

  const viewHistory = async (c) => {
    setErr('');
    try { setSelected(await api(`/customers/${c.id}`)); }
    catch (e) { setErr(e.message); }
  };

  const consent = async (c, v) => {
    setErr('');
    try {
      await api(`/customers/${c.id}/consent`, { method: 'POST', body: { consent: v } });
      toast.info(v ? `Consent recorded for ${c.company_name}` : `Opted out ${c.company_name}`);
      load();
    } catch (e) { setErr(e.message); }
  };

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <div className="tabs">
        <button className={`tab ${tab === 'directory' ? 'on' : ''}`} onClick={() => setTab('directory')}>Customer Directory</button>
        <button className={`tab ${tab === 'performance' ? 'on' : ''}`} onClick={() => setTab('performance')}>Customer Performance</button>
      </div>

      {err && <div className="err">{err}</div>}

      {tab === 'directory' && (
        <div className="two">
          <div className="card">
            <div className="row" style={{ marginBottom: 10 }}>
              <h2 style={{ flex: 1, margin: 0 }}>Customers</h2>
              <input style={{ maxWidth: 260 }} placeholder="Search company, contact, email…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Company</th><th>Contact</th><th>Email</th><th className="num">Balance / Limit</th><th>Marketing</th><th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td><b>{c.company_name}</b></td>
                      <td>{c.contact_person || '—'}</td>
                      <td>{c.email || '—'}</td>
                      <td className="num">
                        {money(c.unpaid_balance)}
                        <div className="muted">{Number(c.credit_limit) > 0 ? `/ ${money(c.credit_limit)}` : `${c.credit_days}d`}</div>
                      </td>
                      <td>
                        {c.marketing_consent
                          ? <span className="tag green">Consented</span>
                          : <span className="tag">{c.unsubscribed_at ? 'Unsubscribed' : 'No consent'}</span>}{' '}
                        <button className="btn alt sm" onClick={() => consent(c, !c.marketing_consent)}>
                          {c.marketing_consent ? 'Opt out' : 'Consent'}
                        </button>
                      </td>
                      <td>
                        <div className="row">
                          <button className="btn alt sm" onClick={() => startEdit(c)}>Edit</button>
                          <button className="btn alt sm" onClick={() => viewHistory(c)}>Scorecard</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="row">
              <h2 style={{ flex: 1, margin: 0 }}>{editingId ? 'Edit customer' : 'New customer'}</h2>
              {editingId && <button className="btn alt sm" onClick={() => { setEditingId(null); setF(blank); }}>Cancel</button>}
            </div>
            <label>Company name</label><input value={f.company_name} onChange={set('company_name')} />
            <label>Contact person</label><input value={f.contact_person} onChange={set('contact_person')} />
            <label>Email</label><input type="email" value={f.email} onChange={set('email')} />
            <label>Phone</label><input value={f.phone} onChange={set('phone')} />
            <label>Address</label><textarea value={f.address} onChange={set('address')} />
            <div className="row">
              <div style={{ flex: 1 }}><label>Credit limit (Rs)</label><input type="number" min="0" step="0.01" value={f.credit_limit} onChange={set('credit_limit')} /></div>
              <div style={{ flex: 1 }}><label>Credit days</label><input type="number" min="0" value={f.credit_days} onChange={set('credit_days')} /></div>
            </div>
            {!editingId && (
              <label className="row" style={{ marginTop: 10 }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={f.marketing_consent} onChange={(e) => setF({ ...f, marketing_consent: e.target.checked })} />
                Customer agreed to receive promotional emails
              </label>
            )}
            <p><button className="btn" onClick={save}>{editingId ? 'Save changes' : 'Create customer'}</button></p>
          </div>
        </div>
      )}

      {tab === 'performance' && (
        <div className="card">
          <h2>Customer-Wise Performance &amp; Payment Health</h2>
          <p className="muted">Track revenue contribution, order frequency, average order value, credit utilization, and overdue invoices per customer.</p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Customer</th><th className="num">Invoices</th><th className="num">90d Revenue</th>
                  <th className="num">Lifetime</th><th className="num">Avg Order</th>
                  <th>Credit Utilization</th><th>Health</th><th>Last Order</th><th />
                </tr>
              </thead>
              <tbody>
                {perf.map((c) => {
                  const util = c.credit_utilization_pct ?? 0;
                  return (
                    <tr key={c.id}>
                      <td><b>{c.company_name}</b><div className="muted">{c.email || '—'}</div></td>
                      <td className="num">{c.invoice_count} {c.quotation_count > 0 ? <span className="muted">(+{c.quotation_count}q)</span> : ''}</td>
                      <td className="num">{money(c.revenue_90_days)}</td>
                      <td className="num"><b>{money(c.total_revenue)}</b></td>
                      <td className="num">{money(c.avg_order_value)}</td>
                      <td style={{ minWidth: 145 }}>
                        <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                          <span>{money(c.unpaid_balance)}</span>
                          {c.credit_utilization_pct !== null && <span className="muted">{c.credit_utilization_pct}%</span>}
                        </div>
                        {c.credit_utilization_pct !== null && (
                          <div className="meter-track">
                            <div className={`meter-fill ${util > 85 ? 'bad' : util > 60 ? 'warn' : 'ok'}`} style={{ width: `${Math.min(100, util)}%` }} />
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`tag ${c.payment_health === 'Overdue' ? 'red' : c.payment_health === 'Balance Due' ? 'amber' : 'green'}`}>
                          {c.payment_health}{c.overdue_count > 0 ? ` (${c.overdue_count})` : ''}
                        </span>
                      </td>
                      <td>{c.last_order_at ? String(c.last_order_at).slice(0, 10) : '—'}</td>
                      <td><button className="btn alt sm" onClick={() => viewHistory(c)}>Scorecard</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selected && (
        <div className="card fade-in">
          <div className="row" style={{ marginBottom: 8 }}>
            <h3 style={{ flex: 1, margin: 0 }}>Customer Scorecard — {selected.company_name}</h3>
            <button className="btn alt sm" onClick={() => setSelected(null)}>Close</button>
          </div>
          <div className="muted" style={{ marginBottom: 10 }}>
            Lifetime Revenue: <b>{money(selected.total_revenue)}</b> · Invoices: <b>{selected.invoice_count}</b> ·
            Unpaid Balance: <b>{money(selected.unpaid_balance)}</b> · Overdue: <b>{selected.overdue_count}</b>
          </div>
          <div className="two">
            <div>
              <h4>Recent Invoices &amp; Quotations</h4>
              <table>
                <thead><tr><th>Document</th><th>Type</th><th>Date</th><th>Status</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {selected.recent_sales.map((s) => (
                    <tr key={s.id}>
                      <td>{s.invoice_no}</td><td>{s.type}</td><td>{String(s.created_at).slice(0, 10)}</td>
                      <td>{s.payment_status}</td><td className="num">{money(s.total)}</td>
                    </tr>
                  ))}
                  {!selected.recent_sales.length && <tr><td colSpan="5" className="muted">No orders yet.</td></tr>}
                </tbody>
              </table>
            </div>
            <div>
              <h4>Top Purchased Products</h4>
              <table>
                <thead><tr><th>Product</th><th className="num">Units</th><th className="num">Spend</th></tr></thead>
                <tbody>
                  {(selected.top_products || []).map((tp) => (
                    <tr key={tp.sku}><td>{tp.sku} – {tp.name}</td><td className="num">{tp.qty}</td><td className="num">{money(tp.revenue)}</td></tr>
                  ))}
                  {!(selected.top_products || []).length && <tr><td colSpan="3" className="muted">No product purchases yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
