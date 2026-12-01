const { ymd } = require('./fefo');

const sma = (arr, n) => { const s = arr.slice(-n); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0; };
function ses(arr, alpha = 0.2) {            // simple exponential smoothing -> daily demand rate
  if (!arr.length) return 0;
  let level = arr[0];
  for (let i = 1; i < arr.length; i++) level = alpha * arr[i] + (1 - alpha) * level;
  return level;
}

function dailySeries(map, days, end = new Date()) {   // map: {'YYYY-MM-DD': qty} -> oldest..newest
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end); d.setDate(d.getDate() - i);
    out.push(Number(map[ymd(d)] || 0));
  }
  return out;
}

function reorderSuggestion({ daily, leadDays, stock, safetyDays = 3 }) {
  return Math.max(0, Math.ceil(daily * (leadDays + safetyDays)) - stock);
}

/** Hold out the last `horizon` days, predict them from the rest, return absolute error and actual total. */
function backtest(series, horizon = 14, method = (s) => ses(s)) {
  const train = series.slice(0, -horizon), test = series.slice(-horizon);
  const pred = method(train);
  return { absErr: test.reduce((a, v) => a + Math.abs(v - pred), 0), actual: test.reduce((a, v) => a + v, 0), n: test.length };
}

async function computeForecasts({ days = 90 } = {}) {
  const pool = require('../db');
  const [products] = await pool.query(
    `SELECT p.id,p.name,p.sku,p.cost_price,p.reorder_level,p.supplier_id,
            s.name AS supplier_name, COALESCE(s.lead_time_days,7) AS lead_days,
            COALESCE((SELECT SUM(quantity_remaining) FROM stock_batches b
                      WHERE b.product_id=p.id AND (b.expiry_date IS NULL OR b.expiry_date >= CURDATE())),0) stock
     FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.active=1`);
  const [rows] = await pool.query(
    `SELECT si.product_id pid, DATE_FORMAT(s.created_at,'%Y-%m-%d') d, SUM(si.quantity) q
     FROM sale_items si JOIN sales s ON s.id=si.sale_id
     WHERE s.type='invoice' AND s.created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY) GROUP BY si.product_id, d`, [days - 1]);
  const byProduct = {};
  rows.forEach((r) => { (byProduct[r.pid] ||= {})[r.d] = Number(r.q); });
  return products.map((p) => {
    const series = dailySeries(byProduct[p.id] || {}, days);
    const daily = ses(series);
    const stock = Number(p.stock);
    return {
      product_id: p.id, name: p.name, sku: p.sku, cost_price: Number(p.cost_price),
      supplier_id: p.supplier_id, supplier_name: p.supplier_name,
      stock, lead_days: p.lead_days,
      avg_daily: +daily.toFixed(2), forecast_lead: +(daily * p.lead_days).toFixed(1),
      suggested_reorder: reorderSuggestion({ daily, leadDays: p.lead_days, stock }), series,
    };
  });
}

module.exports = { sma, ses, dailySeries, reorderSuggestion, backtest, computeForecasts };
