import { useEffect, useState } from 'react';
import { api, money } from '../api';

const currentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const monthLabel = (month) => new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, {
  month: 'long', year: 'numeric',
});

const dateLabel = (value) => value ? String(value).slice(0, 10) : '—';
const compactMoney = (value) => new Intl.NumberFormat(undefined, {
  notation: 'compact', maximumFractionDigits: 1,
}).format(value);

function MonthlySalesChart({ daily, label }) {
  const width = 760; const height = 320;
  const margin = { top: 20, right: 18, bottom: 36, left: 64 };
  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;
  const max = Math.max(...daily.map((x) => x.total), 1);
  const x = (day) => margin.left + ((day - 1) / Math.max(daily.length - 1, 1)) * chartWidth;
  const y = (value) => margin.top + (1 - value / max) * chartHeight;
  const points = daily.map((item) => ({ ...item, x: x(item.day), y: y(item.total) }));
  const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const area = `${line} L ${points[points.length - 1].x} ${margin.top + chartHeight} L ${points[0].x} ${margin.top + chartHeight} Z`;
  const ticks = Array.from({ length: 5 }, (_, i) => max * (1 - i / 4));
  const labels = daily.filter((item) => item.day === 1 || item.day % 5 === 0 || item.day === daily.length);

  return (
    <div className="chart-wrap">
      <svg className="sales-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Daily sales for ${label}`}>
        <defs>
          <linearGradient id="sales-area-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#d9480f" stopOpacity=".28" />
            <stop offset="100%" stopColor="#d9480f" stopOpacity=".02" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={margin.left} x2={width - margin.right} y1={y(tick)} y2={y(tick)} stroke="#e3e8ee" />
            <text x={margin.left - 10} y={y(tick) + 4} textAnchor="end" fill="#6b7785" fontSize="12">
              {compactMoney(tick)}
            </text>
          </g>
        ))}
        <path d={area} fill="url(#sales-area-fill)" />
        <path d={line} fill="none" stroke="#d9480f" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((point) => (
          <circle key={point.day} cx={point.x} cy={point.y} r="3" fill="#d9480f">
            <title>Day {point.day}: {money(point.total)}</title>
          </circle>
        ))}
        {labels.map((item) => (
          <text key={item.day} x={x(item.day)} y={height - 10} textAnchor="middle" fill="#6b7785" fontSize="12">
            {item.day}
          </text>
        ))}
      </svg>
    </div>
  );
}

export default function Dashboard() {
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [paymentMessage, setPaymentMessage] = useState('');
  const [payingId, setPayingId] = useState(null);
  const [paymentMethods, setPaymentMethods] = useState({});
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setData(null);
    setLoading(true);
    setErr('');
    api(`/reports/summary?month=${encodeURIComponent(month)}`)
      .then((result) => { if (active) setData(result); })
      .catch((e) => { if (active) setErr(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [month, refreshKey]);

  const markAsPaid = async (invoice) => {
    setErr(''); setPaymentMessage(''); setPayingId(invoice.id);
    try {
      const paymentMethod = paymentMethods[invoice.id] || 'cash';
      await api(`/sales/${invoice.id}/mark-paid`, { method: 'POST', body: { payment_method: paymentMethod } });
      setPaymentMessage(`${invoice.invoice_no} marked as paid.`);
      setRefreshKey((key) => key + 1);
    } catch (e) {
      setErr(e.message);
    } finally {
      setPayingId(null);
    }
  };

  const csv = async () => {
    setErr('');
    try {
      const response = await api('/reports/sales.csv', { raw: true });
      if (!response.ok) throw new Error('Could not export sales CSV');
      const link = document.createElement('a');
      const url = URL.createObjectURL(await response.blob());
      link.href = url;
      link.download = 'sales.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setErr(e.message);
    }
  };

  const label = monthLabel(month);
  const partialCount = data?.outstanding.partial_count || 0;

  return (
    <>
      <div className="dashboard-toolbar">
        <div><h2>Business dashboard</h2><p className="muted">Choose a month to review sales and unpaid invoices.</p></div>
        <label>Reporting month<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      {paymentMessage && <div className="okmsg" role="status">{paymentMessage}</div>}
      {loading && <p className="muted">Loading dashboard…</p>}
      {!loading && data && (
        <>
          <div className="grid">
            {[
              ['Sales total', money(data.sales.total), label],
              ['Invoices', data.sales.invoice_count, `Issued in ${label}`],
              ['Average invoice', money(data.sales.average_invoice), label],
              ['Unpaid invoices', data.unpaid.count, `${money(data.unpaid.total)} due in ${label}`],
              ['Outstanding balance', money(data.outstanding.total), 'All unpaid invoices'],
              ['Open alerts', data.open_alerts, 'Needs review'],
            ].map(([title, value, detail]) => (
              <div className="card" key={title}>
                <div className="muted">{title}</div><div className="stat">{value}</div><div className="muted">{detail}</div>
              </div>
            ))}
          </div>
          {partialCount > 0 && (
            <p className="muted">
              {partialCount} partially paid invoice(s) are excluded from outstanding balances because payment amounts are not recorded.
            </p>
          )}
          <div className="two">
            <div className="card">
              <h2>Daily sales — {label}</h2>
              <MonthlySalesChart daily={data.daily} label={label} />
            </div>
            <div className="card">
              <h2>Top products — {label}</h2>
              {data.top.length ? (
                <table><thead><tr><th>Product</th><th>Units</th><th>Revenue</th></tr></thead><tbody>
                  {data.top.map((item) => (
                    <tr key={item.name}><td>{item.name}</td><td>{item.qty}</td><td>{money(item.revenue)}</td></tr>
                  ))}
                </tbody></table>
              ) : <p className="muted">No product sales in this month.</p>}
              <p><button className="btn alt sm" onClick={csv}>Export sales CSV</button></p>
            </div>
          </div>
          <div className="card">
            <h2>Unpaid invoices — {label}</h2>
            {data.unpaid.invoices.length ? (
              <div className="table-scroll">
                <table><thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Due</th><th>Status</th><th>Outstanding</th><th>Record payment</th></tr></thead><tbody>
                  {data.unpaid.invoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>{invoice.invoice_no}</td><td>{invoice.company_name || 'Walk-in'}</td>
                      <td>{dateLabel(invoice.created_at)}</td><td>{dateLabel(invoice.due_date)}</td>
                      <td><span className={`tag ${invoice.overdue ? 'red' : 'amber'}`}>{invoice.overdue ? 'Overdue' : 'Unpaid'}</span></td>
                      <td>{money(invoice.total)}</td>
                      <td><div className="row settlement-controls">
                        <select aria-label={`Payment method for ${invoice.invoice_no}`}
                          value={paymentMethods[invoice.id] || 'cash'}
                          onChange={(e) => setPaymentMethods((old) => ({ ...old, [invoice.id]: e.target.value }))}>
                          <option value="cash">Cash</option><option value="card">Card</option>
                        </select>
                        <button className="btn sm" disabled={payingId === invoice.id} onClick={() => markAsPaid(invoice)}>
                          {payingId === invoice.id ? 'Saving…' : 'Mark paid'}
                        </button>
                      </div></td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            ) : <p className="muted">No unpaid invoices in {label}.</p>}
            {data.unpaid.partial_count > 0 && (
              <p className="muted">Partially paid invoices are not listed because their remaining amounts are not recorded.</p>
            )}
          </div>
        </>
      )}
    </>
  );
}
