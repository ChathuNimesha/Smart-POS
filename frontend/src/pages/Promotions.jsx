import { useEffect, useState } from 'react';
import { api } from '../api';

const ruleParams = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return {}; }
};

export default function Promotions() {
  const [rules, setRules] = useState([]); const [products, setProducts] = useState([]); const [edits, setEdits] = useState({});
  const [camps, setCamps] = useState([]); const [goal, setGoal] = useState('');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const load = () => {
    api('/promotions/rules').then((rows) => { setRules(rows); setEdits((old) => Object.fromEntries(rows.map((r) => [r.id, old[r.id] || ruleParams(r.params)]))); }).catch((e) => setErr(e.message));
    api('/promotions/campaigns').then(setCamps).catch((e) => setErr(e.message));
    api('/products').then(setProducts).catch((e) => setErr(e.message));
  };
  useEffect(load, []);
  const act = async (fn, okText) => {
    setErr(''); setMsg(''); setBusy(true);
    try { const r = await fn(); setMsg(okText ? okText(r) : ''); load(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const updateParams = (ruleId, patch) => setEdits((old) => ({
    ...old, [ruleId]: { ...(old[ruleId] || {}), ...patch },
  }));
  const saveRule = (rule) => {
    const params = edits[rule.id] || ruleParams(rule.params);
    return act(() => api(`/promotions/rules/${rule.id}`, { method: 'PUT', body: {
      active: !!rule.active, requires_approval: !!rule.requires_approval, params,
    } }), 'Promotion rule saved');
  };

  return (<>
    {err && <div className="err">{err}</div>}{msg && <div className="okmsg">{msg}</div>}
    <div className="card"><h2>Automated promotion rules</h2>
      <p className="muted">Rules run daily at 08:00 and create a draft. Emails go only to customers who gave consent, and only after a manager approves.</p>
      {rules.map((r) => {
        const params = edits[r.id] || ruleParams(r.params);
        const productIds = Array.isArray(params.product_ids) ? params.product_ids.map(Number) : [];
        const configurable = ['near_expiry', 'slow_moving'].includes(r.trigger_type);
        return <div className="card" key={r.id}>
          <div className="row"><h3 style={{ flex: 1 }}>{r.name}</h3><span className="tag">{r.trigger_type.replace('_', ' ')}</span></div>
          <div className="row">
            <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={!!r.requires_approval} onChange={(e) => act(() => api(`/promotions/rules/${r.id}`, { method: 'PUT', body: { active: !!r.active, requires_approval: e.target.checked, params } }))} />Manager approval required</label>
            <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={!!r.active} onChange={(e) => act(() => api(`/promotions/rules/${r.id}`, { method: 'PUT', body: { active: e.target.checked, requires_approval: !!r.requires_approval, params } }))} />Active</label>
          </div>
          {configurable ? <>
            <label>Discount percentage</label>
            <div className="row"><input aria-label={`${r.name} discount percentage`} type="number" min="0.01" max="100" step="0.01"
              style={{ maxWidth: 180 }} value={params.discount_pct ?? 15}
              onChange={(e) => updateParams(r.id, { discount_pct: e.target.value })} /><span>%</span></div>
            <label>Products included (leave all unchecked to include all matching products)</label>
            <div className="product-selection">
              {products.map((p) => <label className="row" key={p.id}>
                <input type="checkbox" style={{ width: 'auto' }} checked={productIds.includes(Number(p.id))}
                  onChange={(e) => updateParams(r.id, { product_ids: e.target.checked
                    ? [...new Set([...productIds, Number(p.id)])]
                    : productIds.filter((id) => id !== Number(p.id)) })} />
                {p.sku} — {p.name}
              </label>)}
              {!products.length && <span className="muted">No products available.</span>}
            </div>
            <p className="row">
              <button className="btn" disabled={busy} onClick={() => saveRule(r)}>Save rule</button>
              <button className="btn alt" disabled={busy} onClick={() => act(() => api(`/promotions/rules/${r.id}/run`, { method: 'POST' }), (x) => x.message || 'Draft created below')}>Run now</button>
            </p>
          </> : <>
            <p className="muted">This rule does not use a product discount.</p>
            <button className="btn alt sm" disabled={busy}
              onClick={() => act(() => api(`/promotions/rules/${r.id}/run`, { method: 'POST' }), (x) => x.message || 'Draft created below')}>
              Run now
            </button>
          </>}
        </div>;
      })}
      {!rules.length && <p className="muted">No automated rules configured.</p>}
    </div>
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
