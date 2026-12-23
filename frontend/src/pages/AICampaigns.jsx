import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icons } from '../components/Icons.jsx';
import { toast } from '../components/Toast.jsx';

export default function AICampaigns() {
  const [customers, setCustomers] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [type, setType] = useState('promotion');
  const [hint, setHint] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busyGen, setBusyGen] = useState(false);
  const [busySend, setBusySend] = useState(false);
  const [status, setStatus] = useState(null);
  const [logs, setLogs] = useState([]);

  const loadLogs = () => {
    api('/campaigns/logs').then(setLogs).catch(() => {});
  };

  useEffect(() => {
    api('/campaigns/context')
      .then((d) => {
        const list = (d.customers || []).filter((c) => c.email || c.phone);
        setCustomers(list);
      })
      .catch((e) => setStatus({ error: e.message }));
    loadLogs();
  }, []);

  const toggleCustomer = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAll = () => {
    if (selectedIds.length === customers.length) setSelectedIds([]);
    else setSelectedIds(customers.map((c) => c.id));
  };

  const generate = async () => {
    if (busyGen) return;
    setBusyGen(true);
    setStatus(null);
    try {
      const r = await api('/campaigns/generate', {
        method: 'POST',
        body: { type, hint },
      });
      setSubject(r.subject || '');
      setBody(r.body || '');
    } catch (e) {
      setStatus({ error: e.message });
    } finally {
      setBusyGen(false);
    }
  };

  const send = async () => {
    if (busySend) return;
    if (!selectedIds.length) {
      const message = 'Select at least one customer';
      setStatus({ error: message }); toast.error(message); return;
    }
    if (!subject.trim() || !body.trim()) {
      const message = 'Email subject and message body are required';
      setStatus({ error: message }); toast.error(message); return;
    }
    setBusySend(true);
    setStatus(null);
    try {
      const r = await api('/campaigns/send', {
        method: 'POST',
        body: {
          customerIds: selectedIds,
          type: type === 'reminder' ? 'transactional' : 'promotional',
          subject,
          body,
        },
      });
      setStatus({
        ok: `Sent: ${r.sent}, Skipped (no consent/email): ${r.skipped}, Failed: ${r.failed}`,
      });
      toast.success(`Campaign sent: ${r.sent} delivered`);
      loadLogs();
    } catch (e) {
      setStatus({ error: e.message });
    } finally {
      setBusySend(false);
    }
  };

  const sendWhatsApp = () => {
    const selected = customers.filter((c) => selectedIds.includes(c.id) && c.phone);
    if (!selected.length) {
      setStatus({ error: 'Selected customer(s) do not have a phone number.' });
      return;
    }
    const text = encodeURIComponent(`${subject ? `*${subject}*\n\n` : ''}${body}`);
    selected.forEach((c) => {
      const digits = String(c.phone).replace(/[^\d]/g, '');
      if (digits) window.open(`https://wa.me/${digits}?text=${text}`, '_blank', 'noopener,noreferrer');
    });
    setStatus({ ok: `Opened WhatsApp for ${selected.length} customer(s).` });
  };

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="kpi-icon"><Icons.Assistant size={18} /></span>
        <div>
          <h2 style={{ margin: 0 }}>AI Campaigns & Reminders</h2>
          <p className="muted" style={{ margin: 0 }}>
            Generate personalized promotions and customer reminders from live POS data and send via email.
          </p>
        </div>
      </div>

      <div className="row" style={{ gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
        <select value={type} onChange={(e) => setType(e.target.value)} style={{ minWidth: 200 }}>
          <option value="promotion">Promotional Offer</option>
          <option value="reminder">Customer Reorder / Safety Reminder</option>
          <option value="followup">Customer Follow-up</option>
        </select>
        <input
          style={{ flex: 1, minWidth: 240 }}
          placeholder="Optional AI instruction (e.g., 'Highlight 10% off helmets' or 'Remind about annual PPE check')"
          value={hint}
          onChange={(e) => setHint(e.target.value)}
        />
        <button className="btn" disabled={busyGen} onClick={generate}>
          {busyGen ? 'Generating…' : 'Generate with AI'}
        </button>
      </div>

      <div style={{ marginTop: 16 }}>
        <label className="muted" style={{ display: 'block', marginBottom: 4 }}>Email Subject</label>
        <input
          style={{ width: '100%' }}
          placeholder="Subject line…"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
      </div>

      <div style={{ marginTop: 12 }}>
        <label className="muted" style={{ display: 'block', marginBottom: 4 }}>Message Body</label>
        <textarea
          rows={6}
          style={{ width: '100%' }}
          placeholder="Click 'Generate with AI' or write your message here…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </div>

      <div style={{ marginTop: 16 }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <strong>Recipients ({selectedIds.length} selected)</strong>
          <button className="btn alt sm" onClick={selectAll} disabled={!customers.length}>
            {selectedIds.length === customers.length ? 'Deselect All' : 'Select All'}
          </button>
        </div>
        {customers.length === 0 ? (
          <p className="muted">No customers with email addresses found.</p>
        ) : (
          <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid #e3e8ee', borderRadius: 8, padding: 8 }}>
            {customers.map((c) => (
              <label key={c.id} className="row" style={{ gap: 8, padding: '4px 0', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(c.id)}
                  onChange={() => toggleCustomer(c.id)}
                />
                <span>{c.name}</span>
                <span className="muted" style={{ fontSize: 12 }}>({c.email})</span>
                {type === 'promotion' && (!c.marketing_consent || c.unsubscribed_at) && (
                  <span className="muted" style={{ fontSize: 11, color: '#d9480f' }}>no marketing consent</span>
                )}
              </label>
            ))}
          </div>
        )}
      </div>

      {status?.error && <p style={{ color: '#c92a2a', marginTop: 12 }}>{status.error}</p>}
      {status?.ok && <p style={{ color: '#2b8a3e', marginTop: 12 }}>{status.ok}</p>}

      <div className="row" style={{ marginTop: 16, gap: 10 }}>
        <button
          className="btn"
          disabled={busySend || !selectedIds.length || !subject.trim() || !body.trim()}
          onClick={send}
        >
          {busySend ? 'Sending…' : `Send to ${selectedIds.length} Customer(s)`}
        </button>
        <button
          className="btn alt"
          disabled={!selectedIds.length || !body.trim()}
          onClick={sendWhatsApp}
        >
          Send via WhatsApp
        </button>
        <button
          className="btn alt"
          disabled={!body.trim()}
          onClick={() => navigator.clipboard?.writeText(`${subject}\n\n${body}`)}
        >
          Copy Message
        </button>
      </div>

      <div style={{ marginTop: 24, borderTop: '1px solid #e3e8ee', paddingTop: 16 }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Sent Email Monitor</h3>
          <button className="btn alt sm" onClick={loadLogs}>Refresh</button>
        </div>
        {logs.length === 0 ? (
          <p className="muted">No emails logged yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Subject</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td>{l.customer_name ? `${l.customer_name} (${l.to_email})` : l.to_email}</td>
                    <td>{l.subject}</td>
                    <td>{l.type}</td>
                    <td>
                      <span className={`tag ${l.status === 'sent' ? 'green' : 'red'}`} title={l.error || ''}>
                        {l.status || 'pending'}
                      </span>
                    </td>
                    <td className="muted" style={{ fontSize: 12 }}>
                      {l.sent_at ? new Date(l.sent_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
