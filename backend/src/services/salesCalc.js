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

function formatDocumentNo(type, lastNumber = 0) {
  const prefix = type === 'quotation' ? 'UNQU_' : 'UNIN_';
  return `${prefix}${String(Number(lastNumber || 0) + 1).padStart(4, '0')}`;
}

function generateDocumentNo(prefix = 'UNIN_') {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}${rand}`;
}

/**
 * Resolves a GRN item's expiry date from either an explicit YYYY-MM-DD expiry_date
 * or a shelf-life time period (shelf_life_value + shelf_life_unit: days|months|years).
 */
function resolveExpiryDate({ expiry_date, shelf_life_value, shelf_life_unit }, baseDate = new Date()) {
  if (expiry_date && /^\d{4}-\d{2}-\d{2}$/.test(String(expiry_date).slice(0, 10))) {
    return String(expiry_date).slice(0, 10);
  }
  const val = Number(shelf_life_value);
  const unit = String(shelf_life_unit || '').toLowerCase();
  if (!Number.isInteger(val) || val <= 0 || !['days', 'months', 'years'].includes(unit)) {
    return null;
  }
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  if (unit === 'days') d.setDate(d.getDate() + val);
  else if (unit === 'months') d.setMonth(d.getMonth() + val);
  else if (unit === 'years') d.setFullYear(d.getFullYear() + val);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

module.exports = {
  mergeSaleItems,
  computeTotals,
  computeDueDate,
  checkCreditLimit,
  formatDocumentNo,
  generateDocumentNo,
  resolveExpiryDate,
};
