const cron = require('node-cron');
const pool = require('../db');
const { generateAlerts } = require('../routes/alerts');
const { createCampaign, sendCampaign } = require('./promotions');

async function runRules() {
  const [rules] = await pool.query('SELECT * FROM promotion_rules WHERE active=1 AND trigger_type<>"manual"');
  for (const rule of rules) {
    const id = await createCampaign(rule);
    if (id && !rule.requires_approval) await sendCampaign(id, null);   // auto-send only when the rule allows it
  }
}

function start() {
  cron.schedule('30 7 * * *', () => generateAlerts().catch(console.error));
  cron.schedule('0 8 * * *', () => runRules().catch(console.error));
  console.log('Scheduler started (alerts 07:30, promotion rules 08:00)');
}
module.exports = { start, runRules };
