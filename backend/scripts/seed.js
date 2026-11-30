// Demo data: admin user, suppliers, safety products, customers, batches, 90 days of sales, promotion rules.
// Usage: npm run seed   (needs DB set up and .env filled). Safe to run on an EMPTY database only.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../src/db');

let seed = 42; const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const ymd = (d) => d.toISOString().slice(0, 10);
const daysFrom = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

(async () => {
  const [[{ c }]] = await pool.query('SELECT COUNT(*) c FROM users');
  if (c > 0) { console.log('Database not empty – aborting.'); process.exit(1); }

  await pool.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
    ['Demo Admin', 'admin@demo.com', await bcrypt.hash('Admin@1234', 10), 'admin']);
  for (const [n, e, r] of [['Demo Manager', 'manager@demo.com', 'manager'], ['Demo Cashier', 'cashier@demo.com', 'cashier'], ['Demo Storekeeper', 'store@demo.com', 'storekeeper']])
    await pool.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)', [n, e, await bcrypt.hash('Demo@1234', 10), r]);

  const [s1] = await pool.query("INSERT INTO suppliers (name,email,lead_time_days) VALUES ('SafeSource Ltd','orders@safesource.example',7)");
  const [s2] = await pool.query("INSERT INTO suppliers (name,email,lead_time_days) VALUES ('FireGuard Wholesale','sales@fireguard.example',14)");

  // [sku, name, category, cost, price, reorder, standard, expiry?, supplier, avg daily demand]
  const P = [
    ['FE-9KG', 'Fire Extinguisher 9kg Powder', 'Fire', 35, 59, 20, 'EN 3', 1, s2, 2.5],
    ['FE-CO2', 'Fire Extinguisher 5kg CO2', 'Fire', 60, 98, 10, 'EN 3', 1, s2, 1.2],
    ['HH-01', 'Safety Helmet (white)', 'Head', 4, 9.5, 50, 'EN 397', 0, s1, 6],
    ['HR-01', 'Full Body Harness', 'Height', 28, 49, 15, 'EN 361', 0, s1, 1.5],
    ['RS-FFP2', 'Respirator FFP2 (box of 20)', 'Respiratory', 12, 22, 40, 'EN 149', 1, s1, 4],
    ['GL-CUT', 'Cut-resistant Gloves', 'Hand', 2.2, 5.9, 100, 'EN 388', 0, s1, 9],
    ['BT-S3', 'Safety Boots S3', 'Foot', 22, 44, 25, 'EN ISO 20345', 0, s1, 2],
    ['GG-01', 'Safety Goggles', 'Eye', 1.8, 4.5, 60, 'EN 166', 0, s1, 5],
    ['EW-500', 'Eyewash Station 500ml', 'First aid', 6, 14, 20, 'EN 15154', 1, s1, 0.8],
    ['FA-KIT', 'First Aid Kit (workplace)', 'First aid', 9, 21, 15, 'BS 8599-1', 1, s1, 1.5],
    ['HV-JKT', 'Hi-Vis Jacket', 'Clothing', 5, 12, 40, 'EN ISO 20471', 0, s1, 0],        // no sales -> slow moving
    ['SG-EXIT', 'Fire Exit Sign', 'Signage', 1.5, 4, 30, '', 0, s1, 0],                  // no sales -> slow moving
  ];
  const prods = [];
  for (const p of P) {
    const [r] = await pool.query(
      `INSERT INTO products (sku,name,category,cost_price,sell_price,reorder_level,standard_cert,tracks_expiry,supplier_id) VALUES (?,?,?,?,?,?,?,?,?)`,
      [p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8].insertId]);
    prods.push({ id: r.insertId, price: p[4], demand: p[9], expiry: p[7] });
  }

  const custs = [];
  const C = [['BuildRight Construction', 1], ['Northern Rail Services', 1], ['Greenfield Logistics', 1], ['Apex Scaffolding', 0], ['City Facilities Mgmt', 1], ['Harbour Marine Works', 0], ['Metro Warehousing', 1], ['Ironclad Fabrication', 1]];
  for (const [name, consent] of C) {
    const [r] = await pool.query('INSERT INTO customers (company_name,contact_person,email,credit_days,marketing_consent,consent_date) VALUES (?,?,?,?,?,?)',
      [name, 'Purchasing', `${name.split(' ')[0].toLowerCase()}@example.com`, 30, consent, consent ? new Date() : null]);
    custs.push(r.insertId);
  }

  // One big batch per product (+ a second near-expiry batch for expiry products)
  const batchOf = {};
  for (const p of prods) {
    const exp = p.expiry ? ymd(daysFrom(400)) : null;
    const [b] = await pool.query('INSERT INTO stock_batches (product_id,batch_no,quantity_received,quantity_remaining,expiry_date) VALUES (?,?,?,?,?)',
      [p.id, `B-${p.id}-A`, 600, 600, exp]);
    batchOf[p.id] = { id: b.insertId, sold: 0 };
    if (p.expiry) await pool.query('INSERT INTO stock_batches (product_id,batch_no,quantity_received,quantity_remaining,expiry_date) VALUES (?,?,?,?,?)',
      [p.id, `B-${p.id}-OLD`, 12, 12, ymd(daysFrom(20 + Math.floor(rnd() * 40)))]);
  }

  // 90 days of invoices
  for (let back = 89; back >= 0; back--) {
    const when = daysFrom(-back); when.setHours(10 + Math.floor(rnd() * 6), 0, 0, 0);
    const lines = [];
    for (const p of prods) {
      if (p.demand === 0) continue;
      const q = Math.round(p.demand * (0.4 + rnd() * 1.2));
      if (q > 0) lines.push({ p, q });
    }
    // split the day's lines into 1-3 invoices
    const groups = [[], [], []]; lines.forEach((l, i) => groups[i % 3].push(l));
    for (const g of groups.filter((g) => g.length)) {
      const total = g.reduce((a, l) => a + l.q * l.p.price, 0);
      const [s] = await pool.query(
        "INSERT INTO sales (invoice_no,customer_id,payment_method,payment_status,subtotal,total,created_at) VALUES (?,?,?,?,?,?,?)",
        [`SEED-${back}-${g[0].p.id}`, custs[Math.floor(rnd() * custs.length)], 'credit', back > 30 ? 'paid' : 'unpaid', total, total, when]);
      for (const l of g) {
        await pool.query('INSERT INTO sale_items (sale_id,product_id,batch_id,quantity,unit_price) VALUES (?,?,?,?,?)', [s.insertId, l.p.id, batchOf[l.p.id].id, l.q, l.p.price]);
        batchOf[l.p.id].sold += l.q;
      }
    }
  }
  for (const p of prods) await pool.query('UPDATE stock_batches SET quantity_remaining=GREATEST(quantity_received-?,0) WHERE id=?', [batchOf[p.id].sold, batchOf[p.id].id]);

  await pool.query(`INSERT INTO promotion_rules (name,trigger_type,params,requires_approval) VALUES
    ('Near-expiry clearance','near_expiry','{"days_to_expiry":60,"discount_pct":15}',1),
    ('Slow-moving offer','slow_moving','{"discount_pct":10}',1),
    ('Repeat-order reminder','repeat_reminder','{"days":60}',1)`);

  console.log('Seeded. Login: admin@demo.com / Admin@1234 (others: manager@, cashier@, store@demo.com / Demo@1234)');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
