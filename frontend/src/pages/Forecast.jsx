import { useEffect, useState } from 'react';
import { api } from '../api';

export default function Forecast({ user }) {
  const [rows, setRows] = useState([]);
  const [ev, setEv] = useState(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);

  useEffect(() => {
    api('/forecast').then(setRows).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, []);

  const evaluate = async () => {
    setErr(''); setEvaluating(true);
    try { setEv(await api('/forecast/evaluate')); }
    catch (e) { setErr(e.message); }
    finally { setEvaluating(false); }
  };

  const createPoForItem = async (r) => {
    setErr(''); setOk('');
    if (!r.supplier_id) return setErr(`${r.name} has no supplier assigned.`);
    try {
      const res = await api('/purchase-orders', {
        method: 'POST',
        body: {
          supplier_id: r.supplier_id,
          status: 'draft',
          notes: `Auto-suggested reorder for ${r.sku}`,
          items: [{ product_id: r.product_id, quantity: r.suggested_reorder, unit_cost: r.cost_price }],
        },
      });
      setOk(`Created Draft PO #${res.id} for ${r.suggested_reorder} × ${r.name} (${r.supplier_name}).`);
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <>
      <div className="card">
        <h2>Demand forecast & reorder suggestions</h2>
        <p className="muted">
          Exponential smoothing on 90 days of sales. Suggested reorder covers supplier lead time + 3 safety days, minus sellable stock.
        </p>
        {err && <div className="err">{err}</div>}
        {ok && <div className="okmsg">{ok}</div>}
        {loading && <p className="muted">Loading forecasts…</p>}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Product</th><th>Supplier</th><th className="num">Stock</th>
                <th className="num">Avg / day</th><th className="num">Lead (days)</th>
                <th className="num">Demand in lead</th><th className="num">Suggested reorder</th><th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.product_id}>
                  <td>{r.name} <span className="muted">({r.sku})</span></td>
                  <td>{r.supplier_name || '—'}</td>
                  <td className="num">{r.stock}</td>
                  <td className="num">{r.avg_daily}</td>
                  <td className="num">{r.lead_days}</td>
                  <td className="num">{r.forecast_lead}</td>
                  <td className="num">
                    {r.suggested_reorder > 0 ? <span className="tag red">{r.suggested_reorder}</span> : '—'}
                  </td>
                  <td>
                    {r.suggested_reorder > 0 && r.supplier_id && (
                      <button className="btn alt sm" onClick={() => createPoForItem(r)}>Draft PO</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {!loading && !err && !rows.length && <div className="card muted">No active products to forecast.</div>}

      {['admin', 'manager'].includes(user.role) && (
        <div className="card">
          <h2>Forecast accuracy (backtest)</h2>
          <button className="btn" disabled={evaluating} onClick={evaluate}>
            {evaluating ? 'Evaluating…' : 'Run 14-day backtest'}
          </button>
          {ev && (
            <>
              <table style={{ marginTop: 12 }}>
                <thead><tr><th>Method</th><th className="num">MAE / day</th><th className="num">WAPE %</th></tr></thead>
                <tbody>
                  <tr><td>Exponential smoothing</td><td className="num">{ev.ses.mae_per_day}</td><td className="num">{ev.ses.wape_pct ?? '—'}</td></tr>
                  <tr><td>28-day moving average (baseline)</td><td className="num">{ev.moving_average_28d_baseline.mae_per_day}</td><td className="num">{ev.moving_average_28d_baseline.wape_pct ?? '—'}</td></tr>
                </tbody>
              </table>
              <p className="muted">{ev.products_evaluated} products evaluated over the last {ev.horizon_days} days.</p>
            </>
          )}
        </div>
      )}
    </>
  );
}
