const router = require('express').Router();
const { auth, role } = require('../middleware/auth');
const { computeForecasts, backtest, sma } = require('../services/forecast');

router.use(auth, role('admin', 'manager', 'storekeeper'));

router.get('/', async (req, res, next) => {
  try {
    const f = await computeForecasts();
    res.json(f.map(({ series, ...rest }) => rest).sort((a, b) => b.suggested_reorder - a.suggested_reorder));
  } catch (e) { next(e); }
});

// Backtest: forecast error on the last 14 days (WAPE = total abs error / total actual), vs a 28-day moving-average baseline
router.get('/evaluate', role('admin', 'manager'), async (req, res, next) => {
  try {
    const horizon = 14;
    const f = (await computeForecasts()).filter((p) => p.series.some((v) => v > 0));
    const acc = (method) => f.reduce((a, p) => { const b = backtest(p.series, horizon, method); return { e: a.e + b.absErr, y: a.y + b.actual, n: a.n + b.n }; }, { e: 0, y: 0, n: 0 });
    const ses = acc(undefined), base = acc((s) => sma(s, 28));
    const pct = (a) => (a.y ? +((a.e / a.y) * 100).toFixed(1) : null);
    res.json({ horizon_days: horizon, products_evaluated: f.length,
      ses: { mae_per_day: +(ses.e / (ses.n || 1)).toFixed(2), wape_pct: pct(ses) },
      moving_average_28d_baseline: { mae_per_day: +(base.e / (base.n || 1)).toFixed(2), wape_pct: pct(base) } });
  } catch (e) { next(e); }
});

module.exports = router;
