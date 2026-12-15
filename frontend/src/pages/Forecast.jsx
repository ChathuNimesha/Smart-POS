import { useEffect, useState } from 'react';
import { api } from '../api';
import { toast } from '../components/Toast.jsx';

export default function Forecast({ user }) {
  const [rows, setRows] = useState([]);
  const [ev, setEv] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);

  useEffect(() => {
    api('/forecast').then(setRows).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, []);

  const evaluate = async () => {
    setErr(''); setEvaluating(true);
    try {
      const data = await api('/forecast/evaluate');
      setEv(data);
      toast.info(`Evaluated ${data.products_evaluated} products over ${data.horizon_days} days`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setEvaluating(false);
    }
  };

  const createPoForItem = async (r) => {
    setErr('');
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
      toast.success(`Draft PO #${res.id} created for ${r.suggested_reorder} × ${r.name}`);
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    }
  };

  return (
    <>
      <div className="card">
        <h2>Demand Forecast &amp; Reorder Suggestions</h2>
        <p className="muted">
          Exponential smoothing on 90 days of sales. Suggested reorder covers supplier lead time + 3 safety days, minus sellable stock.
        </p>
        {err && <div className="err">{err}</div>}
        {loading ? (
          <div className="skeleton sk-block" style={{ marginTop: 12 }} />
        ) : (
          <div className="table-scroll" style={{ marginTop: 10 }}>
            <table>
              <thead>
                <tr>
                  <th>Product</th><th>Supplier</th><th className="num">Stock</th>
                  <th className="num">Avg / day</th><th className="num">Lead (d)</th>
                  <th>Coverage vs Lead Demand</th><th className="num">Suggested PO</th><th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const target = Math.max(r.forecast_lead, 1);
                  const coveragePct = Math.min(100, (r.stock / target) * 100);
                  return (
                    <tr key={r.product_id}>
                      <td><b>{r.name}</b> <span className="muted">({r.sku})</span></td>
                      <td>{r.supplier_name || '—'}</td>
                      <td className="num">{r.stock}</td>
                      <td className="num">{r.avg_daily}</td>
                      <td className="num">{r.lead_days}</td>
                      <td style={{ minWidth: 150 }}>
                        <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                          <span className="muted">Lead demand: {r.forecast_lead}</span>
                          <span>{Math.round(coveragePct)}%</span>
                        </div>
                        <div className="meter-track">
                          <div
                            className={`meter-fill ${r.suggested_reorder > 0 ? 'bad' : 'ok'}`}
                            style={{ width: `${coveragePct}%` }}
                          />
                        </div>
                      </td>
                      <td className="num">
                        {r.suggested_reorder > 0 ? <span className="tag red">{r.suggested_reorder}</span> : <span className="tag green">Covered</span>}
                      </td>
                      <td>
                        {r.suggested_reorder > 0 && r.supplier_id && (
                          <button className="btn alt sm" onClick={() => createPoForItem(r)}>Draft PO</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && !err && !rows.length && <div className="card muted">No active products to forecast.</div>}

      {['admin', 'manager'].includes(user.role) && (
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <div style={{ flex: 1 }}>
              <h2 style={{ margin: 0 }}>Forecast Accuracy (14-Day Backtest)</h2>
              <p className="muted" style={{ margin: 0 }}>Compares Exponential Smoothing (SES) against a 28-day moving average baseline.</p>
            </div>
            <button className="btn" disabled={evaluating} onClick={evaluate}>
              {evaluating ? 'Evaluating…' : 'Run 14-day backtest'}
            </button>
          </div>
          {ev && (
            <div className="grid" style={{ marginTop: 12 }}>
              <div className="card kpi-card" style={{ marginBottom: 0 }}>
                <div className="muted">Exponential Smoothing (SES)</div>
                <div className="stat">{ev.ses.wape_pct ?? '—'}% <span className="muted">WAPE</span></div>
                <div className="muted">MAE / day: <b>{ev.ses.mae_per_day}</b> · {ev.products_evaluated} products</div>
              </div>
              <div className="card kpi-card" style={{ marginBottom: 0 }}>
                <div className="muted">28-Day Moving Average (Baseline)</div>
                <div className="stat">{ev.moving_average_28d_baseline.wape_pct ?? '—'}% <span className="muted">WAPE</span></div>
                <div className="muted">MAE / day: <b>{ev.moving_average_28d_baseline.mae_per_day}</b> · {ev.horizon_days}d horizon</div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
