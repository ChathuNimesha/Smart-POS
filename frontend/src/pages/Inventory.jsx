import { useEffect, useState } from 'react';
import { api, money } from '../api';

const blankP = {
  name: '', category: '', unit: 'pcs', cost_price: '', sell_price: '',
  reorder_level: 10, standard_cert: '', tracks_expiry: false, tracks_serial: false, supplier_id: '', price_reason: '',
};
const blankG = { product_id: '', batch_no: '', serial_no: '', quantity: '', expiry_date: '', inspection_due_date: '' };
const blankA = { batch_id: '', change: '', reason: '' };
const blankW = { batch_id: '', quantity: '', reason: '' };
const blankS = { name: '', email: '', phone: '', lead_time_days: 7 };

export default function Inventory({ user }) {
  const [tab, setTab] = useState('products');
  const [q, setQ] = useState('');
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [pos, setPos] = useState([]);
  const [movements, setMovements] = useState([]);
  const [nextCode, setNextCode] = useState('');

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

  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const canEditProduct = ['admin', 'manager'].includes(user.role);

  const loadCore = () => {
    api('/products?q=' + encodeURIComponent(q)).then(setProducts).catch((e) => setErr(e.message));
    api('/stock/batches').then(setBatches).catch((e) => setErr(e.message));
    api('/suppliers').then(setSuppliers).catch((e) => setErr(e.message));
    api('/products/next-code').then((r) => setNextCode(r.code)).catch(() => {});
  };

  const loadPos = () => api('/purchase-orders').then(setPos).catch((e) => setErr(e.message));
  const loadMovements = () => api(`/stock/movements${moveTypeFilter ? `?type=${moveTypeFilter}` : ''}`).then(setMovements).catch((e) => setErr(e.message));

  useEffect(() => {
    const t = setTimeout(loadCore, 150);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (tab === 'pos' || tab === 'grn') loadPos();
    if (tab === 'movements') loadMovements();
  }, [tab, moveTypeFilter]);

  const run = async (fn) => {
    setErr(''); setOk('');
    try { await fn(); loadCore(); }
    catch (e) { setErr(e.message); }
  };

  const saveProduct = () => run(async () => {
    if (editingProductId) {
      await api(`/products/${editingProductId}`, { method: 'PUT', body: p });
      setOk('Product updated');
      setEditingProductId(null);
    } else {
      const created = await api('/products', { method: 'POST', body: p });
      setOk(`Product ${created.sku} added`);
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
        expiry_date: '',
        inspection_due_date: '',
      })));
    } catch (e) { setErr(e.message); }
  };

  const receiveDirect = () => run(async () => {
    await api('/stock/grn', { method: 'POST', body: { items: [{ ...g, quantity: +g.quantity }] } });
    setG(blankG);
    setOk('Stock received (FEFO batch created)');
  });

  const receivePo = () => run(async () => {
    await api('/stock/grn', {
      method: 'POST',
      body: {
        purchase_order_id: +grnPoId,
        items: grnPoItems.map((it) => ({ ...it, quantity: +it.quantity })),
      },
    });
    setGrnPoId('');
    setGrnPoItems([]);
    loadPos();
    setOk('Purchase order received into stock batches');
  });

  const adjust = () => run(async () => {
    await api('/stock/adjust', { method: 'POST', body: { batch_id: +a.batch_id, change: +a.change, reason: a.reason } });
    setA(blankA);
    setOk('Stock adjusted and recorded for review');
  });

  const writeOff = () => run(async () => {
    await api('/stock/write-off', { method: 'POST', body: { batch_id: +w.batch_id, quantity: +w.quantity, reason: w.reason } });
    setW(blankW);
    setOk('Stock written off and logged');
  });

  const saveSupplier = () => run(async () => {
    if (editingSupId) {
      await api(`/suppliers/${editingSupId}`, { method: 'PUT', body: sup });
      setOk('Supplier updated');
      setEditingSupId(null);
    } else {
      await api('/suppliers', { method: 'POST', body: sup });
      setOk('Supplier added');
    }
    setSup(blankS);
  });

  const createPo = () => run(async () => {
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
  });

  const updatePoStatus = (id, status) => run(async () => {
    await api(`/purchase-orders/${id}/status`, { method: 'POST', body: { status } });
    loadPos();
    setOk(`PO #${id} marked ${status}`);
  });

  const sp = (k) => (e) => setP({ ...p, [k]: e.target.value });
  const sg = (k) => (e) => setG({ ...g, [k]: e.target.value });
  const sa = (k) => (e) => setA({ ...a, [k]: e.target.value });
  const sw = (k) => (e) => setW({ ...w, [k]: e.target.value });

  return (
    <>
      <div className="tabs">
        {[
          ['products', 'Products'],
          ['batches', 'Batches & Adjustments'],
          ['grn', 'Receive Stock (GRN)'],
          ['pos', 'Purchase Orders'],
          ['suppliers', 'Suppliers'],
          ['movements', 'Stock Movements'],
        ].map(([key, label]) => (
          <button key={key} className={`tab ${tab === key ? 'on' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {err && <div className="err">{err}</div>}
      {ok && <div className="okmsg">{ok}</div>}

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
              <div style={{ flex: 1 }}><label>Cost</label><input type="number" step="0.01" value={p.cost_price} onChange={sp('cost_price')} /></div>
              <div style={{ flex: 1 }}><label>Sell price</label><input type="number" step="0.01" value={p.sell_price} onChange={sp('sell_price')} /></div>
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
            <h2>Batches (FEFO order)</h2>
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
                  <div style={{ flex: 1 }}><label>Expiry</label><input type="date" value={it.expiry_date} onChange={(e) => {
                    const copy = [...grnPoItems]; copy[idx].expiry_date = e.target.value; setGrnPoItems(copy);
                  }} /></div>
                </div>
              </div>
            ))}
            {grnPoId && <p><button className="btn" onClick={receivePo}>Receive PO into stock</button></p>}
          </div>

          <div className="card">
            <h2>Direct GRN (no PO)</h2>
            <label>Product</label>
            <select value={g.product_id} onChange={sg('product_id')}>
              <option value="">Select…</option>
              {products.map((x) => <option key={x.id} value={x.id}>{x.sku} – {x.name}</option>)}
            </select>
            <label>Batch number</label><input value={g.batch_no} onChange={sg('batch_no')} />
            <label>Serial number (if applicable)</label><input value={g.serial_no} onChange={sg('serial_no')} />
            <label>Quantity</label><input type="number" min="1" value={g.quantity} onChange={sg('quantity')} />
            <label>Expiry date</label><input type="date" value={g.expiry_date} onChange={sg('expiry_date')} />
            <label>Inspection due date</label><input type="date" value={g.inspection_due_date} onChange={sg('inspection_due_date')} />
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
                <input style={{ width: 80 }} type="number" step="0.01" placeholder="Cost" value={it.unit_cost} onChange={(e) => {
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
        <div className="two">
          <div className="card">
            <h2>Suppliers</h2>
            <table>
              <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th className="num">Lead days</th><th className="num">Products</th><th /></tr></thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.name}</b></td><td>{s.email || '—'}</td><td>{s.phone || '—'}</td>
                    <td className="num">{s.lead_time_days}</td><td className="num">{s.product_count}</td>
                    <td><button className="btn alt sm" onClick={() => { setEditingSupId(s.id); setSup({ name: s.name, email: s.email || '', phone: s.phone || '', lead_time_days: s.lead_time_days }); }}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card">
            <div className="row">
              <h2 style={{ flex: 1, margin: 0 }}>{editingSupId ? 'Edit supplier' : 'Add supplier'}</h2>
              {editingSupId && <button className="btn alt sm" onClick={() => { setEditingSupId(null); setSup(blankS); }}>Cancel</button>}
            </div>
            <label>Name</label><input value={sup.name} onChange={(e) => setSup({ ...sup, name: e.target.value })} />
            <label>Email</label><input type="email" value={sup.email} onChange={(e) => setSup({ ...sup, email: e.target.value })} />
            <label>Phone</label><input value={sup.phone} onChange={(e) => setSup({ ...sup, phone: e.target.value })} />
            <label>Lead time (days)</label><input type="number" min="0" value={sup.lead_time_days} onChange={(e) => setSup({ ...sup, lead_time_days: e.target.value })} />
            <p><button className="btn" onClick={saveSupplier}>{editingSupId ? 'Save supplier' : 'Add supplier'}</button></p>
          </div>
        </div>
      )}

      {tab === 'movements' && (
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <h2 style={{ flex: 1, margin: 0 }}>Stock movement audit log</h2>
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
