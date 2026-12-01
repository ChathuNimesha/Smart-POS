// Multi-provider LLM client: supports Gemini (free tier), Groq (free tier), OpenRouter, OpenAI, Anthropic, Ollama (local), and 'local' (rule-based).

function detectProvider(apiKey = process.env.LLM_API_KEY, explicit = process.env.LLM_PROVIDER) {
  if (explicit) return String(explicit).trim().toLowerCase();
  if (!apiKey) return null;
  if (apiKey.startsWith('AIza')) return 'gemini';
  if (apiKey.startsWith('gsk_')) return 'groq';
  if (apiKey.startsWith('sk-or-')) return 'openrouter';
  if (apiKey.startsWith('sk-ant-')) return 'anthropic';
  if (apiKey.startsWith('sk-')) return 'openai';
  return 'anthropic';
}

const OPENAI_COMPAT_ENDPOINTS = {
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', defaultModel: 'llama-3.3-70b-versatile' },
  openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', defaultModel: 'meta-llama/llama-3.3-70b-instruct:free' },
  openai: { url: 'https://api.openai.com/v1/chat/completions', defaultModel: 'gpt-4o-mini' },
};

async function callJson(url, headers, body, extractText) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(d.error?.message || d.error || `LLM request failed (${r.status})`);
    err.status = r.status >= 400 && r.status < 600 ? r.status : 502;
    throw err;
  }
  return extractText(d);
}

async function complete({ system, user, max_tokens = 800 }) {
  const apiKey = process.env.LLM_API_KEY;
  const provider = detectProvider(apiKey, process.env.LLM_PROVIDER);

  if (!provider) {
    const e = new Error('LLM_API_KEY is not configured');
    e.status = 503;
    throw e;
  }

  if (provider === 'local') {
    const e = new Error('Local provider must be handled via localAi');
    e.status = 500;
    throw e;
  }

  if (provider === 'ollama') {
    const baseUrl = (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, '');
    return callJson(
      `${baseUrl}/api/chat`,
      {},
      {
        model: process.env.LLM_MODEL || 'llama3.2',
        stream: false,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      },
      (d) => d.message?.content || ''
    );
  }

  if (!apiKey) {
    const e = new Error('LLM_API_KEY is not configured');
    e.status = 503;
    throw e;
  }

  if (provider === 'gemini') {
    const model = process.env.LLM_MODEL || 'gemini-2.5-flash';
    return callJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {},
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: max_tokens },
      },
      (d) => (d.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n')
    );
  }

  if (OPENAI_COMPAT_ENDPOINTS[provider]) {
    const cfg = OPENAI_COMPAT_ENDPOINTS[provider];
    return callJson(
      cfg.url,
      { Authorization: `Bearer ${apiKey}` },
      {
        model: process.env.LLM_MODEL || cfg.defaultModel,
        max_tokens,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      },
      (d) => d.choices?.[0]?.message?.content || ''
    );
  }

  // Default: Anthropic Messages API
  return callJson(
    'https://api.anthropic.com/v1/messages',
    { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    {
      model: process.env.LLM_MODEL || 'claude-sonnet-4-5-20250929',
      max_tokens,
      system,
      messages: [{ role: 'user', content: user }],
    },
    (d) => d.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n')
  );
}

module.exports = { complete, detectProvider };
