import { useEffect, useState } from 'react';
import { KeyRound, Plus, UserCheck, UserX, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function StaffPage() {
  const { token } = useAuth();
  const [staff, setStaff] = useState([]);
  const [activity, setActivity] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    username: '',
    full_name: '',
    phone: '',
    password: '',
    role_name: 'STAFF',
    employee_code: '',
    designation: 'Staff',
  });

  async function loadData() {
    const [sRes, aRes] = await Promise.all([
      fetch('/api/staff', { headers: { Authorization: `Bearer ${token}` } }),
      fetch('/api/staff/activity', { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    if (sRes.ok) setStaff(await sRes.json());
    if (aRes.ok) setActivity(await aRes.json());
  }

  useEffect(() => {
    loadData();
  }, [token]);

  async function createStaff(e) {
    e.preventDefault();
    const res = await fetch('/api/staff', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Failed to create staff');
      return;
    }
    setShowModal(false);
    setForm({
      username: '',
      full_name: '',
      phone: '',
      password: '',
      role_name: 'STAFF',
      employee_code: '',
      designation: 'Staff',
    });
    loadData();
  }

  async function toggleActive(u) {
    const res = await fetch(`/api/staff/${u.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ is_active: !u.is_active }),
    });
    if (res.ok) loadData();
  }

  async function resetPassword(u) {
    const pwd = prompt(`Enter new password for ${u.username} (min 6 chars):`);
    if (!pwd || pwd.length < 6) return;
    const res = await fetch(`/api/staff/${u.id}/reset-password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ new_password: pwd }),
    });
    if (res.ok) alert('Password reset successfully');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E1410]">Staff Management</h1>
          <p className="text-xs text-stone-500">Manage owner &amp; brothers&apos; accounts</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#EA580C] to-[#DC2626] text-white text-xs font-semibold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Staff
        </button>
      </div>

      <div className="bg-white rounded-xl border border-orange-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-orange-50/70 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Username</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {staff.map((u) => (
                <tr key={u.id} className="hover:bg-orange-50/40">
                  <td className="px-5 py-3">
                    <p className="font-semibold text-[#1E1410]">{u.full_name}</p>
                    <p className="text-xs text-stone-500">{u.employee_code || u.designation}</p>
                  </td>
                  <td className="px-5 py-3 text-stone-600">{u.username}</td>
                  <td className="px-5 py-3">
                    <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-orange-100 text-[#EA580C]">
                      {u.role_name}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {u.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right space-x-2">
                    <button
                      onClick={() => toggleActive(u)}
                      className="p-1.5 rounded-lg text-stone-600 hover:bg-orange-50 cursor-pointer"
                      title={u.is_active ? 'Deactivate' : 'Activate'}
                    >
                      {u.is_active ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                    </button>
                    <button
                      onClick={() => resetPassword(u)}
                      className="p-1.5 rounded-lg text-stone-600 hover:bg-orange-50 cursor-pointer"
                      title="Reset Password"
                    >
                      <KeyRound className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-orange-100 p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#1E1410] mb-3">Recent Staff Activity</h2>
        <div className="space-y-2 text-xs">
          {activity.map((a) => (
            <div key={a.id} className="flex justify-between py-1.5 border-b border-stone-100">
              <span>
                <span className="font-semibold">{a.username || 'System'}</span> — {a.action}{' '}
                {a.details ? `(${a.details})` : ''}
              </span>
              <span className="text-stone-400">
                {new Date(a.created_at).toLocaleString('en-IN')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#1E1410]">Add Staff Account</h2>
              <button onClick={() => setShowModal(false)} className="text-stone-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={createStaff} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Username"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Emp Code (EMP-003)"
                  value={form.employee_code}
                  onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                />
              </div>
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min 6 chars)"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
