const crypto = require('crypto');

/** Merge duplicate product_id entries so FEFO allocates total demand per product once. */
function mergeSaleItems(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('items required');
  const byProduct = new Map();
  for (const item of items) {
    const productId = Number(item.product_id);
    const qty = Number(item.quantity);
    if (!Number.isInteger(productId) || productId < 1 || !Number.isInteger(qty) || qty < 1) {
      throw new Error('Each item needs a valid product_id and positive whole-number quantity');
    }
    byProduct.set(productId, (byProduct.get(productId) || 0) + qty);
  }
  return Array.from(byProduct, ([product_id, quantity]) => ({ product_id, quantity }));
}

function computeTotals({ subtotal, discount = 0, discountPct = 0, discountReason = '' }) {
  let amount = Number(discount || 0);
  if (!amount && Number(discountPct || 0) > 0) {
    amount = +(subtotal * (Number(discountPct) / 100)).toFixed(2);
  }
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Invalid discount');
  if (amount > subtotal) throw new Error('Discount exceeds subtotal');
  if (amount > 0 && !String(discountReason || '').trim()) throw new Error('discount_reason required');
  const total = +(subtotal - amount).toFixed(2);
  const discountRatePct = subtotal > 0 ? (amount / subtotal) * 100 : 0;
  return { discount: +amount.toFixed(2), total, discountRatePct };
}

function computeDueDate(explicitDueDate, creditDays, baseDate = new Date()) {
  if (explicitDueDate) return explicitDueDate;
  const days = Number(creditDays || 0);
  if (!Number.isInteger(days) || days <= 0) return null;
  const d = new Date(baseDate);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function checkCreditLimit({ creditLimit, currentOutstanding, newTotal }) {
  const limit = Number(creditLimit || 0);
  if (limit <= 0) return { allowed: true };
  const projected = Number(currentOutstanding || 0) + Number(newTotal || 0);
  if (projected > limit + 1e-6) {
    return {
      allowed: false,
      projected: +projected.toFixed(2),
      limit: +limit.toFixed(2),
    };
  }
  return { allowed: true };
}

function generateDocumentNo(prefix = 'INV') {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

module.exports = { mergeSaleItems, computeTotals, computeDueDate, checkCreditLimit, generateDocumentNo };

