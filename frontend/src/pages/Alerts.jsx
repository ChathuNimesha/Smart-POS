import { useEffect, useState } from 'react';
import { api } from '../api';

const colour = { low_stock: 'amber', expiry_risk: 'red', slow_moving: '', review: 'amber' };
export default function Alerts({ user }) {
  const [d, setD] = useState({ alerts: [] }); const [err, setErr] = useState('');
  const load = () => api('/alerts').then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const refresh = async () => { await api('/alerts/refresh', { method: 'POST' }); load(); };
  const resolve = async (id) => { await api(`/alerts/${id}/resolve`, { method: 'POST' }); load(); };
  return (<div className="card"><div className="row"><h2 style={{ flex: 1 }}>Open alerts</h2>
    {['admin', 'manager'].includes(user.role) && <button className="btn" onClick={refresh}>Re-check now</button>}</div>
    <p className="muted">{d.note}</p>{err && <div className="err">{err}</div>}
    <table><tbody>{d.alerts.map((a) => <tr key={a.id}><td><span className={`tag ${colour[a.type]}`}>{a.type.replace('_', ' ')}</span></td><td>{a.message}</td>
      <td><button className="btn alt sm" onClick={() => resolve(a.id)}>Resolve</button></td></tr>)}</tbody></table>
    {!d.alerts.length && <p className="muted">No open alerts.</p>}</div>);
}
