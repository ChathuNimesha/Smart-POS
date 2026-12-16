const ymd = (d) => {
  if (d instanceof Date) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return String(d).slice(0, 10);
};

/** First-In-First-Out. Expired batches remain unsellable. */
function allocateFifo(batches, qty, today = ymd(new Date())) {
  const usable = batches
    .filter((b) => b.quantity_remaining > 0 && (!b.expiry_date || ymd(b.expiry_date) >= today))
    .sort((a, b) => {
      const receivedOrder = new Date(a.received_at || 0).getTime() - new Date(b.received_at || 0).getTime();
      return receivedOrder || Number(a.id) - Number(b.id);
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

module.exports = { allocateFifo, ymd };
