import { useEffect, useState } from 'react';
import { api } from '../api';

const colour = {
  low_stock: 'amber',
  expiry_risk: 'red',
  inspection_due: 'amber',
  slow_moving: 'blue',
  review: 'amber',
};

export default function Alerts({ user }) {
  const [d, setD] = useState({ alerts: [] });
  const [status, setStatus] = useState('open');
  const [type, setType] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setErr('');
    try {
      const qs = new URLSearchParams({ status });
      if (type) qs.set('type', type);
      setD(await api(`/alerts?${qs.toString()}`));
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [status, type]);

  const run = async (action) => {
    setErr(''); setBusy(true);
    try { await action(); await load(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const refresh = () => run(() => api('/alerts/refresh', { method: 'POST' }));
  const acknowledge = (id) => run(() => api(`/alerts/${id}/acknowledge`, { method: 'POST' }));
  const resolve = (id) => run(() => api(`/alerts/${id}/resolve`, { method: 'POST' }));

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 style={{ flex: 1, margin: 0 }}>Alerts & Compliance</h2>
        <select style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">Open</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="resolved">Resolved</option>
          <option value="all">All</option>
        </select>
        <select style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          <option value="low_stock">Low stock</option>
          <option value="expiry_risk">Expiry risk</option>
          <option value="inspection_due">Inspection due</option>
          <option value="slow_moving">Slow moving</option>
          <option value="review">Review</option>
        </select>
        {['admin', 'manager'].includes(user.role) && (
          <button className="btn" disabled={busy} onClick={refresh}>
            {busy ? 'Checking…' : 'Re-check now'}
          </button>
        )}
      </div>
      <p className="muted">{d.note}</p>
      {err && <div className="err">{err}</div>}
      <div className="table-scroll">
        <table>
          <thead><tr><th>Type</th><th>Message</th><th>Status</th><th>Created</th><th /></tr></thead>
          <tbody>
            {d.alerts.map((a) => (
              <tr key={a.id}>
                <td><span className={`tag ${colour[a.type] || ''}`}>{a.type.replace('_', ' ')}</span></td>
                <td>{a.message}</td>
                <td><span className="tag">{a.status}</span></td>
                <td className="muted">{String(a.created_at).slice(0, 10)}</td>
                <td>
                  <div className="row">
                    {a.status === 'open' && (
                      <button className="btn alt sm" disabled={busy} onClick={() => acknowledge(a.id)}>Acknowledge</button>
                    )}
                    {a.status !== 'resolved' && (
                      <button className="btn alt sm" disabled={busy} onClick={() => resolve(a.id)}>Resolve</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {loading && <p className="muted">Loading alerts…</p>}
      {!loading && !err && !d.alerts.length && (
        <p className="muted">No matching alerts.</p>
      )}
    </div>
  );
}
