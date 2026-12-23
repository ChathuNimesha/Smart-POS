import { useEffect, useState } from 'react';
import { api, money, openPdf } from '../api';
import { toast } from '../components/Toast.jsx';
import { isEmail, nonNegativeNumber, positiveInteger, requiredText } from '../validation';

const blankP = {
  name: '', category: '', unit: 'pcs', cost_price: '', sell_price: '',
  reorder_level: 10, standard_cert: '', tracks_expiry: false, tracks_serial: false, supplier_id: '', price_reason: '',
};
const blankG = {
  product_id: '', batch_no: '', serial_no: '', quantity: '',
  expiry_mode: 'period', expiry_date: '', shelf_life_value: '12', shelf_life_unit: 'months', inspection_due_date: '',
};
const blankA = { batch_id: '', change: '', reason: '' };
const blankW = { batch_id: '', quantity: '', reason: '' };
const blankS = { name: '', email: '', phone: '', lead_time_days: 7 };

function previewExpiry(mode, exactDate, val, unit) {
  if (mode === 'date') return exactDate || 'Not set';
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) return 'Invalid period';
  const d = new Date();
  if (unit === 'days') d.setDate(d.getDate() + n);
  else if (unit === 'months') d.setMonth(d.getMonth() + n);
  else if (unit === 'years') d.setFullYear(d.getFullYear() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function Inventory({ user }) {
  const [tab, setTab] = useState('lookup');
  const [q, setQ] = useState('');
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierPerf, setSupplierPerf] = useState([]);
  const [selectedSupplierPerf, setSelectedSupplierPerf] = useState(null);
  const [pos, setPos] = useState([]);
  const [movements, setMovements] = useState([]);
  const [nextCode, setNextCode] = useState('');

  // Item Stock & Movement Search Engine
  const [lookupQ, setLookupQ] = useState('');
  const [lookupData, setLookupData] = useState({ matches: [], selected: null });

  const [p, setP] = useState(blankP);
  const [editingProductId, setEditingProductId] = useState(null);
  const [priceHistory, setPriceHistory] = useState(null);

  const [g, setG] = useState(blankG);
  const [grnPoId, setGrnPoId] = useState('');
  const [grnPoItems, setGrnPoItems] = useState([]);

  const [a, setA] = useState(blankA);
  const [w, setW] = useState(blankW);

  const [sup, setSup] = useState(blankS);
  const [editingSupId, setEditingSupId] = useState(null);

  const [poForm, setPoForm] = useState({ supplier_id: '', notes: '', items: [{ product_id: '', quantity: 10, unit_cost: '' }] });
  const [moveTypeFilter, setMoveTypeFilter] = useState('');
  const [moveSearch, setMoveSearch] = useState('');

  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const canEditProduct = ['admin', 'manager'].includes(user.role);

  const loadCore = () => {
    api('/products?q=' + encodeURIComponent(q)).then(setProducts).catch((e) => setErr(e.message));
    api('/stock/batches').then(setBatches).catch((e) => setErr(e.message));
    api('/suppliers').then(setSuppliers).catch((e) => setErr(e.message));
    api('/products/next-code').then((r) => setNextCode(r.code)).catch(() => {});
  };

  const loadLookup = (productId = '') => {
    const qs = new URLSearchParams({ q: lookupQ });
    if (productId) qs.set('product_id', productId);
    api(`/stock/item-lookup?${qs.toString()}`).then(setLookupData).catch((e) => setErr(e.message));
  };

  const loadPos = () => api('/purchase-orders').then(setPos).catch((e) => setErr(e.message));
  const loadSupplierPerf = () => api('/suppliers/performance').then(setSupplierPerf).catch((e) => setErr(e.message));
  const loadMovements = () => {
    const qs = new URLSearchParams();
    if (moveTypeFilter) qs.set('type', moveTypeFilter);
    if (moveSearch.trim()) qs.set('q', moveSearch.trim());
    api(`/stock/movements?${qs.toString()}`).then(setMovements).catch((e) => setErr(e.message));
  };

  useEffect(() => {
    const t = setTimeout(loadCore, 150);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (tab === 'lookup') {
      const t = setTimeout(() => loadLookup(), 150);
      return () => clearTimeout(t);
    }
  }, [tab, lookupQ]);

  useEffect(() => {
    if (tab === 'pos' || tab === 'grn') loadPos();
    if (tab === 'suppliers') loadSupplierPerf();
    if (tab === 'movements') loadMovements();
  }, [tab, moveTypeFilter, moveSearch]);

  const run = async (fn) => {
    setErr(''); setOk('');
    try { await fn(); loadCore(); }
    catch (e) { setErr(e.message); toast.error(e.message); }
  };

  const saveProduct = () => run(async () => {
    if (!requiredText(p.name)) throw new Error('Product name is required');
    if (!nonNegativeNumber(p.cost_price) || !nonNegativeNumber(p.sell_price)) throw new Error('Cost and sell price must be valid non-negative amounts');
    if (!Number.isInteger(Number(p.reorder_level)) || Number(p.reorder_level) < 0) throw new Error('Reorder level must be a non-negative whole number');
    if (editingProductId) {
      await api(`/products/${editingProductId}`, { method: 'PUT', body: p });
      setOk('Product updated');
      toast.success('Product updated');
      setEditingProductId(null);
    } else {
      const created = await api('/products', { method: 'POST', body: p });
      setOk(`Product ${created.sku} added`);
      toast.success(`Product ${created.sku} added`);
    }
    setP(blankP);
  });

  const startEditProduct = (prod) => {
    setEditingProductId(prod.id);
    setP({
      name: prod.name || '',
      category: prod.category || '',
      unit: prod.unit || 'pcs',
      cost_price: prod.cost_price ?? '',
      sell_price: prod.sell_price ?? '',
      reorder_level: prod.reorder_level ?? 0,
      standard_cert: prod.standard_cert || '',
      tracks_expiry: !!prod.tracks_expiry,
      tracks_serial: !!prod.tracks_serial,
      supplier_id: prod.supplier_id || '',
      price_reason: '',
    });
  };

  const showPriceHistory = async (prod) => {
    setErr('');
    try {
      const rows = await api(`/products/${prod.id}/price-history`);
      setPriceHistory({ product: prod, rows });
    } catch (e) { setErr(e.message); }
  };

  const selectGrnPo = async (id) => {
    setGrnPoId(id);
    if (!id) { setGrnPoItems([]); return; }
    try {
      const detail = await api(`/purchase-orders/${id}`);
      setGrnPoItems(detail.items.map((it) => ({
        product_id: it.product_id,
        sku: it.sku,
        product_name: it.product_name,
        quantity: it.quantity,
        batch_no: `PO${id}-${it.sku}`,
        serial_no: '',
        expiry_mode: 'period',
        expiry_date: '',
        shelf_life_value: '12',
        shelf_life_unit: 'months',
        inspection_due_date: '',
      })));
    } catch (e) { setErr(e.message); }
  };

  const buildGrnItemPayload = (item) => ({
    product_id: item.product_id,
    batch_no: item.batch_no,
    serial_no: item.serial_no,
    quantity: +item.quantity,
    expiry_date: item.expiry_mode === 'date' ? item.expiry_date : undefined,
    shelf_life_value: item.expiry_mode === 'period' ? +item.shelf_life_value : undefined,
    shelf_life_unit: item.expiry_mode === 'period' ? item.shelf_life_unit : undefined,
    inspection_due_date: item.inspection_due_date || undefined,
  });

  const receiveDirect = () => run(async () => {
    if (!g.product_id) throw new Error('Please select a product');
    if (!positiveInteger(g.quantity)) throw new Error('Quantity must be a positive whole number');
    if (!requiredText(g.batch_no)) throw new Error('Batch number is required');
    if (g.expiry_mode === 'date' && !g.expiry_date) throw new Error('Expiry date is required');
    if (g.expiry_mode === 'period' && !positiveInteger(g.shelf_life_value)) throw new Error('Shelf-life period must be a positive whole number');
    await api('/stock/grn', { method: 'POST', body: { items: [buildGrnItemPayload(g)] } });
    setG(blankG);
    setOk('Stock received (FIFO batch created with expiry)');
    toast.success('Stock received (FIFO batch created)');
  });

  const receivePo = () => run(async () => {
    if (!grnPoId) throw new Error('Please select a purchase order');
    const invalid = grnPoItems.some((it) =>
      !requiredText(it.batch_no) ||
      !positiveInteger(it.quantity) ||
      (it.expiry_mode === 'date' ? !it.expiry_date : !positiveInteger(it.shelf_life_value))
    );
    if (invalid) throw new Error('Every received line requires a batch number, positive quantity, and expiry information');
    await api('/stock/grn', {
      method: 'POST',
      body: {
        purchase_order_id: +grnPoId,
        items: grnPoItems.map(buildGrnItemPayload),
      },
    });
    setGrnPoId('');
    setGrnPoItems([]);
    loadPos();
    setOk('Purchase order received into stock batches');
    toast.success('Purchase order received into stock batches');
  });

  const adjust = () => run(async () => {
    if (!a.batch_id) throw new Error('Please select a batch');
    if (!Number.isInteger(Number(a.change)) || Number(a.change) === 0) throw new Error('Stock change must be a non-zero whole number');
    if (!requiredText(a.reason)) throw new Error('Adjustment reason is required');
    await api('/stock/adjust', { method: 'POST', body: { batch_id: +a.batch_id, change: +a.change, reason: a.reason } });
    setA(blankA);
    setOk('Stock adjusted and recorded for review');
    toast.success('Stock adjusted and recorded');
  });

  const writeOff = () => run(async () => {
    if (!w.batch_id) throw new Error('Please select a batch');
    if (!positiveInteger(w.quantity)) throw new Error('Write-off quantity must be a positive whole number');
    if (!requiredText(w.reason)) throw new Error('Write-off reason is required');
    await api('/stock/write-off', { method: 'POST', body: { batch_id: +w.batch_id, quantity: +w.quantity, reason: w.reason } });
    setW(blankW);
    setOk('Stock written off and logged');
    toast.success('Stock written off and logged');
  });

  const saveSupplier = () => run(async () => {
    if (!requiredText(sup.name)) throw new Error('Supplier name is required');
    if (sup.email && !isEmail(sup.email)) throw new Error('Enter a valid supplier email address');
    if (!Number.isInteger(Number(sup.lead_time_days)) || Number(sup.lead_time_days) < 0) throw new Error('Lead time must be a non-negative whole number');
    if (editingSupId) {
      await api(`/suppliers/${editingSupId}`, { method: 'PUT', body: sup });
      setOk('Supplier updated');
      toast.success('Supplier updated');
      setEditingSupId(null);
    } else {
      await api('/suppliers', { method: 'POST', body: sup });
      setOk('Supplier added');
      toast.success('Supplier added');
    }
    setSup(blankS);
    loadSupplierPerf();
  });

  const viewSupplierScorecard = async (id) => {
    setErr('');
    try { setSelectedSupplierPerf(await api(`/suppliers/${id}/performance`)); }
    catch (e) { setErr(e.message); }
  };

  const createPo = () => run(async () => {
    if (!poForm.supplier_id) throw new Error('Please select a supplier');
    const invalid = poForm.items.some((it) =>
      !it.product_id || !positiveInteger(it.quantity) || !nonNegativeNumber(it.unit_cost)
    );
    if (invalid) throw new Error('Every PO line requires a product, positive quantity, and valid unit cost');
    await api('/purchase-orders', {
      method: 'POST',
      body: {
        supplier_id: +poForm.supplier_id,
        notes: poForm.notes,
        status: 'sent',
        items: poForm.items.map((it) => ({ product_id: +it.product_id, quantity: +it.quantity, unit_cost: +it.unit_cost })),
      },
    });
    setPoForm({ supplier_id: '', notes: '', items: [{ product_id: '', quantity: 10, unit_cost: '' }] });
    loadPos();
    setOk('Purchase order created');
    toast.success('Purchase order created');
  });

  const updatePoStatus = (id, status) => run(async () => {
    await api(`/purchase-orders/${id}/status`, { method: 'POST', body: { status } });
    loadPos();
    setOk(`PO #${id} marked ${status}`);
    toast.success(`PO #${id} marked ${status}`);
  });

  const sp = (k) => (e) => setP({ ...p, [k]: e.target.value });
  const sg = (k) => (e) => setG({ ...g, [k]: e.target.value });
  const sa = (k) => (e) => setA({ ...a, [k]: e.target.value });
  const sw = (k) => (e) => setW({ ...w, [k]: e.target.value });

  const sel = lookupData.selected;

  return (
    <>
      <div className="tabs">
        {[
          ['lookup', 'Item Stock Search'],
          ['products', 'Products'],
          ['batches', 'Batches & Adjustments'],
          ['grn', 'Receive Stock (GRN)'],
          ['pos', 'Purchase Orders'],
          ['suppliers', 'Suppliers & Performance'],
          ['movements', 'All Movements'],
        ].map(([key, label]) => (
          <button key={key} className={`tab ${tab === key ? 'on' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {err && <div className="err">{err}</div>}
      {ok && <div className="okmsg">{ok}</div>}

      {tab === 'lookup' && (
        <div className="two">
          <div className="card">
            <h2>Item-Wise Stock Availability & Movement Search</h2>
            <input
              placeholder="Search by SKU (UN0001), product name, category, cert, or batch no…"
              value={lookupQ}
              onChange={(e) => setLookupQ(e.target.value)}
            />
            <div className="table-scroll" style={{ marginTop: 10 }}>
              <table>
                <thead><tr><th>SKU</th><th>Product</th><th className="num">Sellable</th><th className="num">On PO</th><th /></tr></thead>
                <tbody>
                  {lookupData.matches.map((m) => (
                    <tr key={m.id} style={sel?.product?.id === m.id ? { background: '#fff4e6' } : undefined}>
                      <td><b>{m.sku}</b></td>
                      <td>
                        {m.name}
                        <div className="muted">{m.category || 'General'} · {m.standard_cert || 'No cert'}</div>
                      </td>
                      <td className="num">
                        {Number(m.sellable_stock) <= m.reorder_level
                          ? <span className="tag red">{m.sellable_stock}</span>
                          : <span className="tag green">{m.sellable_stock}</span>}
                        {Number(m.expired_stock) > 0 && <div className="muted" style={{ color: 'var(--bad)' }}>{m.expired_stock} exp</div>}
                      </td>
                      <td className="num">{m.on_order_qty > 0 ? <span className="tag blue">{m.on_order_qty}</span> : '—'}</td>
                      <td><button className="btn alt sm" onClick={() => loadLookup(m.id)}>Inspect</button></td>
                    </tr>
                  ))}
                  {!lookupData.matches.length && <tr><td colSpan="5" className="muted">No matching items found.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            {sel ? (
              <>
                <div className="row" style={{ marginBottom: 8 }}>
                  <h2 style={{ flex: 1, margin: 0 }}>{sel.product.sku} — {sel.product.name}</h2>
                </div>
                <div className="muted" style={{ marginBottom: 10 }}>
                  Supplier: <b>{sel.product.supplier_name || 'None'}</b> · Reorder level: <b>{sel.product.reorder_level}</b> · Sell: <b>{money(sel.product.sell_price)}</b>
                </div>

                <h3>Batch Availability (FIFO)</h3>
                <div className="table-scroll" style={{ marginBottom: 14 }}>
                  <table>
                    <thead><tr><th>Batch</th><th className="num">Rem / Rec</th><th>Expiry</th><th>Status</th></tr></thead>
                    <tbody>
                      {sel.batches.map((b) => (
                        <tr key={b.id}>
                          <td>{b.batch_no}</td>
                          <td className="num">{b.quantity_remaining} / {b.quantity_received}</td>
                          <td>{b.expiry_date ? String(b.expiry_date).slice(0, 10) : '—'}</td>
                          <td>
                            {b.quantity_remaining === 0
                              ? <span className="tag">Depleted</span>
                              : b.is_expired
                                ? <span className="tag red">Expired</span>
                                : b.days_to_expiry !== null && b.days_to_expiry <= 60
                                  ? <span className="tag amber">{b.days_to_expiry}d left</span>
                                  : <span className="tag green">Active</span>}
                          </td>
                        </tr>
                      ))}
                      {!sel.batches.length && <tr><td colSpan="4" className="muted">No batches recorded.</td></tr>}
                    </tbody>
                  </table>
                </div>

                <h3>Movement Timeline ({sel.movements.length})</h3>
                <div className="table-scroll" style={{ maxHeight: 280, overflowY: 'auto' }}>
                  <table>
                    <thead><tr><th>Date</th><th>Type</th><th>Batch</th><th className="num">Qty</th><th>Reason / Ref</th></tr></thead>
                    <tbody>
                      {sel.movements.map((mv) => (
                        <tr key={mv.id}>
                          <td className="muted">{String(mv.created_at).slice(0, 16).replace('T', ' ')}</td>
                          <td><span className={`tag ${mv.quantity > 0 ? 'green' : 'amber'}`}>{mv.type}</span></td>
                          <td>{mv.batch_no || '—'}</td>
                          <td className="num"><b>{mv.quantity > 0 ? `+${mv.quantity}` : mv.quantity}</b></td>
                          <td>{mv.reason || '—'} <span className="muted">{mv.user_name ? `(${mv.user_name})` : ''}</span></td>
                        </tr>
                      ))}
                      {!sel.movements.length && <tr><td colSpan="5" className="muted">No movements for this item yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </>
            ) : <p className="muted">Select an item on the left to inspect batch availability and movement history.</p>}
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="two">
          <div>
            <div className="card">
              <div className="row" style={{ marginBottom: 10 }}>
                <h2 style={{ flex: 1, margin: 0 }}>Products</h2>
                <input style={{ maxWidth: 250 }} placeholder="Search SKU, name, category…" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Code</th><th>Name</th><th>Cert</th><th>Supplier</th>
                      <th className="num">Cost / Sell</th><th className="num">Stock</th><th />
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((x) => (
                      <tr key={x.id}>
                        <td>{x.sku}</td>
                        <td><b>{x.name}</b><div className="muted">{x.category || 'Uncategorized'} · {x.unit}</div></td>
                        <td>{x.standard_cert || '—'}</td>
                        <td>{x.supplier_name || '—'}</td>
                        <td className="num">{money(x.cost_price)} / <b>{money(x.sell_price)}</b></td>
                        <td className="num">
                          {Number(x.stock) <= x.reorder_level ? <span className="tag red">{x.stock}</span> : x.stock}
                          {Number(x.expired_stock) > 0 && <div className="muted" style={{ color: 'var(--bad)' }}>{x.expired_stock} expired</div>}
                        </td>
                        <td>
                          {canEditProduct && (
                            <div className="row">
                              <button className="btn alt sm" onClick={() => startEditProduct(x)}>Edit</button>
                              <button className="btn alt sm" onClick={() => showPriceHistory(x)}>Prices</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {priceHistory && (
              <div className="card">
                <div className="row">
                  <h3 style={{ flex: 1 }}>Price audit log — {priceHistory.product.name}</h3>
                  <button className="btn alt sm" onClick={() => setPriceHistory(null)}>Close</button>
                </div>
                <table>
                  <thead><tr><th>Date</th><th>Cost</th><th>Sell</th><th>Changed by</th><th>Reason</th></tr></thead>
                  <tbody>
                    {priceHistory.rows.map((h) => (
                      <tr key={h.id}>
                        <td>{String(h.changed_at).slice(0, 16).replace('T', ' ')}</td>
                        <td>{money(h.old_cost_price)} → {money(h.new_cost_price)}</td>
                        <td>{money(h.old_sell_price)} → {money(h.new_sell_price)}</td>
                        <td>{h.changed_by_name || '—'}</td>
                        <td>{h.reason || '—'}</td>
                      </tr>
                    ))}
                    {!priceHistory.rows.length && <tr><td colSpan="5" className="muted">No price changes recorded yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="row">
              <h2 style={{ flex: 1, margin: 0 }}>{editingProductId ? 'Edit product' : 'Add product'}</h2>
              {editingProductId && <button className="btn alt sm" onClick={() => { setEditingProductId(null); setP(blankP); }}>Cancel</button>}
            </div>
            {!editingProductId && <><label>Item code</label><input value={nextCode || 'Loading…'} readOnly /></>}
            <label>Name</label><input value={p.name} onChange={sp('name')} />
            <div className="row">
              <div style={{ flex: 1 }}><label>Category</label><input value={p.category} onChange={sp('category')} /></div>
              <div style={{ width: 90 }}><label>Unit</label><input value={p.unit} onChange={sp('unit')} /></div>
            </div>
            <label>Standard / certificate</label><input value={p.standard_cert} onChange={sp('standard_cert')} placeholder="e.g. EN 397" />
            <label>Supplier</label>
            <select value={p.supplier_id} onChange={sp('supplier_id')}>
              <option value="">None</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <div className="row">
              <div style={{ flex: 1 }}><label>Cost (Rs)</label><input type="number" min="0" step="0.01" value={p.cost_price} onChange={sp('cost_price')} /></div>
              <div style={{ flex: 1 }}><label>Sell price (Rs)</label><input type="number" min="0" step="0.01" value={p.sell_price} onChange={sp('sell_price')} /></div>
              <div style={{ flex: 1 }}><label>Reorder at</label><input type="number" value={p.reorder_level} onChange={sp('reorder_level')} /></div>
            </div>
            {editingProductId && (
              <><label>Price change reason (if changed)</label><input value={p.price_reason} onChange={sp('price_reason')} /></>
            )}
            <label className="row" style={{ marginTop: 8 }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={p.tracks_expiry} onChange={(e) => setP({ ...p, tracks_expiry: e.target.checked })} />
              Tracks expiry
            </label>
            <label className="row">
              <input type="checkbox" style={{ width: 'auto' }} checked={p.tracks_serial} onChange={(e) => setP({ ...p, tracks_serial: e.target.checked })} />
              Tracks serial numbers
            </label>
            <p><button className="btn" onClick={saveProduct}>{editingProductId ? 'Save changes' : 'Add product'}</button></p>
          </div>
        </div>
      )}

      {tab === 'batches' && (
        <>
          <div className="grid">
            <div className="card">
              <h2>Adjust stock</h2>
              <label>Batch</label>
              <select value={a.batch_id} onChange={sa('batch_id')}>
                <option value="">Select batch…</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.sku} – {b.product_name} / {b.batch_no} ({b.quantity_remaining})</option>)}
              </select>
              <label>Change (+ add / − remove)</label><input type="number" step="1" value={a.change} onChange={sa('change')} />
              <label>Reason (required)</label><input value={a.reason} onChange={sa('reason')} />
              <p><button className="btn" disabled={!a.batch_id || !a.change || !Number.isInteger(Number(a.change)) || Number(a.change) === 0 || !a.reason.trim()} onClick={adjust}>Save adjustment</button></p>
            </div>
            <div className="card">
              <h2>Write off expired / damaged</h2>
              <label>Batch</label>
              <select value={w.batch_id} onChange={sw('batch_id')}>
                <option value="">Select batch…</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.sku} – {b.batch_no} ({b.quantity_remaining}){b.is_expired ? ' [EXPIRED]' : ''}</option>)}
              </select>
              <label>Quantity to write off</label><input type="number" min="1" step="1" value={w.quantity} onChange={sw('quantity')} />
              <label>Reason</label><input value={w.reason} onChange={sw('reason')} placeholder="e.g. Expired batch disposal" />
              <p><button className="btn" disabled={!w.batch_id || !(Number(w.quantity) > 0) || !w.reason.trim()} onClick={writeOff}>Write off stock</button></p>
            </div>
          </div>

          <div className="card">
            <h2>Batches (FIFO order)</h2>
            <div className="table-scroll">
              <table>
                <thead><tr><th>SKU</th><th>Product</th><th>Batch</th><th>Serial</th><th className="num">Remaining</th><th>Expiry</th><th>Inspection due</th></tr></thead>
                <tbody>
                  {batches.map((b) => (
                    <tr key={b.id}>
                      <td>{b.sku}</td>
                      <td>{b.product_name}</td>
                      <td>{b.batch_no}</td>
                      <td>{b.serial_no || '—'}</td>
                      <td className="num">{b.quantity_remaining}</td>
                      <td>
                        {b.expiry_date ? String(b.expiry_date).slice(0, 10) : '—'}{' '}
                        {b.is_expired ? <span className="tag red">Expired</span> : null}
                      </td>
                      <td>{b.inspection_due_date ? String(b.inspection_due_date).slice(0, 10) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'grn' && (
        <div className="two">
          <div className="card">
            <h2>Receive from Purchase Order</h2>
            <p className="muted">Every received batch requires either an exact expiry date or a shelf-life time period.</p>
            <label>Open Purchase Order</label>
            <select value={grnPoId} onChange={(e) => selectGrnPo(e.target.value)}>
              <option value="">Select PO…</option>
              {pos.filter((po) => ['draft', 'sent'].includes(po.status)).map((po) => (
                <option key={po.id} value={po.id}>PO #{po.id} — {po.supplier_name} ({po.status})</option>
              ))}
            </select>
            {grnPoItems.map((it, idx) => (
              <div className="card" key={idx} style={{ marginTop: 10 }}>
                <b>{it.sku} – {it.product_name}</b>
                <div className="row">
                  <div style={{ flex: 1 }}><label>Batch no</label><input value={it.batch_no} onChange={(e) => {
                    const copy = [...grnPoItems]; copy[idx].batch_no = e.target.value; setGrnPoItems(copy);
                  }} /></div>
                  <div style={{ width: 90 }}><label>Qty</label><input type="number" min="1" value={it.quantity} onChange={(e) => {
                    const copy = [...grnPoItems]; copy[idx].quantity = e.target.value; setGrnPoItems(copy);
                  }} /></div>
                </div>
                <label>Expiry (required)</label>
                <div className="row">
                  <select style={{ width: 'auto' }} value={it.expiry_mode} onChange={(e) => {
                    const copy = [...grnPoItems]; copy[idx].expiry_mode = e.target.value; setGrnPoItems(copy);
                  }}>
                    <option value="period">Time period</option>
                    <option value="date">Exact date</option>
                  </select>
                  {it.expiry_mode === 'date' ? (
                    <input style={{ flex: 1 }} type="date" value={it.expiry_date} onChange={(e) => {
                      const copy = [...grnPoItems]; copy[idx].expiry_date = e.target.value; setGrnPoItems(copy);
                    }} />
                  ) : (
                    <>
                      <input style={{ width: 80 }} type="number" min="1" value={it.shelf_life_value} onChange={(e) => {
                        const copy = [...grnPoItems]; copy[idx].shelf_life_value = e.target.value; setGrnPoItems(copy);
                      }} />
                      <select style={{ width: 'auto' }} value={it.shelf_life_unit} onChange={(e) => {
                        const copy = [...grnPoItems]; copy[idx].shelf_life_unit = e.target.value; setGrnPoItems(copy);
                      }}>
                        <option value="days">Days</option>
                        <option value="months">Months</option>
                        <option value="years">Years</option>
                      </select>
                    </>
                  )}
                  <span className="muted">→ Exp: <b>{previewExpiry(it.expiry_mode, it.expiry_date, it.shelf_life_value, it.shelf_life_unit)}</b></span>
                </div>
              </div>
            ))}
            {grnPoId && <p><button className="btn" onClick={receivePo}>Receive PO into stock</button></p>}
          </div>

          <div className="card">
            <h2>Direct GRN (no PO)</h2>
            <p className="muted">Expiry date or shelf-life time period is required for batch traceability.</p>
            <label>Product</label>
            <select value={g.product_id} onChange={sg('product_id')}>
              <option value="">Select…</option>
              {products.map((x) => <option key={x.id} value={x.id}>{x.sku} – {x.name}</option>)}
            </select>
            <label>Batch number</label><input value={g.batch_no} onChange={sg('batch_no')} />
            <label>Serial number (if applicable)</label><input value={g.serial_no} onChange={sg('serial_no')} />
            <label>Quantity</label><input type="number" min="1" value={g.quantity} onChange={sg('quantity')} />
            <label>Expiry input method (required)</label>
            <div className="row">
              <select style={{ width: 'auto' }} value={g.expiry_mode} onChange={sg('expiry_mode')}>
                <option value="period">Time period</option>
                <option value="date">Exact date</option>
              </select>
              {g.expiry_mode === 'date' ? (
                <input style={{ flex: 1 }} type="date" value={g.expiry_date} onChange={sg('expiry_date')} />
              ) : (
                <>
                  <input style={{ width: 85 }} type="number" min="1" value={g.shelf_life_value} onChange={sg('shelf_life_value')} />
                  <select style={{ width: 'auto' }} value={g.shelf_life_unit} onChange={sg('shelf_life_unit')}>
                    <option value="days">Days</option>
                    <option value="months">Months</option>
                    <option value="years">Years</option>
                  </select>
                </>
              )}
            </div>
            <div className="muted" style={{ marginTop: 4 }}>
              Calculated expiry date: <b>{previewExpiry(g.expiry_mode, g.expiry_date, g.shelf_life_value, g.shelf_life_unit)}</b>
            </div>
            <label>Inspection due date (optional)</label><input type="date" value={g.inspection_due_date} onChange={sg('inspection_due_date')} />
            <p><button className="btn" onClick={receiveDirect}>Receive stock</button></p>
          </div>
        </div>
      )}

      {tab === 'pos' && (
        <div className="two">
          <div className="card">
            <h2>Purchase orders</h2>
            <div className="table-scroll">
              <table>
                <thead><tr><th>PO #</th><th>Supplier</th><th>Date</th><th>Status</th><th className="num">Total</th><th>Actions</th></tr></thead>
                <tbody>
                  {pos.map((po) => (
                    <tr key={po.id}>
                      <td>#{po.id}</td>
                      <td>{po.supplier_name}</td>
                      <td>{String(po.created_at).slice(0, 10)}</td>
                      <td><span className={`tag ${po.status === 'received' ? 'green' : po.status === 'cancelled' ? 'red' : 'amber'}`}>{po.status}</span></td>
                      <td className="num">{money(po.total_cost)}</td>
                      <td>
                        <div className="row">
                          <button className="btn alt sm" onClick={() => openPdf(`/purchase-orders/${po.id}.pdf`).catch((e) => setErr(e.message))}>PDF</button>
                          {po.status === 'draft' && <button className="btn alt sm" onClick={() => updatePoStatus(po.id, 'sent')}>Mark sent</button>}
                          {['draft', 'sent'].includes(po.status) && (
                            <>
                              <button className="btn sm" onClick={() => { setTab('grn'); selectGrnPo(String(po.id)); }}>Receive</button>
                              <button className="btn alt sm" onClick={() => updatePoStatus(po.id, 'cancelled')}>Cancel</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!pos.length && <tr><td colSpan="6" className="muted">No purchase orders yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>New Purchase Order</h2>
            <label>Supplier</label>
            <select value={poForm.supplier_id} onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })}>
              <option value="">Select supplier…</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.lead_time_days}d lead)</option>)}
            </select>
            {poForm.items.map((it, idx) => (
              <div key={idx} className="row" style={{ marginTop: 8 }}>
                <select style={{ flex: 2 }} value={it.product_id} onChange={(e) => {
                  const prod = products.find((x) => String(x.id) === e.target.value);
                  const copy = [...poForm.items];
                  copy[idx] = { ...copy[idx], product_id: e.target.value, unit_cost: prod ? prod.cost_price : copy[idx].unit_cost };
                  setPoForm({ ...poForm, items: copy });
                }}>
                  <option value="">Product…</option>
                  {products.map((x) => <option key={x.id} value={x.id}>{x.sku} – {x.name}</option>)}
                </select>
                <input style={{ width: 65 }} type="number" min="1" placeholder="Qty" value={it.quantity} onChange={(e) => {
                  const copy = [...poForm.items]; copy[idx].quantity = e.target.value; setPoForm({ ...poForm, items: copy });
                }} />
                <input style={{ width: 95 }} type="number" min="0" step="0.01" placeholder="Cost (Rs)" value={it.unit_cost} onChange={(e) => {
                  const copy = [...poForm.items]; copy[idx].unit_cost = e.target.value; setPoForm({ ...poForm, items: copy });
                }} />
              </div>
            ))}
            <p className="row">
              <button className="btn alt sm" onClick={() => setPoForm({ ...poForm, items: [...poForm.items, { product_id: '', quantity: 10, unit_cost: '' }] })}>+ Line</button>
            </p>
            <label>Notes</label><input value={poForm.notes} onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })} />
            <p><button className="btn" onClick={createPo}>Create & send PO</button></p>
          </div>
        </div>
      )}

      {tab === 'suppliers' && (
        <>
          <div className="two">
            <div>
              <div className="card">
                <h2>Supplier-Wise Performance Tracking</h2>
                <p className="muted">Track lead time accuracy, PO fulfillment rate, total spend, and active stock per supplier.</p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Supplier</th><th className="num">Products</th><th className="num">Promised / Actual Lead</th>
                        <th className="num">POs (Rec/Tot)</th><th className="num">On-Time %</th><th className="num">Total Spend</th><th />
                      </tr>
                    </thead>
                    <tbody>
                      {supplierPerf.map((s) => (
                        <tr key={s.id}>
                          <td><b>{s.name}</b><div className="muted">{s.email || s.phone || '—'}</div></td>
                          <td className="num">{s.product_count}</td>
                          <td className="num">{s.lead_time_days}d / <b>{s.avg_actual_lead_days !== null ? `${s.avg_actual_lead_days}d` : '—'}</b></td>
                          <td className="num">{s.received_pos} / {s.total_pos}</td>
                          <td style={{ minWidth: 115 }}>
                            {s.on_time_pct !== null ? (
                              <>
                                <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                                  <span className={`tag ${s.on_time_pct >= 80 ? 'green' : 'amber'}`}>{s.on_time_pct}%</span>
                                </div>
                                <div className="meter-track">
                                  <div className={`meter-fill ${s.on_time_pct >= 80 ? 'ok' : 'warn'}`} style={{ width: `${s.on_time_pct}%` }} />
                                </div>
                              </>
                            ) : '—'}
                          </td>
                          <td className="num">{money(s.total_spend)}</td>
                          <td>
                            <div className="row">
                              <button className="btn alt sm" onClick={() => viewSupplierScorecard(s.id)}>Scorecard</button>
                              <button className="btn alt sm" onClick={() => { setEditingSupId(s.id); setSup({ name: s.name, email: s.email || '', phone: s.phone || '', lead_time_days: s.lead_time_days }); }}>Edit</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedSupplierPerf && (
                <div className="card">
                  <div className="row" style={{ marginBottom: 8 }}>
                    <h3 style={{ flex: 1, margin: 0 }}>Supplier Scorecard — {selectedSupplierPerf.supplier.name}</h3>
                    <button className="btn alt sm" onClick={() => setSelectedSupplierPerf(null)}>Close</button>
                  </div>
                  <h4>Supplied Products ({selectedSupplierPerf.products.length})</h4>
                  <table>
                    <thead><tr><th>SKU</th><th>Product</th><th className="num">Sellable Stock</th><th className="num">30d Sold</th></tr></thead>
                    <tbody>
                      {selectedSupplierPerf.products.map((pr) => (
                        <tr key={pr.id}>
                          <td>{pr.sku}</td><td>{pr.name}</td>
                          <td className="num">{pr.sellable_stock <= pr.reorder_level ? <span className="tag red">{pr.sellable_stock}</span> : pr.sellable_stock}</td>
                          <td className="num">{pr.sold_30_days}</td>
                        </tr>
                      ))}
                      {!selectedSupplierPerf.products.length && <tr><td colSpan="4" className="muted">No products assigned.</td></tr>}
                    </tbody>
                  </table>
                  <h4 style={{ marginTop: 14 }}>PO & Delivery History</h4>
                  <table>
                    <thead><tr><th>PO #</th><th>Status</th><th>Created</th><th>Received</th><th className="num">Lead (d)</th><th className="num">Cost</th></tr></thead>
                    <tbody>
                      {selectedSupplierPerf.orders.map((o) => (
                        <tr key={o.id}>
                          <td>#{o.id}</td>
                          <td><span className={`tag ${o.status === 'received' ? 'green' : 'amber'}`}>{o.status}</span></td>
                          <td>{String(o.created_at).slice(0, 10)}</td>
                          <td>{o.received_at ? String(o.received_at).slice(0, 10) : '—'}</td>
                          <td className="num">{o.actual_lead_days !== null ? `${o.actual_lead_days}d` : '—'}</td>
                          <td className="num">{money(o.total_cost)}</td>
                        </tr>
                      ))}
                      {!selectedSupplierPerf.orders.length && <tr><td colSpan="6" className="muted">No purchase orders yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="row">
                <h2 style={{ flex: 1, margin: 0 }}>{editingSupId ? 'Edit supplier' : 'Add supplier'}</h2>
                {editingSupId && <button className="btn alt sm" onClick={() => { setEditingSupId(null); setSup(blankS); }}>Cancel</button>}
              </div>
              <label>Name</label><input value={sup.name} onChange={(e) => setSup({ ...sup, name: e.target.value })} />
              <label>Email</label><input type="email" value={sup.email} onChange={(e) => setSup({ ...sup, email: e.target.value })} />
              <label>Phone</label><input value={sup.phone} onChange={(e) => setSup({ ...sup, phone: e.target.value })} />
              <label>Promised lead time (days)</label><input type="number" min="0" value={sup.lead_time_days} onChange={(e) => setSup({ ...sup, lead_time_days: e.target.value })} />
              <p><button className="btn" onClick={saveSupplier}>{editingSupId ? 'Save supplier' : 'Add supplier'}</button></p>
            </div>
          </div>
        </>
      )}

      {tab === 'movements' && (
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h2 style={{ flex: 1, margin: 0 }}>All Stock Movements</h2>
            <input style={{ maxWidth: 230 }} placeholder="Search SKU, product, batch, reason…" value={moveSearch} onChange={(e) => setMoveSearch(e.target.value)} />
            <select style={{ width: 'auto' }} value={moveTypeFilter} onChange={(e) => setMoveTypeFilter(e.target.value)}>
              <option value="">All types</option>
              <option value="grn">GRN</option>
              <option value="sale">Sale</option>
              <option value="adjustment">Adjustment</option>
              <option value="return">Return</option>
              <option value="write_off">Write-off</option>
            </select>
          </div>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Date</th><th>Type</th><th>Product</th><th>Batch</th><th className="num">Qty</th><th>Reason</th><th>User</th></tr></thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td>{String(m.created_at).slice(0, 16).replace('T', ' ')}</td>
                    <td><span className={`tag ${m.quantity > 0 ? 'green' : 'amber'}`}>{m.type}</span></td>
                    <td>{m.sku} – {m.product_name}</td>
                    <td>{m.batch_no || '—'}</td>
                    <td className="num">{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
                    <td>{m.reason || '—'}</td>
                    <td>{m.user_name || '—'}</td>
                  </tr>
                ))}
                {!movements.length && <tr><td colSpan="7" className="muted">No movements recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
