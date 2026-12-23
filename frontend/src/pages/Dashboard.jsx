import { useEffect, useState } from 'react';
import { api, downloadFile, money, openPdf } from '../api';
import { Icons } from '../components/Icons.jsx';
import { toast } from '../components/Toast.jsx';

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
  const [hoverIdx, setHoverIdx] = useState(null);
  const width = 760; const height = 290;
  const margin = { top: 24, right: 18, bottom: 34, left: 60 };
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
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="chart-wrap">
      {hovered && (
        <div className="chart-tooltip">
          Day {hovered.day}: {money(hovered.total)}
        </div>
      )}
      <svg
        className="sales-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Daily sales for ${label}`}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="sales-area-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#ea580c" stopOpacity=".30" />
            <stop offset="100%" stopColor="#ea580c" stopOpacity=".02" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={margin.left} x2={width - margin.right} y1={y(tick)} y2={y(tick)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={margin.left - 10} y={y(tick) + 4} textAnchor="end" fill="#64748b" fontSize="11.5">
              {compactMoney(tick)}
            </text>
          </g>
        ))}
        <path d={area} fill="url(#sales-area-fill)" />
        <path d={line} fill="none" stroke="#ea580c" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {hovered && (
          <line
            x1={hovered.x}
            x2={hovered.x}
            y1={margin.top}
            y2={margin.top + chartHeight}
            stroke="#94a3b8"
            strokeDasharray="3 3"
          />
        )}
        {points.map((point, idx) => (
          <g key={point.day} onMouseEnter={() => setHoverIdx(idx)} style={{ cursor: 'pointer' }}>
            <circle cx={point.x} cy={point.y} r="10" fill="transparent" />
            <circle
              cx={point.x}
              cy={point.y}
              r={hoverIdx === idx ? 5.5 : 3.2}
              fill={hoverIdx === idx ? '#0f172a' : '#ea580c'}
              stroke="#fff"
              strokeWidth="1.5"
            />
          </g>
        ))}
        {labels.map((item) => (
          <text key={item.day} x={x(item.day)} y={height - 10} textAnchor="middle" fill="#64748b" fontSize="11.5">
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
  const [payingId, setPayingId] = useState(null);
  const [paymentMethods, setPaymentMethods] = useState({});
  const [paymentAmounts, setPaymentAmounts] = useState({});
  const [paymentDates, setPaymentDates] = useState({});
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
    if (!paymentDates[invoice.id]) {
      setErr('Select the date the payment was received.');
      return;
    }
    const rawAmount = paymentAmounts[invoice.id];
    const amount = rawAmount === undefined || rawAmount === '' ? invoice.remaining_balance : Number(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > Number(invoice.remaining_balance)) {
      const message = `Payment amount must be greater than zero and no more than ${money(invoice.remaining_balance)}`;
      setErr(message); toast.error(message); return;
    }
    setErr(''); setPayingId(invoice.id);
    try {
      const paymentMethod = paymentMethods[invoice.id] || 'cash';
      const rawAmount = paymentAmounts[invoice.id];
      const amount = rawAmount === undefined || rawAmount === '' ? invoice.remaining_balance : Number(rawAmount);
      const res = await api(`/sales/${invoice.id}/mark-paid`, {
        method: 'POST',
        body: { payment_method: paymentMethod, amount, payment_date: paymentDates[invoice.id] },
      });
      toast.success(
        res.payment_status === 'paid'
          ? `${invoice.invoice_no} settled in full.`
          : `Recorded ${money(amount)} on ${invoice.invoice_no} (left ${money(res.remaining_balance)}).`
      );
      setRefreshKey((key) => key + 1);
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    } finally {
      setPayingId(null);
    }
  };

  const sendReminder = async (invoice) => {
    setErr('');
    try {
      await api(`/sales/${invoice.id}/send-email`, { method: 'POST', body: { kind: 'reminder' } });
      toast.success(`Payment reminder emailed for ${invoice.invoice_no}.`);
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    }
  };

  const exportCsv = (path, name) => {
    setErr('');
    downloadFile(path, name)
      .then(() => toast.info(`Downloaded ${name}`))
      .catch((e) => setErr(e.message));
  };

  const label = monthLabel(month);
  const maxTopRevenue = Math.max(...(data?.top || []).map((t) => t.revenue), 1);

  return (
    <>
      <div className="dashboard-toolbar">
        <div>
          <h2>Executive Overview</h2>
          <p className="muted">Monthly revenue velocity, stock valuation, and credit receivables.</p>
        </div>
        <div className="row">
          <label style={{ margin: 0 }}>
            Reporting month
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </label>
        </div>
      </div>

      {err && <div className="err" role="alert">{err}</div>}

      {loading && (
        <div className="fade-in">
          <div className="grid">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div className="card kpi-card" key={i}>
                <div className="skeleton sk-sm" style={{ width: '50%' }} />
                <div className="skeleton sk-lg" style={{ width: '75%', marginTop: 10 }} />
                <div className="skeleton sk-sm" style={{ width: '60%', marginTop: 8 }} />
              </div>
            ))}
          </div>
          <div className="card"><div className="skeleton sk-block" /></div>
        </div>
      )}

      {!loading && data && (
        <>
          <div className="grid">
            {[
              ['Sales total', money(data.sales.total), label, Icons.Forecast],
              ['Invoices issued', data.sales.invoice_count, `Avg ${money(data.sales.average_invoice)}`, Icons.POS],
              ['Unpaid / partial', data.unpaid.count, `${money(data.unpaid.total)} due in ${label}`, Icons.File],
              ['Total receivables', money(data.outstanding.total), `${data.outstanding.unpaid_count} open invoices`, Icons.Customers],
              ['Stock valuation', money(data.inventory_value?.cost || 0), `Retail ${money(data.inventory_value?.retail || 0)}`, Icons.Inventory],
              ['Open alerts', data.open_alerts, `${data.open_quotations || 0} open quotations`, Icons.Alerts],
            ].map(([title, value, detail, Icon]) => (
              <div className="card kpi-card" key={title}>
                <div className="kpi-head">
                  <span className="muted" style={{ fontWeight: 600 }}>{title}</span>
                  <span className="kpi-icon"><Icon size={16} /></span>
                </div>
                <div className="stat">{value}</div>
                <div className="muted">{detail}</div>
              </div>
            ))}
          </div>

          <div className="two">
            <div className="card">
              <div className="row" style={{ marginBottom: 8 }}>
                <h2 style={{ flex: 1, margin: 0 }}>Daily Revenue — {label}</h2>
                <span className="tag blue">Hover points for daily totals</span>
              </div>
              <MonthlySalesChart daily={data.daily} label={label} />
            </div>

            <div className="card">
              <h2>Top Products — {label}</h2>
              {data.top.length ? (
                <div style={{ display: 'grid', gap: 12 }}>
                  {data.top.map((item) => (
                    <div key={item.name}>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: 13.5 }}>{item.name}</strong>
                        <span style={{ fontSize: 13.5, fontWeight: 700 }}>{money(item.revenue)}</span>
                      </div>
                      <div className="row" style={{ justifyContent: 'space-between', marginTop: 2 }}>
                        <span className="muted">{item.qty} units sold</span>
                      </div>
                      <div className="meter-track">
                        <div className="meter-fill" style={{ width: `${Math.max(6, (item.revenue / maxTopRevenue) * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="muted">No product sales in this month.</p>}
              <div className="row" style={{ marginTop: 16 }}>
                <button className="btn alt sm" onClick={() => exportCsv('/reports/sales.csv', 'sales.csv')}><Icons.Download size={14} /> Sales CSV</button>
                <button className="btn alt sm" onClick={() => exportCsv('/reports/inventory.csv', 'inventory.csv')}><Icons.Download size={14} /> Stock CSV</button>
                <button className="btn alt sm" onClick={() => exportCsv('/reports/expiry.csv', 'expiry-risk.csv')}><Icons.Download size={14} /> Expiry CSV</button>
              </div>
            </div>
          </div>

          <div className="card">
            <h2>Unpaid &amp; Partial Invoices — {label}</h2>
            {data.unpaid.invoices.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Invoice</th><th>Customer</th><th>Due</th><th>Status</th>
                      <th className="num">Total</th><th className="num">Remaining</th><th>Record payment</th><th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.unpaid.invoices.map((invoice) => (
                      <tr key={invoice.id}>
                        <td><b>{invoice.invoice_no}</b></td>
                        <td>{invoice.company_name || 'Walk-in'}</td>
                        <td>{dateLabel(invoice.due_date)}</td>
                        <td>
                          <span className={`tag ${invoice.overdue ? 'red' : invoice.payment_status === 'partial' ? 'blue' : 'amber'}`}>
                            {invoice.overdue ? 'Overdue' : invoice.payment_status === 'partial' ? 'Partial' : 'Unpaid'}
                          </span>
                        </td>
                        <td className="num">{money(invoice.total)}</td>
                        <td className="num"><b>{money(invoice.remaining_balance)}</b></td>
                        <td>
                          <div className="row settlement-controls">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              max={invoice.remaining_balance}
                              placeholder="Amount (Rs)"
                              aria-label={`Payment amount for ${invoice.invoice_no}`}
                              value={paymentAmounts[invoice.id] ?? invoice.remaining_balance}
                              onChange={(e) => setPaymentAmounts((old) => ({ ...old, [invoice.id]: e.target.value }))}
                            />
                            <select
                              aria-label={`Payment method for ${invoice.invoice_no}`}
                              value={paymentMethods[invoice.id] || 'cash'}
                              onChange={(e) => setPaymentMethods((old) => ({ ...old, [invoice.id]: e.target.value }))}
                            >
                              <option value="cash">Cash</option>
                              <option value="credit">Credit</option>
                            </select>
                            <label style={{ display: 'grid', gap: 2, margin: 0, fontSize: 11 }}>
                              Received date
                              <input
                                type="date"
                                required
                                aria-label={`Payment received date for ${invoice.invoice_no}`}
                                value={paymentDates[invoice.id] || ''}
                                onChange={(e) => setPaymentDates((old) => ({ ...old, [invoice.id]: e.target.value }))}
                              />
                            </label>
                            <button className="btn sm" disabled={payingId === invoice.id || !paymentDates[invoice.id]} onClick={() => markAsPaid(invoice)}>
                              {payingId === invoice.id ? 'Saving…' : 'Pay'}
                            </button>
                          </div>
                        </td>
                        <td>
                          <div className="row">
                            <button className="btn alt sm" onClick={() => openPdf(`/invoices/${invoice.id}.pdf`).catch((e) => setErr(e.message))}>PDF</button>
                            {invoice.customer_email && (
                              <button className="btn alt sm" onClick={() => sendReminder(invoice)}>Remind</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="muted">No unpaid invoices in {label}.</p>}
          </div>
        </>
      )}
    </>
  );
}
