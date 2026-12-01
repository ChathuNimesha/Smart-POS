import { useState } from 'react';
import { api } from '../api';

const SUGGEST = ['What should I reorder first?', 'Which products are near expiry?', 'Who are my top customers?', 'Which invoices are unpaid?', 'Which products are not selling?'];
export default function Assistant() {
  const [q, setQ] = useState(''); const [log, setLog] = useState([]); const [busy, setBusy] = useState(false);
  const ask = async (text) => {
    const question = (text ?? q).trim(); if (!question) return;
    setBusy(true); setQ('');
    try {
      const r = await api('/assistant/ask', { method: 'POST', body: { question } });
      setLog((old) => [{ question, ...r }, ...old]);
    } catch (e) {
      const message = e.message === 'LLM_API_KEY is not configured'
        ? 'AI is not configured. Add a free Gemini/Groq key as LLM_API_KEY (or set LLM_PROVIDER=local) in backend/.env, then restart the backend.'
        : `Error: ${e.message}`;
      setLog((old) => [{ question, answer: message }, ...old]);
    } finally { setBusy(false); }
  };
  return (<div className="card"><h2>AI business assistant</h2>
    <p className="muted">Answers come only from verified database figures. If the data isn't there, it says so.</p>
    <div className="row">{SUGGEST.map((s) => <button key={s} className="btn alt sm" disabled={busy} onClick={() => ask(s)}>{s}</button>)}</div>
    <div className="row" style={{ margin: '12px 0' }}><input style={{ flex: 1 }} placeholder="Ask about sales, stock, customers…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} />
      <button className="btn" disabled={busy} onClick={() => ask()}>{busy ? 'Thinking…' : 'Ask'}</button></div>
    {log.map((m, i) => <div key={i}><b>{m.question}</b><div className="chat">{m.answer}</div>
      {m.data_used && <details><summary className="muted">Data used</summary><pre style={{ overflow: 'auto', fontSize: 12 }}>{JSON.stringify(m.data_used, null, 2)}</pre></details>}</div>)}
  </div>);
}
