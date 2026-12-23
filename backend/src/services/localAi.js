const fmtMoney = (n) => `Rs ${Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = (d) => (d ? String(d).slice(0, 10) : 'N/A');

/**
 * Deterministic, zero-cost business assistant grounded strictly in the read-only DB snapshot.
 * Used when LLM_PROVIDER=local is configured (no external API key required).
 */
function answerLocally(question, data) {
  const q = String(question || '').toLowerCase();
  const sections = [];
  const parts = [];

  const matches = (...words) => words.some((w) => q.includes(w));

  if (matches('reorder', 'restock', 'order', 'shortage', 'buy')) {
    sections.push('suggested_reorders');
    if (data.suggested_reorders?.length) {
      parts.push(
        'Suggested reorders (based on demand forecast, lead time + 3 safety days):\n' +
          data.suggested_reorders
            .map((r) => `- ${r.name}: order ${r.suggested_reorder} (stock ${r.stock}, avg ${r.avg_daily}/day, lead ${r.lead_days}d)`)
            .join('\n')
      );
    } else {
      parts.push('No products currently require reordering.');
    }
  }

  if (matches('low stock', 'low', 'out of stock', 'running out')) {
    sections.push('low_stock');
    if (data.low_stock?.length) {
      parts.push(
        'Low-stock items (at or below reorder level):\n' +
          data.low_stock.map((p) => `- ${p.name}: ${p.stock} left (reorder level ${p.reorder_level})`).join('\n')
      );
    } else {
      parts.push('No products are currently at or below their reorder level.');
    }
  }

  if (matches('expir', 'shelf', 'perish')) {
    sections.push('batches_expiring_90_days');
    if (data.batches_expiring_90_days?.length) {
      parts.push(
        'Batches expiring within 90 days:\n' +
          data.batches_expiring_90_days
            .map((b) => `- ${b.name} (Batch ${b.batch_no}): ${b.quantity_remaining} units, expires ${fmtDate(b.expiry_date)}`)
            .join('\n')
      );
    } else {
      parts.push('No batches are expiring within the next 90 days.');
    }
  }

  if (matches('inspect', 'cert', 'safety check')) {
    sections.push('inspections_due_30_days');
    if (data.inspections_due_30_days?.length) {
      parts.push(
        'Inspections due within 30 days:\n' +
          data.inspections_due_30_days
            .map((b) => `- ${b.name} (Batch ${b.batch_no}): ${b.quantity_remaining} units, due ${fmtDate(b.inspection_due_date)}`)
            .join('\n')
      );
    } else {
      parts.push('No batch inspections are due within 30 days.');
    }
  }

  if (matches('customer', 'buyer', 'client', 'who spent')) {
    sections.push('top_customers_90_days');
    if (data.top_customers_90_days?.length) {
      parts.push(
        'Top customers (last 90 days):\n' +
          data.top_customers_90_days
            .map((c) => `- ${c.company_name}: ${fmtMoney(c.spent)} across ${c.invoices} invoice(s)`)
            .join('\n')
      );
    } else {
      parts.push('No customer invoice data in the last 90 days.');
    }
  }

  if (matches('unpaid', 'owe', 'overdue', 'receivable', 'credit', 'balance', 'due')) {
    sections.push('unpaid_invoices');
    if (data.unpaid_invoices?.length) {
      parts.push(
        'Unpaid / partial invoices:\n' +
          data.unpaid_invoices
            .map(
              (inv) =>
                `- ${inv.invoice_no} (${inv.company_name || 'Walk-in'}): balance ${fmtMoney(inv.balance_due)} of ${fmtMoney(inv.total)} (${inv.payment_status}, due ${fmtDate(inv.due_date)})`
            )
            .join('\n')
      );
    } else {
      parts.push('There are no unpaid invoices.');
    }
  }

  if (matches('slow', 'not selling', 'dead', 'stagnant', 'no sales')) {
    sections.push('slow_moving_no_sales_90_days');
    if (data.slow_moving_no_sales_90_days?.length) {
      parts.push(
        'Slow-moving items (no invoice sales in 90 days):\n' +
          data.slow_moving_no_sales_90_days.map((p) => `- ${p.name}: ${p.stock} units in stock`).join('\n')
      );
    } else {
      parts.push('No slow-moving stock found in the last 90 days.');
    }
  }

  if (matches('top product', 'best', 'selling', 'revenue', 'sales', 'today', 'month', 'week')) {
    sections.push('sales_totals', 'top_products_30_days');
    const st = data.sales_totals || {};
    parts.push(
      `Sales totals: Today ${fmtMoney(st.today)}, Last 7 days ${fmtMoney(st.last_7_days)}, Last 30 days ${fmtMoney(st.last_30_days)} (${st.invoices_30_days || 0} invoices).`
    );
    if (data.top_products_30_days?.length) {
      parts.push(
        'Top products (last 30 days):\n' +
          data.top_products_30_days
            .slice(0, 5)
            .map((p) => `- ${p.name}: ${p.qty} units, ${fmtMoney(p.revenue)} revenue`)
            .join('\n')
      );
    }
  }

  if (matches('purchase order', 'po', 'supplier')) {
    sections.push('open_purchase_orders');
    if (data.open_purchase_orders?.length) {
      parts.push(
        'Open purchase orders:\n' +
          data.open_purchase_orders.map((po) => `- PO #${po.id} (${po.supplier_name}): ${po.status}`).join('\n')
      );
    } else {
      parts.push('There are no open purchase orders.');
    }
  }

  if (!parts.length) {
    sections.push('sales_totals', 'low_stock', 'unpaid_invoices', 'suggested_reorders');
    const st = data.sales_totals || {};
    parts.push(
      `Summary from verified database snapshot:\n` +
        `- Sales (30 days): ${fmtMoney(st.last_30_days)} across ${st.invoices_30_days || 0} invoices\n` +
        `- Low-stock products: ${data.low_stock?.length || 0}\n` +
        `- Batches expiring (90d): ${data.batches_expiring_90_days?.length || 0}\n` +
        `- Unpaid/partial invoices: ${data.unpaid_invoices?.length || 0}\n` +
        `- Suggested reorders: ${data.suggested_reorders?.length || 0}\n` +
        `Try asking specifically about reorders, low stock, expiring batches, inspections, top customers, unpaid invoices, slow-moving stock, or sales.`
    );
  }

  return `${parts.join('\n\n')}\n\n[Source: ${[...new Set(sections)].join(', ')} · Local rule-based mode]`;
}

function draftCampaignLocally(goal, data) {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const expiring = data.batches_expiring_90_days || [];
  const slow = data.slow_moving_no_sales_90_days || [];
  const items = [
    ...expiring.slice(0, 6).map((b) => `<li><b>${esc(b.name)}</b> — Batch ${esc(b.batch_no)} (${b.quantity_remaining} units, expires ${fmtDate(b.expiry_date)})</li>`),
    ...slow.slice(0, 6).map((p) => `<li><b>${esc(p.name)}</b> — ${p.stock} units ready for immediate dispatch</li>`),
  ];

  const subject = goal && String(goal).trim()
    ? `Safety Stock Offer: ${String(goal).trim().slice(0, 80)}`
    : 'Special Availability on Certified Safety Equipment';

  const body = items.length
    ? `<p>Hello,</p><p>We have immediate availability on the following safety equipment lines:</p><ul>${items.join('')}</ul><p>Reply to this email or contact our sales desk for bulk pricing and delivery.</p>`
    : `<p>Hello,</p><p>Contact our sales team for current stock availability and pricing on certified safety equipment.</p>`;

  return { subject, html: body };
}

module.exports = { answerLocally, draftCampaignLocally };

