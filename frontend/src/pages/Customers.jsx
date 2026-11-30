import { useEffect, useState } from 'react';
import { api } from '../api';

const blank = { company_name: '', contact_person: '', email: '', phone: '', credit_days: 30, marketing_consent: false };

export default function Customers() {
  const [rows, setRows] = useState([]); const [f, setF] = useState(blank); const [err, setErr] = useState('');
  const load = () => api('/customers').then(setRows).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const save = async () => { setErr(''); try { await api('/customers', { method: 'POST', body: f }); setF(blank); load(); } catch (e) { setErr(e.message); } };
  const consent = async (c, v) => { await api(`/customers/${c.id}/consent`, { method: 'POST', body: { consent: v } }); load(); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="two">
      <div className="card"><h2>Customers</h2>
        <table><thead><tr><th>Company</th><th>Contact</th><th>Email</th><th>Marketing emails</th></tr></thead><tbody>
          {rows.map((c) => <tr key={c.id}><td>{c.company_name}</td><td>{c.contact_person}</td><td>{c.email}</td>
            <td>{c.marketing_consent ? <span className="tag green">Consented</span> : <span className="tag">{c.unsubscribed_at ? 'Unsubscribed' : 'No consent'}</span>}{' '}
              <button className="btn alt sm" onClick={() => consent(c, !c.marketing_consent)}>{c.marketing_consent ? 'Opt out' : 'Record consent'}</button></td></tr>)}
        </tbody></table></div>
      <div className="card"><h2>New customer</h2>
        <label>Company</label><input value={f.company_name} onChange={set('company_name')} />
        <label>Contact person</label><input value={f.contact_person} onChange={set('contact_person')} />
        <label>Email</label><input value={f.email} onChange={set('email')} />
        <label>Phone</label><input value={f.phone} onChange={set('phone')} />
        <label>Credit days</label><input type="number" value={f.credit_days} onChange={set('credit_days')} />
        <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={f.marketing_consent} onChange={(e) => setF({ ...f, marketing_consent: e.target.checked })} />
          Customer agreed to receive promotional emails</label>
        {err && <div className="err">{err}</div>}<button className="btn" onClick={save}>Save</button></div>
    </div>
  );
}
