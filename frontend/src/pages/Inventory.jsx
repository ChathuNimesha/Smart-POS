import { useEffect, useState } from 'react';
import { api, money } from '../api';

const blankP = { name: '', category: '', cost_price: '', sell_price: '', reorder_level: 10, standard_cert: '', tracks_expiry: false };
const blankG = { product_id: '', batch_no: '', quantity: '', expiry_date: '', inspection_due_date: '' };
const blankA = { batch_id: '', change: '', reason: '' };

export default function Inventory() {
  const [products, setProducts] = useState([]); const [batches, setBatches] = useState([]);
  const [nextCode, setNextCode] = useState('');
  const [p, setP] = useState(blankP); const [g, setG] = useState(blankG); const [a, setA] = useState(blankA);
  const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const load = () => {
    api('/products').then(setProducts).catch((e) => setErr(e.message));
    api('/stock/batches').then(setBatches).catch((e) => setErr(e.message));
    api('/products/next-code').then((r) => setNextCode(r.code)).catch((e) => setErr(e.message));
  };
  useEffect(load, []);
  const run = async (fn) => { setErr(''); setOk(''); try { await fn(); load(); } catch (e) { setErr(e.message); } };
  const addProduct = () => run(async () => {
    const created = await api('/products', { method: 'POST', body: p });
    setP(blankP); setOk(`Product ${created.sku} added`);
  });
  const receive = () => run(async () => { await api('/stock/grn', { method: 'POST', body: { items: [{ ...g, quantity: +g.quantity }] } }); setG(blankG); setOk('Stock received (FEFO batch created)'); });
  const adjust = () => run(async () => {
    await api('/stock/adjust', { method: 'POST', body: { batch_id: +a.batch_id, change: +a.change, reason: a.reason } });
    setA(blankA); setOk('Stock adjusted and recorded for review');
  });
  const sp = (k) => (e) => setP({ ...p, [k]: e.target.value }); const sg = (k) => (e) => setG({ ...g, [k]: e.target.value });
  const sa = (k) => (e) => setA({ ...a, [k]: e.target.value });
  return (<>
    {err && <div className="err">{err}</div>}{ok && <div className="okmsg">{ok}</div>}
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))' }}>
      <div className="card"><h2>Add product</h2>
        <label>Item code</label><input value={nextCode || 'Loading…'} readOnly /><label>Name</label><input value={p.name} onChange={sp('name')} />
        <label>Category</label><input value={p.category} onChange={sp('category')} /><label>Standard / certificate</label><input value={p.standard_cert} onChange={sp('standard_cert')} />
        <div className="row"><div style={{ flex: 1 }}><label>Cost</label><input type="number" value={p.cost_price} onChange={sp('cost_price')} /></div>
          <div style={{ flex: 1 }}><label>Price</label><input type="number" value={p.sell_price} onChange={sp('sell_price')} /></div>
          <div style={{ flex: 1 }}><label>Reorder at</label><input type="number" value={p.reorder_level} onChange={sp('reorder_level')} /></div></div>
        <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={p.tracks_expiry} onChange={(e) => setP({ ...p, tracks_expiry: e.target.checked })} />Tracks expiry</label>
        <button className="btn" onClick={addProduct}>Add product</button></div>
      <div className="card"><h2>Receive stock (GRN)</h2>
        <label>Product</label><select value={g.product_id} onChange={sg('product_id')}><option value="">Select…</option>{products.map((x) => <option key={x.id} value={x.id}>{x.sku} – {x.name}</option>)}</select>
        <label>Batch number</label><input value={g.batch_no} onChange={sg('batch_no')} /><label>Quantity</label><input type="number" value={g.quantity} onChange={sg('quantity')} />
        <label>Expiry date</label><input type="date" value={g.expiry_date} onChange={sg('expiry_date')} />
        <label>Inspection due</label><input type="date" value={g.inspection_due_date} onChange={sg('inspection_due_date')} />
        <button className="btn" onClick={receive}>Receive</button></div>
      <div className="card"><h2>Adjust stock</h2>
        <label>Batch</label><select value={a.batch_id} onChange={sa('batch_id')}><option value="">Select batch…</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.sku} – {b.product_name} / {b.batch_no} ({b.quantity_remaining} available)</option>)}</select>
        <label>Change in units (positive to add, negative to remove)</label><input type="number" step="1" value={a.change} onChange={sa('change')} />
        <label>Reason</label><input value={a.reason} onChange={sa('reason')} />
        <button className="btn" disabled={!a.batch_id || !a.change || !Number.isInteger(Number(a.change)) || Number(a.change) === 0 || !a.reason.trim()} onClick={adjust}>Save adjustment</button>
      </div>
    </div>
    <div className="card"><h2>Products</h2><table><thead><tr><th>Item code</th><th>Name</th><th>Price</th><th>Stock</th><th>Reorder at</th></tr></thead><tbody>
      {products.map((x) => <tr key={x.id}><td>{x.sku}</td><td>{x.name}</td><td>{money(x.sell_price)}</td><td>{x.stock}</td><td>{x.reorder_level}</td></tr>)}</tbody></table></div>
    <div className="card"><h2>Batches (FEFO order)</h2><table><thead><tr><th>Product</th><th>Batch</th><th>Remaining</th><th>Expiry</th></tr></thead><tbody>
      {batches.map((b) => <tr key={b.id}><td>{b.product_name}</td><td>{b.batch_no}</td><td>{b.quantity_remaining}</td><td>{b.expiry_date ? String(b.expiry_date).slice(0, 10) : '—'}</td></tr>)}</tbody></table></div>
  </>);
}
