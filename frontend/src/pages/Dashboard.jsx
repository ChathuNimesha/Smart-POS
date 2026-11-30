import { useEffect, useState } from 'react';
import { api, money } from '../api';

export default function Dashboard() {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api('/reports/summary').then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="err">{err}</div>;
  if (!d) return <p>Loading…</p>;
  const max = Math.max(...d.daily.map((x) => x.total), 1);
  const csv = async () => { const r = await api('/reports/sales.csv', { raw: true }); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'sales.csv'; a.click(); };
  return (<>
    <div className="grid">
      {[['Sales today', money(d.today)], ['Last 7 days', money(d.week)], ['Last 30 days', money(d.month)], ['Unpaid invoices', money(d.receivables)], ['Open alerts', d.open_alerts]].map(([k, v]) =>
        <div className="card" key={k}><div className="muted">{k}</div><div className="stat">{v}</div></div>)}
    </div>
    <div className="two">
      <div className="card"><h2>Daily sales (30 days)</h2>
        <div className="bars">{d.daily.map((x) => <div key={x.d} title={`${x.d}: ${money(x.total)}`} style={{ height: `${(x.total / max) * 100}%` }} />)}</div></div>
      <div className="card"><h2>Top products</h2>
        <table><tbody>{d.top.map((t) => <tr key={t.name}><td>{t.name}</td><td>{money(t.revenue)}</td></tr>)}</tbody></table>
        <p><button className="btn alt sm" onClick={csv}>Export sales CSV</button></p></div>
    </div>
  </>);
}
