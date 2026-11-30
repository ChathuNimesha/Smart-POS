let token = localStorage.getItem('token');
export const setToken = (t) => { token = t; t ? localStorage.setItem('token', t) : localStorage.removeItem('token'); };

export async function api(path, { method = 'GET', body, raw } = {}) {
  const r = await fetch('/api' + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return r;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}

export async function openPdf(path) {        // PDF needs the auth header, so fetch as a blob
  const r = await api(path, { raw: true });
  if (!r.ok) return alert('Could not open file');
  window.open(URL.createObjectURL(await r.blob()), '_blank');
}
export const money = (n) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
