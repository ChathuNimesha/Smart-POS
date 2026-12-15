import { useState } from 'react';
import { api } from '../api';
import { Icons } from '../components/Icons.jsx';

const SUGGEST = [
  'What should I reorder first?',
  'Which products are near expiry?',
  'Who are my top customers?',
  'Which invoices are unpaid?',
  'Which products are not selling?',
];

export default function Assistant() {
  const [q, setQ] = useState('');
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(false);

  const ask = async (text) => {
    const question = (text ?? q).trim();
    if (!question || busy) return;
    setBusy(true);
    setQ('');
    try {
      const r = await api('/assistant/ask', { method: 'POST', body: { question } });
      setLog((old) => [{ question, ...r }, ...old]);
    } catch (e) {
      const message = e.message === 'LLM_API_KEY is not configured'
        ? 'AI is not configured. Add a free Gemini/Groq key as LLM_API_KEY (or set LLM_PROVIDER=local) in backend/.env, then restart the backend.'
        : `Error: ${e.message}`;
      setLog((old) => [{ question, answer: message }, ...old]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 6 }}>
        <span className="kpi-icon"><Icons.Assistant size={18} /></span>
        <div>
          <h2 style={{ margin: 0 }}>AI Business Assistant</h2>
          <p className="muted" style={{ margin: 0 }}>Answers are grounded strictly in verified live database queries.</p>
        </div>
      </div>

      <div className="row" style={{ marginTop: 14 }}>
        {SUGGEST.map((s) => (
          <button key={s} className="btn alt sm" disabled={busy} onClick={() => ask(s)}>
            {s}
          </button>
        ))}
      </div>

      <div className="row" style={{ margin: '14px 0 6px' }}>
        <input
          style={{ flex: 1 }}
          placeholder="Ask about sales, low stock, expiring batches, credit invoices, or reorders…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ask()}
        />
        <button className="btn" disabled={busy || !q.trim()} onClick={() => ask()}>
          <Icons.Assistant size={15} />
          <span>{busy ? 'Thinking…' : 'Ask'}</span>
        </button>
      </div>

      {busy && (
        <div className="chat-stream">
          <div className="chat-bot">
            <div className="typing-dots"><span /><span /><span /></div>
          </div>
        </div>
      )}

      {log.length > 0 ? (
        <div className="chat-stream">
          {log.map((m, i) => (
            <div className="chat-turn" key={i}>
              <div className="chat-user">{m.question}</div>
              <div className="chat-bot">
                {m.answer}
                {m.data_used && (
                  <details style={{ marginTop: 10 }}>
                    <summary className="muted" style={{ cursor: 'pointer' }}>Verified data snapshot used</summary>
                    <pre style={{ overflow: 'auto', fontSize: 12, marginTop: 8, background: '#fff', padding: 10, borderRadius: 8, border: '1px solid var(--line)' }}>
                      {JSON.stringify(m.data_used, null, 2)}
                    </pre>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : !busy && (
        <p className="muted" style={{ marginTop: 12 }}>Select a prompt above or ask a custom question to start.</p>
      )}
    </div>
  );
}
