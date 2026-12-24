import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Edit3,
  Eye,
  KeyRound,
  Lock,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEPARTMENTS = ['Operations', 'Kitchen', 'Delivery', 'Management', 'Accounts'];
const MODULES = [
  'dashboard',
  'orders',
  'kitchen',
  'delivery',
  'customers',
  'menu',
  'inventory',
  'finance',
  'payments',
  'staff',
  'reports',
  'whatsapp',
  'settings',
];
const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'manage'];

function formatRoleLabel(name) {
  if (!name) return '';
  return name
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const ROLE_THEMES = {
  OWNER: {
    card: 'border-amber-200 bg-gradient-to-br from-amber-50/75 via-white to-orange-50/40',
    accent: 'bg-gradient-to-r from-amber-500 to-orange-500',
    iconBox: 'bg-amber-100 text-amber-700 border-amber-200',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    countPill: 'bg-amber-50 text-amber-800 border-amber-200',
    btn: 'border-amber-200 text-amber-800 bg-amber-50/60',
  },
  STAFF: {
    card: 'border-sky-200 bg-gradient-to-br from-sky-50/70 via-white to-blue-50/35',
    accent: 'bg-gradient-to-r from-sky-500 to-blue-500',
    iconBox: 'bg-sky-100 text-sky-700 border-sky-200',
    badge: 'bg-sky-100 text-sky-800 border-sky-200',
    countPill: 'bg-sky-50 text-sky-800 border-sky-200',
    btn: 'border-sky-200 text-sky-700 hover:bg-sky-600 hover:text-white hover:border-sky-600',
  },
  ORDER_MANAGER: {
    card: 'border-orange-200 bg-gradient-to-br from-orange-50/75 via-white to-red-50/35',
    accent: 'bg-gradient-to-r from-[#EA580C] to-red-500',
    iconBox: 'bg-orange-100 text-[#EA580C] border-orange-200',
    badge: 'bg-orange-100 text-orange-800 border-orange-200',
    countPill: 'bg-orange-50 text-[#EA580C] border-orange-200',
    btn: 'border-orange-200 text-[#EA580C] hover:bg-[#EA580C] hover:text-white hover:border-[#EA580C]',
  },
  KITCHEN_STAFF: {
    card: 'border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/35',
    accent: 'bg-gradient-to-r from-emerald-500 to-teal-500',
    iconBox: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    countPill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    btn: 'border-emerald-200 text-emerald-700 hover:bg-emerald-600 hover:text-white hover:border-emerald-600',
  },
  DELIVERY_BOY: {
    card: 'border-violet-200 bg-gradient-to-br from-violet-50/70 via-white to-purple-50/35',
    accent: 'bg-gradient-to-r from-violet-500 to-purple-500',
    iconBox: 'bg-violet-100 text-violet-700 border-violet-200',
    badge: 'bg-violet-100 text-violet-800 border-violet-200',
    countPill: 'bg-violet-50 text-violet-800 border-violet-200',
    btn: 'border-violet-200 text-violet-700 hover:bg-violet-600 hover:text-white hover:border-violet-600',
  },
};

const DEFAULT_ROLE_THEME = {
  card: 'border-rose-200 bg-gradient-to-br from-rose-50/70 via-white to-pink-50/35',
  accent: 'bg-gradient-to-r from-rose-500 to-pink-500',
  iconBox: 'bg-rose-100 text-rose-700 border-rose-200',
  badge: 'bg-rose-100 text-rose-800 border-rose-200',
  countPill: 'bg-rose-50 text-rose-800 border-rose-200',
  btn: 'border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600',
};

function getRoleTheme(name) {
  return ROLE_THEMES[name] || DEFAULT_ROLE_THEME;
}

function countEnabledModules(permissions) {
  if (!permissions || typeof permissions !== 'object') return 0;
  return MODULES.filter((m) => permissions[m] && Object.values(permissions[m]).some(Boolean)).length;
}

function emptyPermissions() {
  const perms = {};
  for (const m of MODULES) {
    perms[m] = {};
    for (const a of ACTIONS) perms[m][a] = false;
  }
  return perms;
}

export default function StaffPage() {
  const { token, user: currentUser, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('directory');
  const [stats, setStats] = useState({ total_staff: 0, active_staff: 0, inactive_staff: 0, total_roles: 0 });
  const [staff, setStaff] = useState([]);
  const [roles, setRoles] = useState([]);
  const [logs, setLogs] = useState([]);
  const [msg, setMsg] = useState(null);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState('desc');

  // Modals
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({
    full_name: '',
    employee_code: '',
    phone: '',
    username: '',
    password: '',
    department: 'Operations',
    role_name: 'ORDER_MANAGER',
    joining_date: new Date().toISOString().slice(0, 10),
    address: '',
    is_active: true,
  });
  const [addPhoto, setAddPhoto] = useState(null);

  const [editUser, setEditUser] = useState(null);
  const [editError, setEditError] = useState('');
  const [viewUser, setViewUser] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetting, setResetting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);

  // Role modal
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleForm, setRoleForm] = useState({ name: '', description: '', permissions: emptyPermissions() });
  const [deleteRoleTarget, setDeleteRoleTarget] = useState(null);

  async function handleDeleteRole(role) {
    try {
      const res = await fetch(`/api/staff/roles/${role.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setMsg({ type: 'error', text: d.detail || 'Could not delete role' });
      } else {
        setMsg({ type: 'ok', text: `Role "${role.name}" deleted` });
        await loadAll();
      }
    } catch {
      setMsg({ type: 'error', text: 'Failed to delete role' });
    } finally {
      setDeleteRoleTarget(null);
    }
  }

  // Audit filter
  const [auditUserId, setAuditUserId] = useState('');

  async function loadAll() {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (roleFilter) params.set('role', roleFilter);
    if (deptFilter) params.set('department', deptFilter);
    if (statusFilter) params.set('status', statusFilter);
    params.set('sort_by', sortBy);
    params.set('sort_dir', sortDir);

    const [stRes, sRes, rRes, lRes] = await Promise.all([
      fetch('/api/staff/stats', { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`/api/staff?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } }),
      fetch('/api/staff/roles', { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`/api/staff/audit-logs${auditUserId ? `?user_id=${auditUserId}` : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);

    if (stRes.ok) setStats(await stRes.json());
    if (sRes.ok) setStaff(await sRes.json());
    if (rRes.ok) setRoles(await rRes.json());
    if (lRes.ok) setLogs(await lRes.json());
  }

  useEffect(() => {
    loadAll();
  }, [search, roleFilter, deptFilter, statusFilter, sortBy, sortDir, auditUserId]);

  function notify(type, text) {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  }

  async function handleCreateStaff(e) {
    e.preventDefault();
    const res = await fetch('/api/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        ...addForm,
        employee_code: addForm.employee_code.trim() || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify('error', data.detail || 'Failed to create staff');
      return;
    }

    if (addPhoto && data.id) {
      const fd = new FormData();
      fd.append('file', addPhoto);
      await fetch(`/api/staff/${data.id}/photo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
    }

    setShowAdd(false);
    setAddPhoto(null);
    setAddForm({
      full_name: '',
      employee_code: '',
      phone: '',
      username: '',
      password: '',
      department: 'Operations',
      role_name: 'ORDER_MANAGER',
      joining_date: new Date().toISOString().slice(0, 10),
      address: '',
      is_active: true,
    });
    notify('success', `Staff ${data.full_name} (${data.employee_code}) created!`);
    loadAll();
  }

  async function handleUpdateStaff(e) {
    e.preventDefault();
    setEditError('');
    const res = await fetch(`/api/staff/${editUser.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        username: editUser.username?.trim(),
        full_name: editUser.full_name,
        phone: editUser.phone,
        department: editUser.department,
        role_name: editUser.role_name,
        joining_date: editUser.joining_date,
        address: editUser.address,
        is_active: editUser.is_active,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const errText = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail;
      setEditError(errText || 'Update failed');
      return;
    }
    setEditUser(null);
    if (currentUser && editUser.id === currentUser.id && data.username !== currentUser.username) {
      logout();
      return;
    }
    notify('success', 'Staff profile updated');
    loadAll();
  }

  async function toggleActive(u) {
    const res = await fetch(`/api/staff/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ is_active: !u.is_active }),
    });
    if (res.ok) {
      setToggleTarget(null);
      notify('success', `${u.full_name} ${!u.is_active ? 'activated' : 'deactivated'}`);
      loadAll();
    } else {
      const data = await res.json();
      setToggleTarget(null);
      notify('error', data.detail || 'Action failed');
    }
  }

  async function handleDeleteStaff(u) {
    const res = await fetch(`/api/staff/${u.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setDeleteTarget(null);
      notify('success', `Staff ${u.full_name} deleted`);
      loadAll();
    } else {
      const data = await res.json();
      notify('error', data.detail || 'Delete failed');
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (!resetConfirmed || resetting) return;
    setResetting(true);
    setResetError('');
    try {
      const res = await fetch(`/api/staff/${resetTarget.id}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ new_password: newPassword }),
      });
      if (res.ok) {
        const uname = resetTarget.username;
        setResetTarget(null);
        setNewPassword('');
        setResetConfirmed(false);
        notify('success', `Password reset for ${uname}`);
        loadAll();
      } else {
        const data = await res.json().catch(() => ({}));
        setResetError(data.detail || 'Reset failed');
      }
    } catch {
      setResetError('Network error while resetting password');
    } finally {
      setResetting(false);
    }
  }

  function openNewRoleModal() {
    setEditingRole(null);
    setRoleForm({ name: '', description: '', permissions: emptyPermissions() });
    setShowRoleModal(true);
  }

  function openEditRoleModal(role) {
    setEditingRole(role);
    setRoleForm({
      name: role.name,
      description: role.description || '',
      permissions: role.permissions || emptyPermissions(),
    });
    setShowRoleModal(true);
  }

  function togglePerm(mod, act) {
    setRoleForm((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [mod]: {
          ...(prev.permissions[mod] || {}),
          [act]: !prev.permissions[mod]?.[act],
        },
      },
    }));
  }

  async function handleSaveRole(e) {
    e.preventDefault();
    const url = editingRole ? `/api/staff/roles/${editingRole.id}` : '/api/staff/roles';
    const method = editingRole ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(roleForm),
    });
    const data = await res.json();
    if (!res.ok) {
      notify('error', data.detail || 'Failed to save role');
      return;
    }
    setShowRoleModal(false);
    notify('success', `Role ${data.name} saved`);
    loadAll();
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <UserCog className="w-6 h-6 text-[#EA580C]" />
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Staff &amp; Role Management</h1>
            <p className="text-xs text-stone-500">Employee Directory, RBAC Permissions &amp; Audit Trail</p>
          </div>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-sm font-semibold cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Add Staff
        </button>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-lg text-sm font-medium ${
            msg.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-orange-50/80 to-white rounded-2xl border border-orange-200/80 p-4 flex items-center gap-3.5 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-orange-100 text-[#EA580C] border border-orange-200 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Total Staff</p>
            <p className="text-2xl font-extrabold text-[#1E1410]">{String(stats.total_staff).padStart(2, '0')}</p>
          </div>
        </div>
        <div className="bg-gradient-to-br from-emerald-50/80 to-white rounded-2xl border border-emerald-200/80 p-4 flex items-center gap-3.5 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-emerald-700">Active Staff</p>
            <p className="text-2xl font-extrabold text-emerald-700">{String(stats.active_staff).padStart(2, '0')}</p>
          </div>
        </div>
        <div className="bg-gradient-to-br from-rose-50/80 to-white rounded-2xl border border-rose-200/80 p-4 flex items-center gap-3.5 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center shrink-0">
            <UserX className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-rose-700">Inactive Staff</p>
            <p className="text-2xl font-extrabold text-rose-700">{String(stats.inactive_staff).padStart(2, '0')}</p>
          </div>
        </div>
        <div className="bg-gradient-to-br from-purple-50/80 to-white rounded-2xl border border-purple-200/80 p-4 flex items-center gap-3.5 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-purple-100 text-purple-700 border border-purple-200 flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-purple-700">Total Roles</p>
            <p className="text-2xl font-extrabold text-purple-700">{String(stats.total_roles).padStart(2, '0')}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-2">
        {[
          { id: 'directory', label: 'Staff Directory', icon: Users },
          { id: 'roles', label: 'Roles & Permissions', icon: Shield },
          { id: 'audit', label: 'Activity Audit Log', icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer ${
                activeTab === t.id ? 'bg-[#1E1410] text-white' : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: STAFF DIRECTORY */}
      {activeTab === 'directory' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-stone-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search name, username, mobile, ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-stone-300 text-sm"
              />
            </div>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-stone-300 text-sm">
              <option value="">All Roles</option>
              {roles.map((r) => (
                <option key={r.id} value={r.name}>{formatRoleLabel(r.name)}</option>
              ))}
            </select>
            <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-stone-300 text-sm">
              <option value="">All Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-stone-300 text-sm">
              <option value="">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [sb, sd] = e.target.value.split(':');
                setSortBy(sb);
                setSortDir(sd);
              }}
              className="px-3 py-2 rounded-lg border border-stone-300 text-sm"
            >
              <option value="created_at:desc">Newest First</option>
              <option value="name:asc">Name (A-Z)</option>
              <option value="name:desc">Name (Z-A)</option>
              <option value="joining_date:desc">Joining Date (Newest)</option>
              <option value="joining_date:asc">Joining Date (Oldest)</option>
            </select>
          </div>

          <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-stone-50 text-stone-600 text-[11px] uppercase border-b border-stone-200">
                <tr>
                  <th className="text-left px-2.5 py-2">#</th>
                  <th className="text-left px-2.5 py-2">Emp ID</th>
                  <th className="text-left px-2.5 py-2">Name</th>
                  <th className="text-left px-2.5 py-2">Mobile</th>
                  <th className="text-left px-2.5 py-2">Username</th>
                  <th className="text-left px-2.5 py-2">Dept</th>
                  <th className="text-left px-2.5 py-2">Role</th>
                  <th className="text-left px-2.5 py-2">Joined</th>
                  <th className="text-left px-2.5 py-2">Status</th>
                  <th className="text-right px-2.5 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {staff.map((u, idx) => (
                  <tr key={u.id} className="hover:bg-stone-50">
                    <td className="px-2.5 py-2 text-stone-500 font-medium">{idx + 1}</td>
                    <td className="px-2.5 py-2 font-mono text-[11px] text-stone-600 whitespace-nowrap">{u.employee_code || '-'}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {u.photo_url ? (
                          <img src={u.photo_url} alt={u.full_name} className="w-6 h-6 rounded-full object-cover border" />
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-orange-100 text-[#EA580C] flex items-center justify-center font-bold text-[10px]">
                            {u.full_name?.charAt(0)?.toUpperCase()}
                          </div>
                        )}
                        <span className="font-semibold text-[#1E1410]">{u.full_name}</span>
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-stone-600 whitespace-nowrap">{u.phone || '-'}</td>
                    <td className="px-2.5 py-2 font-mono text-[11px] whitespace-nowrap">{u.username}</td>
                    <td className="px-2.5 py-2 text-stone-600 whitespace-nowrap">{u.department || 'Operations'}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${getRoleTheme(u.role_name).badge}`}>
                        {formatRoleLabel(u.role_name)}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-[11px] text-stone-500 whitespace-nowrap">{u.joining_date || '-'}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${u.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => setViewUser(u)} title="View Profile" className="p-1.5 rounded border border-stone-200 hover:bg-stone-100 cursor-pointer">
                          <Eye className="w-3.5 h-3.5 text-stone-600" />
                        </button>
                        <button onClick={() => setEditUser({ ...u })} title="Edit Staff" className="p-1.5 rounded border border-stone-200 hover:bg-stone-100 cursor-pointer">
                          <Edit3 className="w-3.5 h-3.5 text-blue-600" />
                        </button>
                        <button
                          onClick={() => {
                            setResetTarget(u);
                            setNewPassword('');
                            setResetConfirmed(false);
                          }}
                          title="Reset Password"
                          className="p-1.5 rounded border border-stone-200 hover:bg-stone-100 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                        </button>
                        <button
                          onClick={() => setToggleTarget(u)}
                          disabled={u.role_name === 'OWNER'}
                          className={`w-20 text-center px-2 py-1 rounded text-xs font-semibold border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            u.is_active ? 'border-red-200 text-red-700 hover:bg-red-50' : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          onClick={() => {
                            setAuditUserId(String(u.id));
                            setActiveTab('audit');
                          }}
                          title="View Activity History"
                          className="p-1.5 rounded border border-stone-200 hover:bg-stone-100 cursor-pointer"
                        >
                          <Activity className="w-3.5 h-3.5 text-purple-600" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(u)}
                          disabled={u.role_name === 'OWNER'}
                          title={u.role_name === 'OWNER' ? 'Owner cannot be deleted' : 'Delete Staff'}
                          className="p-1.5 rounded border border-red-200 hover:bg-red-50 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ROLES & PERMISSIONS */}
      {activeTab === 'roles' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#1E1410]">Role Access Matrix</h2>
              <p className="text-xs text-stone-500">Color-coded roles with module-level access control</p>
            </div>
            <button
              onClick={openNewRoleModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#DC2626] hover:opacity-95 text-white text-sm font-semibold shadow-sm cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              Create Custom Role
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {roles.map((r) => {
              const theme = getRoleTheme(r.name);
              const enabledModules = r.name === 'OWNER' ? MODULES.length : countEnabledModules(r.permissions);
              return (
                <div
                  key={r.id}
                  className={`rounded-2xl border ${theme.card} shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col justify-between`}
                >
                  <div className={`h-1.5 w-full ${theme.accent}`} />
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl border ${theme.iconBox} flex items-center justify-center shrink-0`}>
                            <Shield className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-bold text-[#1E1410] text-sm">{formatRoleLabel(r.name)}</h3>
                              {r.is_system ? (
                                <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border ${theme.badge}`}>
                                  SYSTEM
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full border bg-rose-50 text-rose-700 border-rose-200">
                                  CUSTOM
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono text-stone-400 mt-0.5">{r.name}</p>
                          </div>
                        </div>
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${theme.countPill}`}>
                          <Users className="w-3 h-3" />
                          {r.user_count} {r.user_count === 1 ? 'user' : 'users'}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 mt-3 leading-relaxed">
                        {r.description || 'Custom role with tailored module permissions'}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-stone-200/70 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-stone-500">
                        {enabledModules}/{MODULES.length} modules enabled
                      </span>
                      <div className="flex items-center gap-1.5">
                        {!r.is_system && (
                          <button
                            onClick={() => setDeleteRoleTarget(r)}
                            disabled={r.user_count > 0}
                            title={r.user_count > 0 ? 'Reassign users before deleting role' : 'Delete Custom Role'}
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => openEditRoleModal(r)}
                          disabled={r.name === 'OWNER'}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${theme.btn}`}
                        >
                          {r.name === 'OWNER' ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              Full Access (Locked)
                            </>
                          ) : (
                            <>
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              Edit Permissions
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: ACTIVITY AUDIT LOG */}
      {activeTab === 'audit' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-stone-500">Showing latest {logs.length} audit events</p>
            {auditUserId && (
              <button onClick={() => setAuditUserId('')} className="text-xs text-[#EA580C] font-semibold cursor-pointer">
                Clear Staff Filter
              </button>
            )}
          </div>
          <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-stone-600 text-xs uppercase border-b border-stone-200">
                <tr>
                  <th className="text-left px-4 py-3">Date &amp; Time</th>
                  <th className="text-left px-4 py-3">Staff</th>
                  <th className="text-left px-4 py-3">Action</th>
                  <th className="text-left px-4 py-3">Module</th>
                  <th className="text-left px-4 py-3">Record ID</th>
                  <th className="text-left px-4 py-3">Previous -&gt; New</th>
                  <th className="text-left px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-xs text-stone-500 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-xs font-semibold">{l.staff_name || l.username || 'System'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[#EA580C]">{l.action}</td>
                    <td className="px-4 py-2.5 text-xs uppercase text-stone-500">{l.module || '-'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{l.entity_id || '-'}</td>
                    <td className="px-4 py-2.5 text-xs text-stone-600">
                      {l.previous_value || l.new_value ? `${l.previous_value || '—'} → ${l.new_value || '—'}` : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-stone-600">{l.details || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADD STAFF MODAL */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateStaff} className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Add New Staff Member</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-stone-400 hover:text-stone-700"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Employee Name *</label>
                <input required value={addForm.full_name} onChange={(e) => setAddForm({ ...addForm, full_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Employee ID (Auto if blank)</label>
                <input placeholder="e.g. EMP-005" value={addForm.employee_code} onChange={(e) => setAddForm({ ...addForm, employee_code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mobile Number *</label>
                <input required value={addForm.phone} onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Username *</label>
                <input required value={addForm.username} onChange={(e) => setAddForm({ ...addForm, username: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Initial Password *</label>
                <input required type="password" minLength={6} value={addForm.password} onChange={(e) => setAddForm({ ...addForm, password: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Department</label>
                <select value={addForm.department} onChange={(e) => setAddForm({ ...addForm, department: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm">
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role *</label>
                <select value={addForm.role_name} onChange={(e) => setAddForm({ ...addForm, role_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm">
                  {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Joining Date</label>
                <input type="date" value={addForm.joining_date} onChange={(e) => setAddForm({ ...addForm, joining_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Address</label>
                <input value={addForm.address} onChange={(e) => setAddForm({ ...addForm, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Profile Photo</label>
                <input type="file" accept="image/*" onChange={(e) => setAddPhoto(e.target.files?.[0] || null)} className="text-xs" />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input type="checkbox" checked={addForm.is_active} onChange={(e) => setAddForm({ ...addForm, is_active: e.target.checked })} id="add-active" />
                <label htmlFor="add-active" className="text-sm font-medium">Account Active</label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Create Staff</button>
            </div>
          </form>
        </div>
      )}

      {/* VIEW PROFILE MODAL */}
      {viewUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Staff Profile</h2>
              <button onClick={() => setViewUser(null)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <div className="text-sm space-y-1.5">
              <p><span className="font-semibold">Name:</span> {viewUser.full_name}</p>
              <p><span className="font-semibold">Employee ID:</span> {viewUser.employee_code}</p>
              <p><span className="font-semibold">Username:</span> {viewUser.username}</p>
              <p><span className="font-semibold">Mobile:</span> {viewUser.phone || '-'}</p>
              <p><span className="font-semibold">Department:</span> {viewUser.department}</p>
              <p><span className="font-semibold">Role:</span> {viewUser.role_name}</p>
              <p><span className="font-semibold">Joining Date:</span> {viewUser.joining_date || '-'}</p>
              <p><span className="font-semibold">Address:</span> {viewUser.address || '-'}</p>
              <p><span className="font-semibold">Status:</span> {viewUser.is_active ? 'Active' : 'Inactive'}</p>
            </div>
          </div>
        </div>
      )}

      {/* EDIT STAFF MODAL */}
      {editUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleUpdateStaff} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Edit Staff: {editUser.username}</h2>
              <button type="button" onClick={() => { setEditUser(null); setEditError(''); }}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            {editError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">{editError}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Full Name</label>
                <input required value={editUser.full_name} onChange={(e) => setEditUser({ ...editUser, full_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Username</label>
                <input required value={editUser.username} onChange={(e) => setEditUser({ ...editUser, username: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mobile</label>
                <input value={editUser.phone || ''} onChange={(e) => setEditUser({ ...editUser, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Department</label>
                <select value={editUser.department || 'Operations'} onChange={(e) => setEditUser({ ...editUser, department: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm">
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role</label>
                <select value={editUser.role_name} onChange={(e) => setEditUser({ ...editUser, role_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm">
                  {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Joining Date</label>
                <input type="date" value={editUser.joining_date || ''} onChange={(e) => setEditUser({ ...editUser, joining_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Address</label>
                <input value={editUser.address || ''} onChange={(e) => setEditUser({ ...editUser, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditUser(null)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* RESET PASSWORD MODAL WITH CONFIRMATION */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleResetPassword} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Reset Password</h2>
              <button type="button" onClick={() => { setResetError(''); setResetTarget(null); }} className="cursor-pointer"><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <p className="text-sm text-stone-600">Resetting password for <strong>{resetTarget.full_name}</strong> ({resetTarget.username}).</p>
            {resetError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {resetError}
              </div>
            )}
            <input
              type="password"
              required
              minLength={6}
              placeholder="New password (min 6 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
            />
            <label className="flex items-center gap-2 text-xs text-stone-700">
              <input type="checkbox" checked={resetConfirmed} onChange={(e) => setResetConfirmed(e.target.checked)} />
              I confirm I want to reset this staff member&apos;s password.
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setResetError(''); setResetTarget(null); }} className="px-4 py-2 rounded-lg border border-stone-300 text-sm cursor-pointer">Cancel</button>
              <button type="submit" disabled={!resetConfirmed || resetting} className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold disabled:opacity-40 cursor-pointer">
                {resetting ? 'Resetting...' : 'Confirm Reset'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ROLE & PERMISSIONS MODAL */}
      {showRoleModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveRole} className="bg-white rounded-2xl max-w-4xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{editingRole ? `Edit Role: ${editingRole.name}` : 'Create Custom Role'}</h2>
              <button type="button" onClick={() => setShowRoleModal(false)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!editingRole && (
                <div>
                  <label className="block text-xs font-semibold mb-1">Role Name *</label>
                  <input required placeholder="e.g. CASHIER" value={roleForm.name} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
                </div>
              )}
              <div className={editingRole ? 'sm:col-span-2' : ''}>
                <label className="block text-xs font-semibold mb-1">Description</label>
                <input value={roleForm.description} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
            </div>
            <div className="overflow-x-auto border border-stone-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-stone-50 uppercase text-stone-600">
                  <tr>
                    <th className="text-left px-3 py-2">Module</th>
                    {ACTIONS.map((a) => <th key={a} className="px-2 py-2 text-center">{a}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {MODULES.map((m) => (
                    <tr key={m}>
                      <td className="px-3 py-2 font-semibold capitalize">{m}</td>
                      {ACTIONS.map((a) => (
                        <td key={a} className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(roleForm.permissions?.[m]?.[a])}
                            onChange={() => togglePerm(m, a)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowRoleModal(false)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Save Role</button>
            </div>
          </form>
        </div>
      )}

      {/* CUSTOM DELETE STAFF MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1E1410]">Delete Staff?</h3>
                <p className="text-xs text-stone-500">
                  Are you sure you want to delete <strong>{deleteTarget.full_name}</strong> ({deleteTarget.username})?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteStaff(deleteTarget)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM ACTIVATE / DEACTIVATE MODAL */}
      {toggleTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${toggleTarget.is_active ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-600'}`}>
                {toggleTarget.is_active ? <UserX className="w-5 h-5" /> : <UserCheck className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1E1410]">
                  {toggleTarget.is_active ? 'Deactivate Account?' : 'Activate Account?'}
                </h3>
                <p className="text-xs text-stone-500">
                  Are you sure you want to {toggleTarget.is_active ? 'deactivate' : 'activate'} <strong>{toggleTarget.full_name}</strong> ({toggleTarget.username})?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setToggleTarget(null)}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => toggleActive(toggleTarget)}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer ${
                  toggleTarget.is_active ? 'bg-red-600 hover:bg-red-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {toggleTarget.is_active ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteRoleTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1E1410]">Delete Custom Role?</h3>
                <p className="text-xs text-stone-500">
                  Are you sure you want to delete <strong>{deleteRoleTarget.name}</strong>? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteRoleTarget(null)}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteRole(deleteRoleTarget)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Delete Role
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
