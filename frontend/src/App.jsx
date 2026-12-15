import { lazy, Suspense, useEffect, useState } from 'react';
import { api, setToken, setUnauthorizedHandler } from './api';
import Login from './components/Login.jsx';

const loadDashboard = () => import('./pages/Dashboard.jsx');
const loadPOS = () => import('./pages/POS.jsx');
const loadCustomers = () => import('./pages/Customers.jsx');
const loadInventory = () => import('./pages/Inventory.jsx');
const loadAlerts = () => import('./pages/Alerts.jsx');
const loadForecast = () => import('./pages/Forecast.jsx');
const loadPromotions = () => import('./pages/Promotions.jsx');
const loadAssistant = () => import('./pages/Assistant.jsx');
const loadUsers = () => import('./pages/Users.jsx');

const Dashboard = lazy(loadDashboard);
const POS = lazy(loadPOS);
const Customers = lazy(loadCustomers);
const Inventory = lazy(loadInventory);
const Alerts = lazy(loadAlerts);
const Forecast = lazy(loadForecast);
const Promotions = lazy(loadPromotions);
const Assistant = lazy(loadAssistant);
const Users = lazy(loadUsers);

const PAGES = [
  ['Dashboard', Dashboard, ['admin', 'manager'], loadDashboard],
  ['POS', POS, ['admin', 'manager', 'cashier'], loadPOS],
  ['Customers', Customers, ['admin', 'manager', 'cashier'], loadCustomers],
  ['Inventory', Inventory, ['admin', 'manager', 'storekeeper'], loadInventory],
  ['Alerts', Alerts, ['admin', 'manager', 'storekeeper'], loadAlerts],
  ['Forecast', Forecast, ['admin', 'manager', 'storekeeper'], loadForecast],
  ['Promotions', Promotions, ['admin', 'manager'], loadPromotions],
  ['AI Assistant', Assistant, ['admin', 'manager'], loadAssistant],
  ['Users', Users, ['admin'], loadUsers],
];

function PageSkeleton() {
  return (
    <div className="fade-in">
      <div className="grid">
        {[1, 2, 3, 4].map((i) => (
          <div className="card" key={i}>
            <div className="skeleton sk-sm" style={{ width: '45%' }} />
            <div className="skeleton sk-lg" style={{ width: '70%', marginTop: 10 }} />
            <div className="skeleton sk-sm" style={{ width: '55%', marginTop: 8 }} />
          </div>
        ))}
      </div>
      <div className="card">
        <div className="skeleton sk-md" style={{ width: '30%', marginBottom: 14 }} />
        <div className="skeleton sk-block" />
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
      <header className="topbar">
        <div className="brand-mark">
          <span className="brand-dot" />
          <strong>Smart <b>POS</b></strong>
        </div>
        <nav aria-label="Main navigation">
          {allowed.map(([n, , , preload]) => (
            <button
              key={n}
              className={n === name ? 'on' : ''}
              onMouseEnter={() => preload()}
              onFocus={() => preload()}
              onClick={() => setPage(n)}
            >
              {n}
            </button>
          ))}
        </nav>
        <div className="user-pill">
          <span className="user-name">{user.name}</span>
          <span className="role-chip">{user.role}</span>
        </div>
        <button className="btn alt sm logout-btn" onClick={logout}>Log out</button>
      </header>
      <main>
        <Suspense fallback={<PageSkeleton />}>
          <div key={name} className="page-enter">
            <Page user={user} />
          </div>
        </Suspense>
      </main>
    </>
  );
}
