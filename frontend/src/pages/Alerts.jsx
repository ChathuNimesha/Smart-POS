import { useEffect, useState } from 'react';
import { api } from '../api';
import { toast } from '../components/Toast.jsx';

const META = {
  low_stock: { label: 'Low Stock', tag: 'amber', hint: 'Reorder via Forecast / Purchase Orders' },
  expiry_risk: { label: 'Expiry Risk', tag: 'red', hint: 'Discount via Promotions or Write off if expired' },
  inspection_due: { label: 'Inspection Due', tag: 'amber', hint: 'Schedule safety inspection in Batches' },
  slow_moving: { label: 'Slow Moving', tag: 'blue', hint: 'Run clearance promotion in Promotions' },
  review: { label: 'Review Flag', tag: 'amber', hint: 'Human review for >10% discount, return, or adjustment' },
};

export default function Alerts({ user }) {
  const [d, setD] = useState({ alerts: [], summary: {} });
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

  const run = async (action, okMsg) => {
    setErr(''); setBusy(true);
    try {
      await action();
      if (okMsg) toast.success(okMsg);
      await load();
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const refresh = () => run(() => api('/alerts/refresh', { method: 'POST' }), 'Alerts refreshed from live inventory');
  const acknowledge = (id) => run(() => api(`/alerts/${id}/acknowledge`, { method: 'POST' }), 'Alert acknowledged');
  const resolve = (id) => run(() => api(`/alerts/${id}/resolve`, { method: 'POST' }), 'Alert resolved');

  const sum = d.summary || {};

  return (
    <>
      <div className="grid">
        {Object.entries(META).map(([key, info]) => {
          const active = type === key;
          return (
            <div
              key={key}
              className="card kpi-card"
              style={{
                cursor: 'pointer',
                borderColor: active ? 'var(--brand)' : undefined,
                boxShadow: active ? '0 0 0 3px rgba(234, 88, 12, 0.16)' : undefined,
              }}
              onClick={() => { setStatus('open'); setType(active ? '' : key); }}
            >
              <div className="row">
                <span className={`tag ${info.tag}`}>{info.label}</span>
                <span className="muted" style={{ marginLeft: 'auto', fontSize: 11.5 }}>{active ? 'Filtered' : 'Filter'}</span>
              </div>
              <div className="stat" style={{ marginTop: 8 }}>{sum[key] || 0}</div>
              <div className="muted">{info.hint}</div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <h2 style={{ flex: 1, margin: 0 }}>Alerts &amp; Compliance Queue</h2>
          <select style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Open</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved</option>
            <option value="all">All</option>
          </select>
          <select style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {Object.entries(META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          {['admin', 'manager'].includes(user.role) && (
            <button className="btn" disabled={busy} onClick={refresh}>
              {busy ? 'Checking…' : 'Re-check now'}
            </button>
          )}
        </div>
        <p className="muted">
          {d.note} Automated checks run daily at 07:30, and review alerts trigger immediately on &gt;10% discounts, manual stock adjustments, or returns.
        </p>
        {err && <div className="err">{err}</div>}

        {loading ? (
          <div className="skeleton sk-block" style={{ marginTop: 10 }} />
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Type</th><th>Message</th><th>Recommended Action</th><th>Status</th><th>Created</th><th /></tr></thead>
              <tbody>
                {d.alerts.map((a) => {
                  const info = META[a.type] || { label: a.type, tag: '', hint: 'Review' };
                  return (
                    <tr key={a.id}>
                      <td><span className={`tag ${info.tag}`}>{info.label}</span></td>
                      <td>{a.message}</td>
                      <td className="muted">{info.hint}</td>
                      <td><span className={`tag ${a.status === 'resolved' ? 'green' : ''}`}>{a.status}</span></td>
                      <td className="muted">{String(a.created_at).slice(0, 10)}</td>
                      <td>
                        <div className="row">
                          {a.status === 'open' && (
                            <button className="btn alt sm" disabled={busy} onClick={() => acknowledge(a.id)}>Acknowledge</button>
                          )}
                          {a.status !== 'resolved' && (
                            <button className="btn sm" disabled={busy} onClick={() => resolve(a.id)}>Resolve</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !err && !d.alerts.length && (
          <p className="muted">No matching alerts.</p>
        )}
      </div>
    </>
  );
}
