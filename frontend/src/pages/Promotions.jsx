import { useEffect, useState } from 'react';
import { api } from '../api';
import { toast } from '../components/Toast.jsx';

const ruleParams = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return {}; }
};

export default function Promotions() {
  const [tab, setTab] = useState('campaigns');
  const [rules, setRules] = useState([]);
  const [products, setProducts] = useState([]);
  const [edits, setEdits] = useState({});
  const [camps, setCamps] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [logs, setLogs] = useState([]);
  const [recipientCount, setRecipientCount] = useState(0);

  const [goal, setGoal] = useState('');
  const [manual, setManual] = useState({ subject: '', body_html: '' });
  const [editingCamp, setEditingCamp] = useState(null);
  const [tplForm, setTplForm] = useState({ name: '', type: 'promotional', subject: '', body_html: '' });

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    api('/promotions/rules').then((rows) => {
      setRules(rows);
      setEdits((old) => Object.fromEntries(rows.map((r) => [r.id, old[r.id] || ruleParams(r.params)])));
    }).catch((e) => setErr(e.message));
    api('/promotions/campaigns').then(setCamps).catch((e) => setErr(e.message));
    api('/products').then(setProducts).catch((e) => setErr(e.message));
    api('/promotions/recipients-count').then((r) => setRecipientCount(r.count)).catch(() => {});
    api('/promotions/templates').then(setTemplates).catch(() => {});
  };

  useEffect(load, []);
  useEffect(() => {
    if (tab === 'logs') api('/promotions/email-log').then(setLogs).catch((e) => setErr(e.message));
  }, [tab]);

  const act = async (fn, okText) => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const r = await fn();
      const text = okText ? (typeof okText === 'function' ? okText(r) : okText) : '';
      setMsg(text);
      if (text) toast.success(text);
      load();
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    } finally { setBusy(false); }
  };

  const updateParams = (ruleId, patch) => setEdits((old) => ({
    ...old, [ruleId]: { ...(old[ruleId] || {}), ...patch },
  }));

  const saveRule = (rule) => {
    const params = edits[rule.id] || ruleParams(rule.params);
    return act(() => api(`/promotions/rules/${rule.id}`, {
      method: 'PUT',
      body: { active: !!rule.active, requires_approval: !!rule.requires_approval, params },
    }), 'Promotion rule saved');
  };

  const saveCampaignEdit = () => act(async () => {
    if (!editingCamp.subject.trim() || !editingCamp.body_html.trim()) throw new Error('Subject and HTML body are required');
    await api(`/promotions/campaigns/${editingCamp.id}`, {
      method: 'PUT',
      body: { subject: editingCamp.subject, body_html: editingCamp.body_html },
    });
    setEditingCamp(null);
  }, 'Campaign updated');

  const createManualCampaign = () => act(async () => {
    if (!manual.subject.trim() || !manual.body_html.trim()) throw new Error('Subject and HTML body are required');
    await api('/promotions/campaigns', { method: 'POST', body: manual });
    setManual({ subject: '', body_html: '' });
  }, 'Manual draft created below');

  const createTemplate = () => act(async () => {
    if (!tplForm.name.trim() || !tplForm.subject.trim() || !tplForm.body_html.trim()) throw new Error('Template name, subject, and HTML body are required');
    await api('/promotions/templates', { method: 'POST', body: tplForm });
    setTplForm({ name: '', type: 'promotional', subject: '', body_html: '' });
  }, 'Template saved');

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="tabs" style={{ marginBottom: 0, flex: 1 }}>
          <button className={`tab ${tab === 'campaigns' ? 'on' : ''}`} onClick={() => setTab('campaigns')}>Rules & Campaigns</button>
          <button className={`tab ${tab === 'templates' ? 'on' : ''}`} onClick={() => setTab('templates')}>Email Templates</button>
          <button className={`tab ${tab === 'logs' ? 'on' : ''}`} onClick={() => setTab('logs')}>Email Send Log</button>
        </div>
        <span className="tag green">{recipientCount} consented recipients</span>
      </div>

      {err && <div className="err">{err}</div>}
      {msg && <div className="okmsg">{msg}</div>}

      {tab === 'campaigns' && (
        <>
          <div className="card">
            <h2>Automated promotion rules</h2>
            <p className="muted">Rules run daily at 08:00 and create a draft. Promotional emails only go to consented customers after manager approval.</p>
            {rules.map((r) => {
              const params = edits[r.id] || ruleParams(r.params);
              const productIds = Array.isArray(params.product_ids) ? params.product_ids.map(Number) : [];
              const configurable = ['near_expiry', 'slow_moving'].includes(r.trigger_type);
              return (
                <div className="card" key={r.id}>
                  <div className="row"><h3 style={{ flex: 1 }}>{r.name}</h3><span className="tag">{r.trigger_type.replace('_', ' ')}</span></div>
                  <div className="row">
                    <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={!!r.requires_approval} onChange={(e) => act(() => api(`/promotions/rules/${r.id}`, { method: 'PUT', body: { active: !!r.active, requires_approval: e.target.checked, params } }))} />Manager approval required</label>
                    <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={!!r.active} onChange={(e) => act(() => api(`/promotions/rules/${r.id}`, { method: 'PUT', body: { active: e.target.checked, requires_approval: !!r.requires_approval, params } }))} />Active</label>
                  </div>
                  {configurable ? (
                    <>
                      <label>Discount percentage</label>
                      <div className="row">
                        <input aria-label={`${r.name} discount percentage`} type="number" min="0.01" max="100" step="0.01"
                          style={{ maxWidth: 160 }} value={params.discount_pct ?? 15}
                          onChange={(e) => updateParams(r.id, { discount_pct: e.target.value })} />
                        <span>%</span>
                      </div>
                      <label>Products included (leave unchecked to include all matching products)</label>
                      <div className="product-selection">
                        {products.map((p) => (
                          <label className="row" key={p.id}>
                            <input type="checkbox" style={{ width: 'auto' }} checked={productIds.includes(Number(p.id))}
                              onChange={(e) => updateParams(r.id, {
                                product_ids: e.target.checked
                                  ? [...new Set([...productIds, Number(p.id)])]
                                  : productIds.filter((id) => id !== Number(p.id)),
                              })} />
                            {p.sku} — {p.name}
                          </label>
                        ))}
                      </div>
                      <p className="row">
                        <button className="btn" disabled={busy} onClick={() => saveRule(r)}>Save rule</button>
                        <button className="btn alt" disabled={busy} onClick={() => act(() => api(`/promotions/rules/${r.id}/run`, { method: 'POST' }), (x) => x.message || 'Draft created below')}>Run now</button>
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="muted">This rule does not use a product discount.</p>
                      <button className="btn alt sm" disabled={busy}
                        onClick={() => act(() => api(`/promotions/rules/${r.id}/run`, { method: 'POST' }), (x) => x.message || 'Draft created below')}>
                        Run now
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="two">
            <div className="card">
              <h2>AI campaign draft</h2>
              <p className="muted">AI writes a draft from live stock data. Nothing is sent until you approve it.</p>
              <textarea placeholder="e.g. Promote fire extinguishers close to expiry to construction customers" value={goal} onChange={(e) => setGoal(e.target.value)} />
              <p><button className="btn" disabled={busy} onClick={() => act(() => api('/promotions/campaigns/ai-draft', { method: 'POST', body: { goal } }), 'AI draft created below')}>{busy ? 'Working…' : 'Draft with AI'}</button></p>
            </div>
            <div className="card">
              <h2>Manual campaign draft</h2>
              {templates.length > 0 && (
                <select onChange={(e) => {
                  const t = templates.find((x) => String(x.id) === e.target.value);
                  if (t) setManual({ subject: t.subject, body_html: t.body_html });
                }}>
                  <option value="">Load from template…</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
              <label>Subject</label><input value={manual.subject} onChange={(e) => setManual({ ...manual, subject: e.target.value })} />
              <label>Body HTML</label><textarea value={manual.body_html} onChange={(e) => setManual({ ...manual, body_html: e.target.value })} />
              <p><button className="btn alt" disabled={busy || !manual.subject || !manual.body_html} onClick={createManualCampaign}>Save draft</button></p>
            </div>
          </div>

          <div className="card">
            <h2>Campaigns</h2>
            {camps.map((c) => (
              <div key={c.id} className="card">
                <div className="row" style={{ marginBottom: 8 }}>
                  <b style={{ flex: 1 }}>{c.subject}</b>
                  <span className={`tag ${c.status === 'sent' ? 'green' : c.status === 'cancelled' ? 'red' : 'amber'}`}>{c.status.replace('_', ' ')}</span>
                  {c.drafted_by_ai ? <span className="tag blue">AI draft</span> : null}
                  {c.status === 'sent' && <span className="muted">{c.sent_count} sent{c.approved_by_name ? ` · approved by ${c.approved_by_name}` : ''}</span>}
                </div>
                {editingCamp?.id === c.id ? (
                  <>
                    <label>Subject</label>
                    <input value={editingCamp.subject} onChange={(e) => setEditingCamp({ ...editingCamp, subject: e.target.value })} />
                    <label>HTML Body</label>
                    <textarea value={editingCamp.body_html} onChange={(e) => setEditingCamp({ ...editingCamp, body_html: e.target.value })} />
                    <div className="row" style={{ marginTop: 8 }}>
                      <button className="btn sm" disabled={busy} onClick={saveCampaignEdit}>Save changes</button>
                      <button className="btn alt sm" onClick={() => setEditingCamp(null)}>Cancel</button>
                    </div>
                  </>
                ) : (
                  <>
                    <iframe sandbox="" srcDoc={c.body_html} title={`c${c.id}`} />
                    {['pending_approval', 'draft'].includes(c.status) && (
                      <div className="row" style={{ marginTop: 8 }}>
                        <button className="btn sm" disabled={busy} onClick={() => confirm(`Send this campaign to up to ${recipientCount} consented customers?`) && act(() => api(`/promotions/campaigns/${c.id}/approve`, { method: 'POST' }), (r) => `Sent ${r.sent}, skipped ${r.skipped}`)}>Approve & send</button>
                        <button className="btn alt sm" disabled={busy} onClick={() => setEditingCamp({ id: c.id, subject: c.subject, body_html: c.body_html })}>Edit</button>
                        <button className="btn alt sm" disabled={busy} onClick={() => act(() => api(`/promotions/campaigns/${c.id}/cancel`, { method: 'POST' }), 'Campaign cancelled')}>Cancel</button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
            {!camps.length && <p className="muted">No campaigns yet.</p>}
          </div>
        </>
      )}

      {tab === 'templates' && (
        <div className="two">
          <div className="card">
            <h2>Saved email templates</h2>
            {templates.map((t) => (
              <div className="card" key={t.id}>
                <div className="row"><b style={{ flex: 1 }}>{t.name}</b><span className="tag">{t.type}</span></div>
                <div className="muted" style={{ margin: '4px 0' }}>{t.subject}</div>
                <iframe sandbox="" srcDoc={t.body_html} title={`t${t.id}`} />
              </div>
            ))}
            {!templates.length && <p className="muted">No templates yet.</p>}
          </div>
          <div className="card">
            <h2>New template</h2>
            <label>Name</label><input value={tplForm.name} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} />
            <label>Type</label>
            <select value={tplForm.type} onChange={(e) => setTplForm({ ...tplForm, type: e.target.value })}>
              <option value="promotional">Promotional</option>
              <option value="transactional">Transactional</option>
            </select>
            <label>Subject</label><input value={tplForm.subject} onChange={(e) => setTplForm({ ...tplForm, subject: e.target.value })} />
            <label>HTML Body</label><textarea value={tplForm.body_html} onChange={(e) => setTplForm({ ...tplForm, body_html: e.target.value })} />
            <p><button className="btn" disabled={busy || !tplForm.name || !tplForm.subject || !tplForm.body_html} onClick={createTemplate}>Save template</button></p>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="card">
          <h2>Email delivery log</h2>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Customer</th><th>To</th><th>Type</th><th>Subject</th><th>Status</th><th>Sent at</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td>{l.company_name || '—'}</td>
                    <td>{l.to_email}</td>
                    <td><span className="tag">{l.type}</span></td>
                    <td>{l.subject}</td>
                    <td><span className={`tag ${l.status === 'sent' ? 'green' : l.status === 'failed' ? 'red' : 'amber'}`}>{l.status}</span></td>
                    <td className="muted">{l.sent_at ? String(l.sent_at).slice(0, 16).replace('T', ' ') : l.error || '—'}</td>
                  </tr>
                ))}
                {!logs.length && <tr><td colSpan="6" className="muted">No emails logged yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
