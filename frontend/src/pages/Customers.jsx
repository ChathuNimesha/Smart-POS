import { useEffect, useState } from 'react';
import { api, money } from '../api';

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
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [f, setF] = useState(blank);
  const [editingId, setEditingId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const load = () => {
    api('/customers?q=' + encodeURIComponent(q)).then(setRows).catch((e) => setErr(e.message));
  };

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [q]);

  const save = async () => {
    setErr(''); setOk('');
    try {
      if (editingId) {
        await api(`/customers/${editingId}`, { method: 'PUT', body: f });
        setOk('Customer updated');
      } else {
        await api('/customers', { method: 'POST', body: f });
        setOk('Customer created');
      }
      setF(blank);
      setEditingId(null);
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  const startEdit = (c) => {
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
      load();
    } catch (e) { setErr(e.message); }
  };

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="two">
      <div>
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h2 style={{ flex: 1, margin: 0 }}>Customers</h2>
            <input style={{ maxWidth: 260 }} placeholder="Search company, contact, email…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {err && <div className="err">{err}</div>}
          {ok && <div className="okmsg">{ok}</div>}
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
                        <button className="btn alt sm" onClick={() => viewHistory(c)}>Orders</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {selected && (
          <div className="card">
            <div className="row">
              <h3 style={{ flex: 1 }}>Recent orders — {selected.company_name}</h3>
              <button className="btn alt sm" onClick={() => setSelected(null)}>Close</button>
            </div>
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
        )}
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
          <div style={{ flex: 1 }}><label>Credit limit</label><input type="number" min="0" value={f.credit_limit} onChange={set('credit_limit')} /></div>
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
  );
}
