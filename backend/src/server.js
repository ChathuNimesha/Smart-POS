const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');
const { ensureSchema } = require('./migrate');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

let schemaReadyPromise = null;
function ready() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = ensureSchema().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

// Health check runs before schema gate so deployment diagnostics always respond
app.use('/api/health', require('./routes/health'));

app.use(async (req, res, next) => {
  try {
    await ready();
    next();
  } catch (err) {
    console.error('Database initialization failed:', err.message);
    res.status(503).json({
      error: 'Database unavailable. Check DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, and DB_SSL environment variables.',
    });
  }
});

app.use('/api/public', require('./routes/public'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/suppliers', require('./routes/suppliers'));
app.use('/api/purchase-orders', require('./routes/purchaseOrders'));
app.use('/api/products', require('./routes/products'));
app.use('/api/stock', require('./routes/stock'));
app.use('/api/sales', require('./routes/sales'));
app.use('/api/invoice-template', require('./routes/invoiceTemplate'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/promotions', require('./routes/promotions'));
app.use('/api/forecast', require('./routes/forecast'));
app.use('/api/assistant', require('./routes/assistant'));
app.use('/api/campaigns', require('./routes/campaigns'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/invoices', require('./routes/invoices'));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
});

const port = process.env.PORT || 4000;

async function start() {
  await ready();
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on port ${port}`);
    if (process.env.ENABLE_SCHEDULER !== 'false') require('./services/scheduler').start();
  });
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { app, ready, start };
