// Thin wrapper over the Anthropic Messages API (set LLM_API_KEY; optional LLM_MODEL).
async function complete({ system, user, max_tokens = 800 }) {
  if (!process.env.LLM_API_KEY) { const e = new Error('LLM_API_KEY is not configured'); e.status = 503; throw e; }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.LLM_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.LLM_MODEL || 'claude-sonnet-4-5-20250929', max_tokens, system, messages: [{ role: 'user', content: user }] }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || 'LLM request failed');
  return d.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}
module.exports = { complete };
