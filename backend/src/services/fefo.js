const ymd = (d) => {
  if (d instanceof Date) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return String(d).slice(0, 10);
};

/** First-Expired-First-Out. batches: [{id, quantity_remaining, expiry_date|null, received_at?}] */
function allocateFefo(batches, qty, today = ymd(new Date())) {
  const usable = batches
    .filter((b) => b.quantity_remaining > 0 && (!b.expiry_date || ymd(b.expiry_date) >= today))
    .sort((a, b) => {
      if (!a.expiry_date && !b.expiry_date) return 0;
      if (!a.expiry_date) return 1;
      if (!b.expiry_date) return -1;
      return ymd(a.expiry_date).localeCompare(ymd(b.expiry_date));
    });
  let need = qty;
  const allocations = [];
  for (const b of usable) {
    if (need === 0) break;
    const take = Math.min(need, b.quantity_remaining);
    allocations.push({ batch_id: b.id, quantity: take });
    need -= take;
  }
  return { allocations, shortfall: need };
}

module.exports = { allocateFefo, ymd };
