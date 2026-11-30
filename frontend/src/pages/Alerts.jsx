import { useEffect, useState } from 'react';
import { api } from '../api';

const colour = { low_stock: 'amber', expiry_risk: 'red', slow_moving: '', review: 'amber' };
export default function Alerts({ user }) {
  const [d, setD] = useState({ alerts: [] }); const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const load = async () => {
    setErr('');
    try { setD(await api('/alerts')); }
    catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const run = async (action) => {
    setErr(''); setBusy(true);
    try { await action(); await load(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const refresh = () => run(() => api('/alerts/refresh', { method: 'POST' }));
  const resolve = (id) => run(() => api(`/alerts/${id}/resolve`, { method: 'POST' }));
  return (<div className="card"><div className="row"><h2 style={{ flex: 1 }}>Open alerts</h2>
    {['admin', 'manager'].includes(user.role) && <button className="btn" disabled={busy} onClick={refresh}>{busy ? 'Checking…' : 'Re-check now'}</button>}</div>
    <p className="muted">{d.note}</p>{err && <div className="err">{err}</div>}
    <table><tbody>{d.alerts.map((a) => <tr key={a.id}><td><span className={`tag ${colour[a.type]}`}>{a.type.replace('_', ' ')}</span></td><td>{a.message}</td>
      <td><button className="btn alt sm" disabled={busy} onClick={() => resolve(a.id)}>Resolve</button></td></tr>)}</tbody></table>
    {loading && <p className="muted">Loading alerts…</p>}
    {!loading && !err && !d.alerts.length && <p className="muted">No open alerts. Managers can re-check now to generate alerts from current stock and sales.</p>}</div>);
}
