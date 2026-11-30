const router = require('express').Router();
const { auth, role } = require('../middleware/auth');
const { ask } = require('../services/assistant');

router.use(auth, role('admin', 'manager'));

router.post('/ask', async (req, res) => {
  const question = String(req.body.question || '').trim().slice(0, 500);
  if (!question) return res.status(400).json({ error: 'question required' });
  try { res.json(await ask(question)); }
  catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

module.exports = router;
