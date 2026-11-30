import { useEffect, useState } from 'react';
import { api } from '../api';

export default function Forecast({ user }) {
  const [rows, setRows] = useState([]); const [ev, setEv] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api('/forecast').then(setRows).catch((e) => setErr(e.message)); }, []);
  return (<>
    <div className="card"><h2>Demand forecast & reorder suggestions</h2>
      <p className="muted">Exponential smoothing on 90 days of sales. Suggested reorder covers lead time + 3 safety days, minus current stock.</p>
      {err && <div className="err">{err}</div>}
      <table><thead><tr><th>Product</th><th>Stock</th><th>Avg / day</th><th>Lead (days)</th><th>Demand in lead time</th><th>Suggested reorder</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.product_id}><td>{r.name}</td><td>{r.stock}</td><td>{r.avg_daily}</td><td>{r.lead_days}</td><td>{r.forecast_lead}</td>
          <td>{r.suggested_reorder > 0 ? <span className="tag red">{r.suggested_reorder}</span> : '—'}</td></tr>)}</tbody></table></div>
    {['admin', 'manager'].includes(user.role) && <div className="card"><h2>Forecast accuracy (backtest)</h2>
      <button className="btn" onClick={() => api('/forecast/evaluate').then(setEv).catch((e) => setErr(e.message))}>Run 14-day backtest</button>
      {ev && <table style={{ marginTop: 12 }}><thead><tr><th>Method</th><th>MAE / day</th><th>WAPE %</th></tr></thead><tbody>
        <tr><td>Exponential smoothing</td><td>{ev.ses.mae_per_day}</td><td>{ev.ses.wape_pct}</td></tr>
        <tr><td>28-day moving average (baseline)</td><td>{ev.moving_average_28d_baseline.mae_per_day}</td><td>{ev.moving_average_28d_baseline.wape_pct}</td></tr></tbody></table>}
      {ev && <p className="muted">{ev.products_evaluated} products evaluated over the last {ev.horizon_days} days.</p>}</div>}
  </>);
}
