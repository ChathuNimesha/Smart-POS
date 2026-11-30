import { useEffect, useState } from 'react';
import { api } from '../api';

export default function Promotions() {
  const [rules, setRules] = useState([]); const [camps, setCamps] = useState([]); const [goal, setGoal] = useState('');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const load = () => { api('/promotions/rules').then(setRules).catch((e) => setErr(e.message)); api('/promotions/campaigns').then(setCamps).catch(() => {}); };
  useEffect(load, []);
  const act = async (fn, okText) => { setErr(''); setMsg(''); setBusy(true); try { const r = await fn(); setMsg(okText ? okText(r) : ''); load(); } catch (e) { setErr(e.message); } setBusy(false); };

  return (<>
    {err && <div className="err">{err}</div>}{msg && <div className="okmsg">{msg}</div>}
    <div className="card"><h2>Automated promotion rules</h2>
      <p className="muted">Rules run daily at 08:00 and create a draft. Emails go only to customers who gave consent, and only after a manager approves.</p>
      <table><thead><tr><th>Rule</th><th>Trigger</th><th>Needs approval</th><th>Active</th><th /></tr></thead><tbody>
        {rules.map((r) => <tr key={r.id}><td>{r.name}</td><td>{r.trigger_type}</td>
          <td><input type="checkbox" style={{ width: 'auto' }} checked={!!r.requires_approval} onChange={(e) => act(() => api(`/promotions/rules/${r.id}`, { method: 'PUT', body: { active: r.active, requires_approval: e.target.checked } }))} /></td>
          <td><input type="checkbox" style={{ width: 'auto' }} checked={!!r.active} onChange={(e) => act(() => api(`/promotions/rules/${r.id}`, { method: 'PUT', body: { active: e.target.checked, requires_approval: r.requires_approval } }))} /></td>
          <td><button className="btn alt sm" disabled={busy} onClick={() => act(() => api(`/promotions/rules/${r.id}/run`, { method: 'POST' }), (x) => x.message || 'Draft created below')}>Run now</button></td></tr>)}
      </tbody></table></div>
    <div className="card"><h2>AI campaign draft</h2>
      <p className="muted">The AI writes a draft from live stock data. Nothing is sent until you approve it below.</p>
      <textarea placeholder="e.g. Promote fire extinguishers that are close to expiry to construction customers" value={goal} onChange={(e) => setGoal(e.target.value)} />
      <p><button className="btn" disabled={busy} onClick={() => act(() => api('/promotions/campaigns/ai-draft', { method: 'POST', body: { goal } }), () => 'AI draft created below')}>{busy ? 'Working…' : 'Draft with AI'}</button></p></div>
    <div className="card"><h2>Campaigns</h2>
      {camps.map((c) => <div key={c.id} style={{ marginBottom: 16 }}>
        <div className="row"><b style={{ flex: 1 }}>{c.subject}</b>
          <span className={`tag ${c.status === 'sent' ? 'green' : 'amber'}`}>{c.status.replace('_', ' ')}</span>{c.drafted_by_ai ? <span className="tag">AI draft</span> : null}
          {c.status === 'sent' && <span className="muted">{c.sent_count} sent</span>}</div>
        <iframe sandbox="" srcDoc={c.body_html} title={`c${c.id}`} />
        {c.status === 'pending_approval' && <div className="row" style={{ marginTop: 6 }}>
          <button className="btn" disabled={busy} onClick={() => confirm('Send this campaign to all consented customers?') && act(() => api(`/promotions/campaigns/${c.id}/approve`, { method: 'POST' }), (r) => `Sent ${r.sent}, skipped ${r.skipped}`)}>Approve & send</button>
          <button className="btn alt" onClick={() => act(() => api(`/promotions/campaigns/${c.id}/cancel`, { method: 'POST' }))}>Cancel</button></div>}
      </div>)}
      {!camps.length && <p className="muted">No campaigns yet.</p>}</div>
  </>);
}
