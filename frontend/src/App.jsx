import { useEffect, useState } from 'react';
import { api, setToken, setUnauthorizedHandler } from './api';
import Dashboard from './pages/Dashboard.jsx';
import POS from './pages/POS.jsx';
import Customers from './pages/Customers.jsx';
import Inventory from './pages/Inventory.jsx';
import Alerts from './pages/Alerts.jsx';
import Forecast from './pages/Forecast.jsx';
import Promotions from './pages/Promotions.jsx';
import Assistant from './pages/Assistant.jsx';
import Users from './pages/Users.jsx';

const PAGES = [
  ['Dashboard', Dashboard, ['admin', 'manager']],
  ['POS', POS, ['admin', 'manager', 'cashier']],
  ['Customers', Customers, ['admin', 'manager', 'cashier']],
  ['Inventory', Inventory, ['admin', 'manager', 'storekeeper']],
  ['Alerts', Alerts, ['admin', 'manager', 'storekeeper']],
  ['Forecast', Forecast, ['admin', 'manager', 'storekeeper']],
  ['Promotions', Promotions, ['admin', 'manager']],
  ['AI Assistant', Assistant, ['admin', 'manager']],
  ['Users', Users, ['admin']],
];

function Login({ onLogin }) {
  const [f, setF] = useState({ email: '', password: '', name: '' });
  const [mode, setMode] = useState('login');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setErr('');
    setBusy(true);
    try {
      if (mode === 'register') await api('/auth/register', { method: 'POST', body: f });
      const d = await api('/auth/login', { method: 'POST', body: f });
      setToken(d.token);
      localStorage.setItem('user', JSON.stringify(d.user));
      onLogin(d.user);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="card login">
      <h2>Smart POS <b style={{ color: 'var(--brand)' }}>& Inventory</b></h2>
      <p className="muted">Safety equipment POS, FEFO stock & AI assistant</p>
      {mode === 'register' && (
        <>
          <label>Name</label>
          <input value={f.name} onChange={set('name')} />
        </>
      )}
      <label>Email</label>
      <input value={f.email} onChange={set('email')} />
      <label>Password</label>
      <input
        type="password"
        value={f.password}
        onChange={set('password')}
        onKeyDown={(e) => e.key === 'Enter' && go()}
      />
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" disabled={busy} onClick={go}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create first admin'}
        </button>
        <button className="btn alt" disabled={busy} onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'First-time setup' : 'Back'}
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const [page, setPage] = useState(null);

  const logout = () => {
    setToken(null);
    localStorage.removeItem('user');
    setUser(null);
    setPage(null);
  };

  useEffect(() => {
    setUnauthorizedHandler(() => logout);
    if (localStorage.getItem('token')) {
      api('/auth/me')
        .then((res) => {
          setUser(res.user);
          localStorage.setItem('user', JSON.stringify(res.user));
        })
        .catch(() => logout());
    }
  }, []);

  if (!user) return <Login onLogin={setUser} />;

  const allowed = PAGES.filter((p) => p[2].includes(user.role));
  const [name, Page] = allowed.find((p) => p[0] === page) || allowed[0];

  return (
    <>
      <header>
        <strong>Smart <b>POS</b></strong>
        <nav>
          {allowed.map(([n]) => (
            <button key={n} className={n === name ? 'on' : ''} onClick={() => setPage(n)}>
              {n}
            </button>
          ))}
        </nav>
        <span className="muted" style={{ color: '#cfd8e3' }}>
          {user.name} ({user.role})
        </span>
        <button className="btn alt sm" onClick={logout}>Log out</button>
      </header>
      <main><Page user={user} /></main>
    </>
  );
}
