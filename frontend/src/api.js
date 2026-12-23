const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api';

let token = localStorage.getItem('token');
let onUnauthorized = null;

export const setToken = (t) => {
  token = t;
  t ? localStorage.setItem('token', t) : localStorage.removeItem('token');
};

export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

export async function api(path, { method = 'GET', body, raw } = {}) {
  let r;
  try {
    r = await fetch(API_BASE + path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(`Cannot reach backend API (${API_BASE}). Verify the server is running and environment variables are set.`);
  }

  if (r.status === 401 && onUnauthorized && !path.startsWith('/auth/login')) {
    onUnauthorized();
  }
  if (raw) return r;

  const text = await r.text();
  let d = {};
  try {
    d = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(r.ok ? 'Invalid JSON response from server' : `Backend returned HTTP ${r.status}`);
  }
  if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
  return d;
}

export async function openPdf(path) {
  const r = await api(path, { raw: true });
  if (!r.ok) throw new Error('Could not open PDF');
  const url = URL.createObjectURL(await r.blob());
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function downloadFile(path, filename) {
  const r = await api(path, { raw: true });
  if (!r.ok) throw new Error(`Could not download ${filename}`);
  const link = document.createElement('a');
  const url = URL.createObjectURL(await r.blob());
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const money = (n) =>
  `Rs ${Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
