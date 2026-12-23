import { useEffect, useState } from 'react';
import { api, money, openPdf } from '../api';
import { toast } from '../components/Toast.jsx';
import { positiveInteger, nonNegativeNumber } from '../validation';

const blankLine = () => ({ product_id: '', quantity: '1', unit_cost: '' });

export default function PurchaseOrders() {
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([blankLine()]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const loadOrders = () => api('/purchase-orders').then(setOrders).catch((e) => setErr(e.message));
  useEffect(() => {
    Promise.all([api('/suppliers'), api('/products')])
      .then(([supplierRows, productRows]) => {
        setSuppliers(supplierRows);
        setProducts(productRows);
      })
      .catch((e) => setErr(e.message));
    loadOrders();
  }, []);

  const updateItem = (index, key, value) => {
    setItems((current) => current.map((item, i) => {
      if (i !== index) return item;
      if (key === 'product_id') {
        const product = products.find((row) => String(row.id) === value);
        return { ...item, product_id: value, unit_cost: product ? String(product.cost_price) : item.unit_cost };
      }
      return { ...item, [key]: value };
    }));
  };

  const createOrder = async () => {
    setErr('');
    if (!supplierId) {
      const message = 'Please select a supplier';
      setErr(message); toast.error(message); return;
    }
    const invalidLine = items.some((item) =>
      !item.product_id ||
      !positiveInteger(item.quantity) ||
      !nonNegativeNumber(item.unit_cost)
    );
    if (invalidLine) {
      const message = 'Each PO line requires a product, positive quantity, and valid unit cost';
      setErr(message); toast.error(message); return;
    }
    setBusy(true);
    try {
      const result = await api('/purchase-orders', {
        method: 'POST',
        body: {
          supplier_id: Number(supplierId),
          status: 'draft',
          notes,
          items: items.map((item) => ({
            product_id: Number(item.product_id),
            quantity: Number(item.quantity),
            unit_cost: Number(item.unit_cost),
          })),
        },
      });
      setNotes('');
      setItems([blankLine()]);
      setSupplierId('');
      await loadOrders();
      toast.success(`Draft purchase order #${result.id} created`);
    } catch (e) {
      setErr(e.message);
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="two">
        <div className="card">
          <h2>Purchase Orders</h2>
          <div className="table-scroll">
            <table>
              <thead><tr><th>PO #</th><th>Supplier</th><th>Date</th><th>Status</th><th className="num">Total</th><th /></tr></thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td><b>PO-{order.id}</b></td>
                    <td>{order.supplier_name}</td>
                    <td>{String(order.created_at).slice(0, 10)}</td>
                    <td>{order.status}</td>
                    <td className="num">{money(order.total_cost)}</td>
                    <td>
                      <button
                        className="btn alt sm"
                        onClick={() => openPdf(`/purchase-orders/${order.id}.pdf`).catch((e) => setErr(e.message))}
                      >
                        PDF
                      </button>
                    </td>
                  </tr>
                ))}
                {!orders.length && <tr><td colSpan="6" className="muted">No purchase orders yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h2>Create Purchase Order</h2>
          <label>Supplier</label>
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Select supplier…</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
          {items.map((item, index) => (
            <div className="row" key={index} style={{ marginTop: 10 }}>
              <select style={{ flex: 2 }} value={item.product_id} onChange={(e) => updateItem(index, 'product_id', e.target.value)}>
                <option value="">Select product…</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>)}
              </select>
              <input
                type="number"
                min="1"
                aria-label={`Quantity for line ${index + 1}`}
                value={item.quantity}
                onChange={(e) => updateItem(index, 'quantity', e.target.value)}
              />
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Unit cost (Rs)"
                aria-label={`Unit cost for line ${index + 1}`}
                value={item.unit_cost}
                onChange={(e) => updateItem(index, 'unit_cost', e.target.value)}
              />
              {items.length > 1 && (
                <button className="btn alt sm" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}>Remove</button>
              )}
            </div>
          ))}
          <p><button className="btn alt sm" onClick={() => setItems((current) => [...current, blankLine()])}>+ Add line</button></p>
          <label>Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
          <p><button className="btn" disabled={busy || !supplierId || items.some((item) => !item.product_id || !item.quantity || item.unit_cost === '')} onClick={createOrder}>
            {busy ? 'Creating…' : 'Create draft PO'}
          </button></p>
        </div>
      </div>
    </>
  );
}
