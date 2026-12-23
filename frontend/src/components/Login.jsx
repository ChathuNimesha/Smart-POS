import { useState } from 'react';
import { api, setToken } from '../api';
import PasswordInput from './PasswordInput.jsx';
import { toast } from './Toast.jsx';
import { isEmail, requiredText, validPassword } from '../validation';

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot' | 'reset'
  const [f, setF] = useState({ email: '', password: '', name: '', code: '', newPassword: '', confirmPassword: '' });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [devCode, setDevCode] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const switchMode = (next) => {
    setErr('');
    setOk('');
    if (next !== 'reset') setDevCode('');
    setMode(next);
  };

  const handleAuth = async (e) => {
    e?.preventDefault();
    setErr(''); setOk(''); setBusy(true);
    if (!isEmail(f.email) || !requiredText(f.email)) {
      const message = 'Enter a valid email address';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    if (mode === 'register' && !requiredText(f.name)) {
      const message = 'Full name is required';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    if (!String(f.password || '').trim()) {
      const message = 'Password is required';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    if (mode === 'register' && !validPassword(f.password)) {
      const message = 'Password must be at least 8 characters';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    try {
      if (mode === 'register') await api('/auth/register', { method: 'POST', body: f });
      const d = await api('/auth/login', { method: 'POST', body: { email: f.email, password: f.password } });
      setToken(d.token);
      localStorage.setItem('user', JSON.stringify(d.user));
      onLogin(d.user);
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };

  const requestReset = async (e) => {
    e?.preventDefault();
    setErr(''); setOk(''); setDevCode(''); setBusy(true);
    if (!isEmail(f.email) || !requiredText(f.email)) {
      const message = 'Enter a valid account email address';
      setErr(message); toast.error(message); setBusy(false); return;
    }
    try {
      const res = await api('/auth/forgot-password', { method: 'POST', body: { email: f.email } });
      setOk(res.message);
      if (res.dev_code) setDevCode(res.dev_code);
      setMode('reset');
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (e) => {
    e?.preventDefault();
    setErr(''); setOk('');
    if (f.newPassword !== f.confirmPassword) {
      const message = 'Passwords do not match';
      setErr(message); toast.error(message); return;
    }
    if (!validPassword(f.newPassword)) {
      const message = 'Password must be at least 8 characters';
      setErr(message); toast.error(message); return;
    }
    setBusy(true);
    try {
      const res = await api('/auth/reset-password', {
        method: 'POST',
        body: { email: f.email, code: f.code, new_password: f.newPassword },
      });
      setOk(res.message);
      setDevCode('');
      setF({ ...f, password: '', code: '', newPassword: '', confirmPassword: '' });
      setMode('login');
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-pill">SAFETY EQUIPMENT ERP & POS</div>
          <h1>Smart <span>POS</span> &amp; Inventory</h1>
          <p className="auth-lead">
            Enterprise-grade POS built for certified industrial safety suppliers — batch FIFO, automated compliance, and AI insights.
          </p>
          <ul className="auth-features">
            <li><span>✓</span> Sequential <code>UIS</code> invoicing &amp; quotation conversion</li>
            <li><span>✓</span> FIFO batch allocation &amp; statutory inspection alerts</li>
            <li><span>✓</span> Supplier &amp; customer performance scorecards</li>
            <li><span>✓</span> Database-grounded AI assistant &amp; email automation</li>
          </ul>
        </div>

        <div className="auth-form-pane">
          {mode === 'login' && (
            <form onSubmit={handleAuth} className="fade-in">
              <h2>Welcome back</h2>
              <p className="muted">Sign in with your staff account to continue.</p>
              <label htmlFor="login-email">Email</label>
              <input id="login-email" type="email" value={f.email} onChange={set('email')} placeholder="name@company.com" autoComplete="email" required />
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
                <label htmlFor="login-pw" style={{ margin: 0 }}>Password</label>
                <button type="button" className="link-btn" onClick={() => switchMode('forgot')}>
                  Forgot password?
                </button>
              </div>
              <PasswordInput id="login-pw" value={f.password} onChange={set('password')} autoComplete="current-password" />
              {err && <div className="err">{err}</div>}
              {ok && <div className="okmsg">{ok}</div>}
              <div className="row" style={{ marginTop: 16 }}>
                <button type="submit" className="btn" style={{ flex: 1 }} disabled={busy}>
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
                <button type="button" className="btn alt" disabled={busy} onClick={() => switchMode('register')}>
                  First-time setup
                </button>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleAuth} className="fade-in">
              <h2>First-time admin setup</h2>
              <p className="muted">Create the initial administrator account for an empty database.</p>
              <label htmlFor="reg-name">Full name</label>
              <input id="reg-name" value={f.name} onChange={set('name')} placeholder="Admin User" required />
              <label htmlFor="reg-email">Email</label>
              <input id="reg-email" type="email" value={f.email} onChange={set('email')} placeholder="admin@company.com" required />
              <label htmlFor="reg-pw">Password (8+ characters)</label>
              <PasswordInput id="reg-pw" value={f.password} onChange={set('password')} autoComplete="new-password" />
              {err && <div className="err">{err}</div>}
              <div className="row" style={{ marginTop: 16 }}>
                <button type="submit" className="btn" style={{ flex: 1 }} disabled={busy}>
                  {busy ? 'Creating…' : 'Create admin'}
                </button>
                <button type="button" className="btn alt" disabled={busy} onClick={() => switchMode('login')}>
                  Back to login
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={requestReset} className="fade-in">
              <h2>Reset your password</h2>
              <p className="muted">Enter your account email and we will generate a 6-digit verification code (valid for 15 minutes).</p>
              <label htmlFor="fp-email">Account email</label>
              <input id="fp-email" type="email" value={f.email} onChange={set('email')} placeholder="name@company.com" required />
              {err && <div className="err">{err}</div>}
              <div className="row" style={{ marginTop: 16 }}>
                <button type="submit" className="btn" style={{ flex: 1 }} disabled={busy || !f.email.trim()}>
                  {busy ? 'Sending code…' : 'Send reset code'}
                </button>
                <button type="button" className="btn alt" disabled={busy} onClick={() => switchMode('login')}>
                  Back
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={submitReset} className="fade-in">
              <h2>Enter verification code</h2>
              <p className="muted">Enter the 6-digit code sent to <b>{f.email}</b> and choose a new password.</p>
              {ok && <div className="okmsg">{ok}</div>}
              {devCode && (
                <div className="tag blue" style={{ display: 'block', padding: '8px 10px', marginBottom: 8 }}>
                  Dev mode (SMTP not set) — verification code: <b>{devCode}</b>
                </div>
              )}
              <label htmlFor="rp-code">6-digit code</label>
              <input id="rp-code" inputMode="numeric" maxLength={6} value={f.code} onChange={set('code')} placeholder="123456" required />
              <label htmlFor="rp-new">New password (8+ characters)</label>
              <PasswordInput id="rp-new" value={f.newPassword} onChange={set('newPassword')} autoComplete="new-password" />
              <label htmlFor="rp-confirm">Confirm new password</label>
              <PasswordInput id="rp-confirm" value={f.confirmPassword} onChange={set('confirmPassword')} autoComplete="new-password" />
              {err && <div className="err">{err}</div>}
              <div className="row" style={{ marginTop: 16 }}>
                <button type="submit" className="btn" style={{ flex: 1 }} disabled={busy}>
                  {busy ? 'Resetting…' : 'Update password'}
                </button>
                <button type="button" className="btn alt" disabled={busy} onClick={() => switchMode('forgot')}>
                  Resend
                </button>
                <button type="button" className="btn alt" disabled={busy} onClick={() => switchMode('login')}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
