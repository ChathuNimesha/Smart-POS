import { lazy, Suspense, useEffect, useState } from 'react';
import { api, setToken, setUnauthorizedHandler } from './api';
import Login from './components/Login.jsx';
import { Icons } from './components/Icons.jsx';
import { ToastContainer } from './components/Toast.jsx';

const loadDashboard = () => import('./pages/Dashboard.jsx');
const loadPOS = () => import('./pages/POS.jsx');
const loadCustomers = () => import('./pages/Customers.jsx');
const loadInventory = () => import('./pages/Inventory.jsx');
const loadAlerts = () => import('./pages/Alerts.jsx');
const loadForecast = () => import('./pages/Forecast.jsx');
const loadPromotions = () => import('./pages/Promotions.jsx');
const loadAssistant = () => import('./pages/Assistant.jsx');
const loadAICampaigns = () => import('./pages/AICampaigns.jsx');
const loadUsers = () => import('./pages/Users.jsx');
const loadPurchaseOrders = () => import('./pages/PurchaseOrders.jsx');
const loadInvoiceTemplate = () => import('./pages/InvoiceTemplate.jsx');

const Dashboard = lazy(loadDashboard);
const POS = lazy(loadPOS);
const Customers = lazy(loadCustomers);
const Inventory = lazy(loadInventory);
const Alerts = lazy(loadAlerts);
const Forecast = lazy(loadForecast);
const Promotions = lazy(loadPromotions);
const Assistant = lazy(loadAssistant);
const AICampaigns = lazy(loadAICampaigns);
const Users = lazy(loadUsers);
const PurchaseOrders = lazy(loadPurchaseOrders);
const InvoiceTemplate = lazy(loadInvoiceTemplate);

const PAGES = [
  ['Dashboard', Dashboard, ['admin', 'manager'], loadDashboard, Icons.Dashboard],
  ['POS', POS, ['admin', 'manager', 'cashier'], loadPOS, Icons.POS],
  ['Customers', Customers, ['admin', 'manager', 'cashier'], loadCustomers, Icons.Customers],
  ['Inventory', Inventory, ['admin', 'manager', 'storekeeper'], loadInventory, Icons.Inventory],
  ['Alerts', Alerts, ['admin', 'manager', 'storekeeper'], loadAlerts, Icons.Alerts],
  ['Forecast', Forecast, ['admin', 'manager', 'storekeeper'], loadForecast, Icons.Forecast],
  ['Promotions', Promotions, ['admin', 'manager'], loadPromotions, Icons.Promotions],
  ['AI Assistant', Assistant, ['admin', 'manager'], loadAssistant, Icons.Assistant],
  ['AI Campaigns', AICampaigns, ['admin', 'manager'], loadAICampaigns, Icons.Promotions],
  ['Users', Users, ['admin'], loadUsers, Icons.Users],
  ['Purchasing', PurchaseOrders, ['purchasing'], loadPurchaseOrders, Icons.Inventory],
  ['Invoice Template', InvoiceTemplate, ['admin', 'finance'], loadInvoiceTemplate, Icons.File],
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

const initials = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'U';

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const [entering, setEntering] = useState(false);

  const handleLogin = (u) => {
    setEntering(true);
    setUser(u);
    setTimeout(() => setEntering(false), 800);
  };
  const [page, setPage] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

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

  if (!user) return (
    <>
      <Login onLogin={handleLogin} />
      <ToastContainer />
    </>
  );

  const allowed =
    Array.isArray(user.permissions) && user.permissions.length > 0
      ? PAGES.filter((p) => user.permissions.includes(p[0]))
      : PAGES.filter((p) => p[2].includes(user.role));
  const [name, Page] = allowed.find((p) => p[0] === page) || allowed[0];

  const selectPage = (nextName) => {
    setPage(nextName);
    setMenuOpen(false);
  };

  return (
    <div className="app-shell app-enter">
      {entering && (
        <div className="login-splash" role="status" aria-live="polite">
          <div className="login-splash-card">
            <div className="brand-icon-box splash-logo">SP</div>
            <div className="splash-title">Welcome, {user.name}</div>
            <div className="splash-sub">Loading your Smart POS workspace…</div>
            <div className="splash-bar"><div className="splash-bar-fill" /></div>
          </div>
        </div>
      )}
      <div className={`sidebar-backdrop ${menuOpen ? 'open' : ''}`} onClick={() => setMenuOpen(false)} />
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon-box">SP</div>
          <div>
            <strong>Smart POS</strong>
            <span>Safety Equipment ERP</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {allowed.map(([n, , , preload, Icon]) => (
            <button
              key={n}
              className={`nav-item ${n === name ? 'on' : ''}`}
              onMouseEnter={() => preload()}
              onFocus={() => preload()}
              onClick={() => selectPage(n)}
            >
              <Icon size={17} />
              <span>{n}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-card">
            <div className="avatar">{initials(user.name)}</div>
            <div className="user-meta">
              <div className="u-name">{user.name}</div>
              <span className="role-chip">{user.role}</span>
            </div>
          </div>
          <button className="logout-side" onClick={logout}>
            <Icons.Logout size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="main-wrap">
        <header className="topbar-sub">
          <button
            type="button"
            className="menu-toggle"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Toggle navigation"
          >
            <Icons.Menu size={18} />
          </button>
          <h1 className="topbar-title">{name}</h1>
          <span className="topbar-status">
            <span className="live-dot" />
            <span>FIFO &amp; Audit Active</span>
          </span>
        </header>

        <main className="workspace">
          <Suspense fallback={<PageSkeleton />}>
            <div key={name} className="page-enter">
              <Page user={user} />
            </div>
          </Suspense>
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
