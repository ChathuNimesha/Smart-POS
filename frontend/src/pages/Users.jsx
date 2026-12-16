import { useEffect, useState } from 'react';
import { api } from '../api';
import PasswordInput from '../components/PasswordInput.jsx';
import { toast } from '../components/Toast.jsx';

const blank = { name: '', email: '', password: '', role: 'cashier' };

export default function Users({ user }) {
  const [rows, setRows] = useState([]);
  const [f, setF] = useState(blank);
  const [resetId, setResetId] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const load = () => api('/users').then(setRows).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const act = async (fn, successMsg) => {
    setErr(''); setOk('');
    try { await fn(); setOk(successMsg); toast.success(successMsg); load(); }
    catch (e) { setErr(e.message); toast.error(e.message); }
  };

  const createUser = () => act(async () => {
    await api('/auth/register', { method: 'POST', body: f });
    setF(blank);
  }, 'User created');

  const updateUser = (u, patch) => act(
    () => api(`/users/${u.id}`, { method: 'PATCH', body: patch }),
    'User updated'
  );

  const resetPw = () => act(async () => {
    await api(`/users/${resetId}/reset-password`, { method: 'POST', body: { password: newPassword } });
    setResetId(null);
    setNewPassword('');
  }, 'Password reset');

  return (
    <div className="two">
      <div className="card">
        <h2>Staff accounts</h2>
        {err && <div className="err">{err}</div>}
        {ok && <div className="okmsg">{ok}</div>}
        <div className="table-scroll">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td>{u.name} {u.id === user.id && <span className="tag blue">you</span>}</td>
                  <td>{u.email}</td>
                  <td>
                    <select
                      style={{ width: 'auto', padding: 4 }}
                      value={u.role}
                      disabled={u.id === user.id}
                      onChange={(e) => updateUser(u, { role: e.target.value })}
                    >
                      <option value="admin">admin</option>
                      <option value="manager">manager</option>
                      <option value="cashier">cashier</option>
                      <option value="storekeeper">storekeeper</option>
                      <option value="purchasing">purchasing</option>
                      <option value="finance">finance</option>
                    </select>
                  </td>
                  <td><span className={`tag ${u.active ? 'green' : 'red'}`}>{u.active ? 'Active' : 'Disabled'}</span></td>
                  <td>
                    <div className="row">
                      <button
                        className="btn alt sm"
                        disabled={u.id === user.id}
                        onClick={() => updateUser(u, { active: !u.active })}
                      >
                        {u.active ? 'Disable' : 'Enable'}
                      </button>
                      <button className="btn alt sm" onClick={() => { setResetId(u.id); setNewPassword(''); }}>
                        Reset PW
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {resetId && (
          <div className="card" style={{ marginTop: 12 }}>
            <h3>Reset password for user #{resetId}</h3>
            <div className="row">
              <div style={{ flex: 1 }}>
                <PasswordInput placeholder="New password (8+ chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
              </div>
              <button className="btn sm" onClick={resetPw}>Save password</button>
              <button className="btn alt sm" onClick={() => setResetId(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Add staff account</h2>
        <label>Full name</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <label>Email</label><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <label>Role</label>
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          <option value="cashier">Cashier</option>
          <option value="storekeeper">Storekeeper</option>
          <option value="purchasing">Purchasing</option>
          <option value="finance">Finance</option>
          <option value="manager">Manager</option>
          <option value="admin">Admin</option>
        </select>
        <label>Password (8+ chars)</label>
        <PasswordInput value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
        <p><button className="btn" onClick={createUser}>Create account</button></p>
      </div>
    </div>
  );
}

