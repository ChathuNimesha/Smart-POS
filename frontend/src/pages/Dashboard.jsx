import { useEffect, useState } from 'react';
import { api, downloadFile, money, openPdf } from '../api';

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
  const width = 760; const height = 300;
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
  const [paymentAmounts, setPaymentAmounts] = useState({});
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
      const rawAmount = paymentAmounts[invoice.id];
      const amount = rawAmount === undefined || rawAmount === '' ? invoice.remaining_balance : Number(rawAmount);
      const res = await api(`/sales/${invoice.id}/mark-paid`, {
        method: 'POST',
        body: { payment_method: paymentMethod, amount },
      });
      setPaymentMessage(
        res.payment_status === 'paid'
          ? `${invoice.invoice_no} marked as paid.`
          : `Recorded ${money(amount)} on ${invoice.invoice_no} (remaining ${money(res.remaining_balance)}).`
      );
      setRefreshKey((key) => key + 1);
    } catch (e) {
      setErr(e.message);
    } finally {
      setPayingId(null);
    }
  };

  const sendReminder = async (invoice) => {
    setErr(''); setPaymentMessage('');
    try {
      await api(`/sales/${invoice.id}/send-email`, { method: 'POST', body: { kind: 'reminder' } });
      setPaymentMessage(`Payment reminder sent for ${invoice.invoice_no}.`);
    } catch (e) {
      setErr(e.message);
    }
  };

  const exportCsv = (path, name) => {
    setErr('');
    downloadFile(path, name).catch((e) => setErr(e.message));
  };

  const label = monthLabel(month);

  return (
    <>
      <div className="dashboard-toolbar">
        <div>
          <h2>Business dashboard</h2>
          <p className="muted">Choose a month to review sales, inventory value, and receivables.</p>
        </div>
        <div className="row">
          <label style={{ margin: 0 }}>Reporting month<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
        </div>
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      {paymentMessage && <div className="okmsg" role="status">{paymentMessage}</div>}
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
              ['Sales total', money(data.sales.total), label],
              ['Invoices', data.sales.invoice_count, `Average ${money(data.sales.average_invoice)}`],
              ['Unpaid / partial', data.unpaid.count, `${money(data.unpaid.total)} due in ${label}`],
              ['Total receivables', money(data.outstanding.total), `${data.outstanding.unpaid_count} open invoices`],
              ['Stock valuation', money(data.inventory_value?.cost || 0), `Retail ${money(data.inventory_value?.retail || 0)}`],
              ['Open alerts', data.open_alerts, `${data.open_quotations || 0} open quotations`],
            ].map(([title, value, detail]) => (
              <div className="card kpi-card" key={title}>
                <div className="muted">{title}</div>
                <div className="stat">{value}</div>
                <div className="muted">{detail}</div>
              </div>
            ))}
          </div>
          <div className="two">
            <div className="card">
              <h2>Daily sales — {label}</h2>
              <MonthlySalesChart daily={data.daily} label={label} />
            </div>
            <div className="card">
              <h2>Top products — {label}</h2>
              {data.top.length ? (
                <table><thead><tr><th>Product</th><th className="num">Units</th><th className="num">Revenue</th></tr></thead><tbody>
                  {data.top.map((item) => (
                    <tr key={item.name}><td>{item.name}</td><td className="num">{item.qty}</td><td className="num">{money(item.revenue)}</td></tr>
                  ))}
                </tbody></table>
              ) : <p className="muted">No product sales in this month.</p>}
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn alt sm" onClick={() => exportCsv('/reports/sales.csv', 'sales.csv')}>Sales CSV</button>
                <button className="btn alt sm" onClick={() => exportCsv('/reports/inventory.csv', 'inventory.csv')}>Stock CSV</button>
                <button className="btn alt sm" onClick={() => exportCsv('/reports/expiry.csv', 'expiry-risk.csv')}>Expiry CSV</button>
              </div>
            </div>
          </div>
          <div className="card">
            <h2>Unpaid & partial invoices — {label}</h2>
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
                        <td>{invoice.invoice_no}</td>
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
                              <option value="card">Card</option>
                              <option value="bank_transfer">Bank</option>
                            </select>
                            <button className="btn sm" disabled={payingId === invoice.id} onClick={() => markAsPaid(invoice)}>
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
