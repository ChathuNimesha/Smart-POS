import { useEffect, useState } from 'react';
import { api, money, openPdf } from '../api';

export default function POS() {
  const [q, setQ] = useState(''); const [products, setProducts] = useState([]); const [customers, setCustomers] = useState([]);
  const [cart, setCart] = useState([]); const [customer, setCustomer] = useState('');
  const [pay, setPay] = useState('cash'); const [due, setDue] = useState(''); const [disc, setDisc] = useState(''); const [reason, setReason] = useState('');
  const [msg, setMsg] = useState(null); const [err, setErr] = useState('');

  useEffect(() => { api('/customers').then(setCustomers).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(() => api('/products?q=' + encodeURIComponent(q)).then(setProducts).catch(() => {}), 200); return () => clearTimeout(t); }, [q, msg]);

  const add = (p) => setCart((c) => c.find((i) => i.id === p.id) ? c.map((i) => i.id === p.id ? { ...i, qty: i.qty + 1 } : i) : [...c, { ...p, qty: 1 }]);
  const setQty = (id, qty) => setCart((c) => c.map((i) => i.id === id ? { ...i, qty: Math.max(1, +qty || 1) } : i));
  const subtotal = cart.reduce((a, i) => a + i.qty * Number(i.sell_price), 0);
  const total = subtotal - (+disc || 0);

  const checkout = async () => {
    setErr(''); setMsg(null);
    try {
      const r = await api('/sales', { method: 'POST', body: {
        customer_id: customer || null, payment_method: pay, due_date: pay === 'credit' ? due || null : null,
        discount: +disc || 0, discount_reason: reason, items: cart.map((i) => ({ product_id: i.id, quantity: i.qty })) } });
      setMsg(r); setCart([]); setDisc(''); setReason('');
    } catch (e) { setErr(e.message); }
  };

  return (
    <div className="two">
      <div className="card">
        <h2>Products</h2>
        <input placeholder="Search name or SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
        <table><thead><tr><th>SKU</th><th>Name</th><th>Price</th><th>Stock</th><th /></tr></thead><tbody>
          {products.map((p) => <tr key={p.id}><td>{p.sku}</td><td>{p.name}</td><td>{money(p.sell_price)}</td>
            <td>{Number(p.stock) <= p.reorder_level ? <span className="tag red">{p.stock}</span> : p.stock}</td>
            <td><button className="btn sm" disabled={Number(p.stock) < 1} onClick={() => add(p)}>Add</button></td></tr>)}
        </tbody></table>
      </div>
      <div className="card">
        <h2>Sale</h2>
        {cart.map((i) => <div className="row" key={i.id} style={{ marginBottom: 6 }}>
          <span style={{ flex: 1 }}>{i.name}</span>
          <input type="number" min="1" style={{ width: 70 }} value={i.qty} onChange={(e) => setQty(i.id, e.target.value)} />
          <button className="btn alt sm" onClick={() => setCart(cart.filter((c) => c.id !== i.id))}>✕</button></div>)}
        {!cart.length && <p className="muted">Cart is empty</p>}
        <label>Customer (needed for invoice email)</label>
        <select value={customer} onChange={(e) => setCustomer(e.target.value)}><option value="">Walk-in</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}</select>
        <label>Payment</label>
        <select value={pay} onChange={(e) => setPay(e.target.value)}><option value="cash">Cash</option><option value="card">Card</option><option value="credit">Credit account</option></select>
        {pay === 'credit' && <><label>Due date</label><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></>}
        <label>Discount (amount)</label><input type="number" min="0" value={disc} onChange={(e) => setDisc(e.target.value)} />
        {+disc > 0 && <><label>Discount reason (required)</label><input value={reason} onChange={(e) => setReason(e.target.value)} /></>}
        <p>Subtotal {money(subtotal)}<br /><span className="stat">{money(total)}</span></p>
        {err && <div className="err">{err}</div>}
        <button className="btn" disabled={!cart.length} onClick={checkout}>Complete sale</button>
        {msg && <div className="okmsg">Sale {msg.invoice_no} saved. <button className="btn alt sm" onClick={() => openPdf(`/invoices/${msg.sale_id}.pdf`)}>Open invoice PDF</button></div>}
      </div>
    </div>
  );
}
