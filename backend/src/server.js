require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/health', require('./routes/health'));
app.use('/api/public', require('./routes/public'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/products', require('./routes/products'));
app.use('/api/stock', require('./routes/stock'));
app.use('/api/sales', require('./routes/sales'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/promotions', require('./routes/promotions'));
app.use('/api/forecast', require('./routes/forecast'));
app.use('/api/assistant', require('./routes/assistant'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/invoices', require('./routes/invoices'));

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });

const port = process.env.PORT || 4000;
app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`);
  if (process.env.ENABLE_SCHEDULER !== 'false') require('./services/scheduler').start();
});
