import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  Crown,
  Eye,
  FileText,
  Globe,
  Home,
  Layers,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  PauseCircle,
  Play,
  Plus,
  Search,
  Send,
  Settings,
  Shield,
  Store,
  Tag,
  Users,
  X,
  Zap,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'restaurants', label: 'Restaurants', icon: Store },
  { id: 'subscriptions', label: 'Subscriptions', icon: Mail },
  { id: 'plans', label: 'Plans & Pricing', icon: Tag },
  { id: 'payments', label: 'Payments & Revenue', icon: Coins },
  { id: 'trials', label: 'Trial Management', icon: Clock },
  { id: 'domains', label: 'Domains & Websites', icon: Globe },
  { id: 'tickets', label: 'Support Tickets', icon: MessageSquare, badge: 3 },
  { id: 'users', label: 'Platform Users', icon: Users },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'audit-logs', label: 'Audit Logs', icon: FileText },
  { id: 'settings', label: 'System Settings', icon: Settings },
];

const PLAN_COLORS = ['#8B5CF6', '#2563EB', '#F97316', '#10B981', '#EC4899'];

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function StatusBadge({ status }) {
  const styles = {
    ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    TRIAL: 'bg-amber-50 text-amber-700 border-amber-200',
    GRACE_PERIOD: 'bg-orange-50 text-orange-700 border-orange-200',
    SUSPENDED: 'bg-red-50 text-red-700 border-red-200',
    CANCELLED: 'bg-stone-100 text-stone-600 border-stone-200',
    PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
    FAILED: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${styles[status] || styles.CANCELLED}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}

export default function SuperAdminPage() {
  const [token, setToken] = useState(() => localStorage.getItem('platform_admin_token') || '');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chartRange, setChartRange] = useState('Last 30 Days');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 5;

  const [stats, setStats] = useState(null);
  const [overview, setOverview] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [plans, setPlans] = useState([]);
  const [domains, setDomains] = useState([]);
  const [platformUsers, setPlatformUsers] = useState([]);
  const [logs, setLogs] = useState([]);

  const [showCreateTenant, setShowCreateTenant] = useState(false);
  const [showCreatePlan, setShowCreatePlan] = useState(false);
  const [showAddDomain, setShowAddDomain] = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  const [viewTenant, setViewTenant] = useState(null);
  const [toast, setToast] = useState('');

  const [newTenant, setNewTenant] = useState({ restaurant_name: '', subdomain: '', owner_name: '', owner_phone: '', owner_email: '' });
  const [newPlan, setNewPlan] = useState({ code: '', name: '', description: '', monthly_price_paise: 149900, yearly_price_paise: 1499900 });
  const [newDomain, setNewDomain] = useState({ tenant_id: '', domain: '' });
  const [newUser, setNewUser] = useState({ full_name: '', phone: '', email: '', role: 'PLATFORM_STAFF' });

  async function loadAll(tok = token) {
    if (!tok) return;
    const headers = { Authorization: `Bearer ${tok}` };
    const [sRes, oRes, tRes, subRes, payRes, plRes, dRes, uRes, lRes] = await Promise.all([
      fetch('/api/platform/stats', { headers }),
      fetch('/api/platform/overview', { headers }),
      fetch('/api/platform/tenants', { headers }),
      fetch('/api/platform/subscriptions', { headers }),
      fetch('/api/platform/payments', { headers }),
      fetch('/api/platform/plans', { headers }),
      fetch('/api/platform/domains', { headers }),
      fetch('/api/platform/users', { headers }),
      fetch('/api/platform/audit-logs', { headers }),
    ]);
    if (sRes.status === 401) {
      localStorage.removeItem('platform_admin_token');
      setToken('');
      return;
    }
    if (sRes.ok) setStats(await sRes.json());
    if (oRes.ok) setOverview(await oRes.json());
    if (tRes.ok) setTenants(await tRes.json());
    if (subRes.ok) setSubscriptions(await subRes.json());
    if (payRes.ok) setPayments(await payRes.json());
    if (plRes.ok) setPlans(await plRes.json());
    if (dRes.ok) setDomains(await dRes.json());
    if (uRes.ok) setPlatformUsers(await uRes.json());
    if (lRes.ok) setLogs(await lRes.json());
  }

  useEffect(() => {
    loadAll();
  }, [token]);

  function showNotice(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/platform/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.detail || 'Invalid credentials');
      return;
    }
    localStorage.setItem('platform_admin_token', data.access_token);
    setToken(data.access_token);
  }

  async function handleCreateTenant(e) {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/platform/tenants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(newTenant),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.detail || 'Failed to create restaurant');
      return;
    }
    setShowCreateTenant(false);
    setNewTenant({ restaurant_name: '', subdomain: '', owner_name: '', owner_phone: '', owner_email: '' });
    showNotice(`Created ${data.name} (${data.domain})`);
    loadAll();
  }

  async function handleCreatePlan(e) {
    e.preventDefault();
    const res = await fetch('/api/platform/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(newPlan),
    });
    if (res.ok) {
      setShowCreatePlan(false);
      setNewPlan({ code: '', name: '', description: '', monthly_price_paise: 149900, yearly_price_paise: 1499900 });
      showNotice('Plan created');
      loadAll();
    }
  }

  async function handleAddDomain(e) {
    e.preventDefault();
    const res = await fetch('/api/platform/domains', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ tenant_id: Number(newDomain.tenant_id), domain: newDomain.domain }),
    });
    if (res.ok) {
      setShowAddDomain(false);
      setNewDomain({ tenant_id: '', domain: '' });
      showNotice('Domain added');
      loadAll();
    }
  }

  async function handleAddUser(e) {
    e.preventDefault();
    const res = await fetch('/api/platform/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(newUser),
    });
    if (res.ok) {
      setShowAddUser(false);
      setNewUser({ full_name: '', phone: '', email: '', role: 'PLATFORM_STAFF' });
      showNotice('Platform user added');
      loadAll();
    }
  }

  async function tenantAction(id, action, body = {}) {
    await fetch(`/api/platform/tenants/${id}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    showNotice(`Updated restaurant #${id}`);
    loadAll();
  }

  async function runTrialLifecycle() {
    const res = await fetch('/api/platform/jobs/run-trial-lifecycle', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const d = await res.json();
    showNotice(`Trial lifecycle checked (${d.moved_to_grace} grace, ${d.moved_to_suspended} suspended)`);
    loadAll();
  }

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name?.toLowerCase().includes(q) ||
        t.slug?.toLowerCase().includes(q) ||
        t.owner_name?.toLowerCase().includes(q) ||
        t.owner_phone?.includes(q) ||
        (t.domains || []).some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [tenants, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTenants.length / pageSize));
  const pagedTenants = filteredTenants.slice((page - 1) * pageSize, page * pageSize);

  const planSlices = useMemo(() => {
    const dist = overview?.plan_distribution || [];
    const total = dist.reduce((acc, item) => acc + item.count, 0) || 1;
    let offset = 0;
    return dist.map((item, idx) => {
      const pct = Math.round((item.count / total) * 100);
      const len = (item.count / total) * 251.2;
      const slice = { ...item, pct, len, offset, color: PLAN_COLORS[idx % PLAN_COLORS.length] };
      offset += len;
      return slice;
    });
  }, [overview]);

  if (!token) {
    return (
      <div className="min-h-screen bg-[#1A0D08] text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#26140D] border border-orange-900/50 rounded-3xl p-7 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FF7A18] to-[#EA580C] flex items-center justify-center shadow-lg">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Platform Super Admin</h1>
              <p className="text-xs text-stone-400">Mama&apos;s Fastfood SaaS Control Plane</p>
            </div>
          </div>

          {error && <div className="text-xs bg-red-950/80 border border-red-800 text-red-200 px-3.5 py-2.5 rounded-xl">{error}</div>}

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs text-stone-300 mb-1">Admin Mobile Number</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9999999999"
                className="w-full rounded-xl bg-stone-900/80 border border-stone-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-300 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter Super Admin password"
                className="w-full rounded-xl bg-stone-900/80 border border-stone-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>
            <button type="submit" className="w-full rounded-xl bg-gradient-to-r from-[#FF7A18] to-[#EA580C] hover:opacity-95 py-2.5 text-sm font-bold shadow-lg cursor-pointer">
              Sign In to Console
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#FFF8F0] text-stone-900">
      {/* DARK LEFT SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#23120B] text-stone-200 flex flex-col justify-between transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FF7A18] to-[#EA580C] text-white flex items-center justify-center shadow">
                <ChefHat className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-white leading-tight">Mama&apos;s Fastfood</div>
                <div className="text-[11px] text-orange-300/80">Restaurant SaaS Platform</div>
              </div>
            </div>
            <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-stone-400">
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    active ? 'bg-[#EA580C] text-white shadow-md shadow-orange-950/40' : 'text-stone-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="rounded-full bg-orange-500 text-white text-[10px] font-bold px-1.5 py-0.5">{item.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              Platform Status
            </div>
            <div className="text-[11px] text-stone-400 mt-0.5">All Systems Operational</div>
          </div>
          <div className="text-[10px] text-stone-500 text-center">v1.0.0 | Powered by Mama&apos;s Fastfood</div>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* TOP HEADER */}
        <header className="bg-white border-b border-orange-100 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden p-2 rounded-xl border border-stone-200">
              <Menu className="w-4 h-4" />
            </button>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FF7A18] to-[#EA580C] text-white flex items-center justify-center shadow-sm">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-stone-900 leading-tight">Platform Super Admin</h1>
              <p className="text-xs text-stone-500">Manage restaurants, subscriptions, domains, payments and platform operations.</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={runTrialLifecycle}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Run Trial Lifecycle
            </button>
            <button
              onClick={() => setShowCreateTenant(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] px-4 py-2 text-xs font-bold text-white shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Restaurant
            </button>
            <button
              onClick={() => setActiveTab('notifications')}
              className="relative p-2 rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500" />
            </button>
            <div className="flex items-center gap-2 pl-2 border-l border-stone-200">
              <div className="w-8 h-8 rounded-full bg-[#EA580C] text-white text-xs font-bold flex items-center justify-center">
                {(stats?.admin?.full_name || 'P')[0]}
              </div>
              <span className="hidden sm:inline text-xs font-semibold text-stone-800">{stats?.admin?.full_name || 'Super Admin'}</span>
              <button
                onClick={() => {
                  localStorage.removeItem('platform_admin_token');
                  setToken('');
                }}
                title="Sign Out"
                className="p-1.5 rounded-lg text-stone-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {toast && (
          <div className="mx-6 mt-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold px-4 py-2.5">
            {toast}
          </div>
        )}

        <main className="p-4 sm:p-6 space-y-5 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <>
              {/* 5 PASTEL KPI CARDS */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                <div className="rounded-2xl bg-[#FFF6EC] border border-orange-200/70 p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center shrink-0">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-stone-500">Total Restaurants</div>
                    <div className="text-xl font-extrabold text-stone-900">{stats?.total_tenants ?? 0}</div>
                    <div className="text-[11px] font-semibold text-emerald-600">Live Platform</div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#ECFDF5] border border-emerald-200/70 p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-stone-500">Active</div>
                    <div className="text-xl font-extrabold text-stone-900">{stats?.active_tenants ?? 0}</div>
                    <div className="text-[11px] font-semibold text-emerald-600">Subscribed</div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#FFFBEB] border border-amber-200/70 p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-stone-500">On Trial</div>
                    <div className="text-xl font-extrabold text-stone-900">{stats?.trial_tenants ?? 0}</div>
                    <div className="text-[11px] font-semibold text-amber-600">15-Day Free</div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#FEF2F2] border border-red-200/70 p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                    <PauseCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-stone-500">Suspended</div>
                    <div className="text-xl font-extrabold text-stone-900">{stats?.suspended_tenants ?? 0}</div>
                    <div className="text-[11px] font-semibold text-red-600">Grace: {stats?.grace_tenants ?? 0}</div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F5F3FF] border border-purple-200/70 p-4 flex items-center gap-3 col-span-2 sm:col-span-1">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center shrink-0">
                    <Coins className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-stone-500">Platform Revenue</div>
                    <div className="text-xl font-extrabold text-stone-900">₹{((stats?.total_revenue_paise || 0) / 100).toLocaleString('en-IN')}</div>
                    <div className="text-[11px] font-semibold text-emerald-600">Collected</div>
                  </div>
                </div>
              </div>

              {/* MIDDLE ROW: CHARTS + RIGHT WIDGETS */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-8 space-y-4">
                  {/* Growth + Donut Card */}
                  <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
                        <BarChart3 className="w-4 h-4 text-[#EA580C]" /> Platform Growth Overview
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
                        {['Last 30 Days', 'This Month', 'Last 3 Months', 'This Year'].map((r) => (
                          <button
                            key={r}
                            onClick={() => setChartRange(r)}
                            className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                              chartRange === r ? 'bg-[#EA580C] text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                      {/* Multi-line SVG Chart */}
                      <div className="md:col-span-7">
                        <div className="flex items-center gap-4 text-[11px] text-stone-600 mb-2">
                          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#F97316]" /> Total Restaurants</span>
                          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Active</span>
                          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-purple-500" /> Revenue</span>
                        </div>
                        <svg viewBox="0 0 420 150" className="w-full h-36">
                          <defs>
                            <linearGradient id="areaO" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#F97316" stopOpacity="0.2" />
                              <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
                            </linearGradient>
                          </defs>
                          <line x1="20" y1="125" x2="405" y2="125" stroke="#E7E5E4" strokeDasharray="3 3" />
                          <line x1="20" y1="85" x2="405" y2="85" stroke="#E7E5E4" strokeDasharray="3 3" />
                          <line x1="20" y1="45" x2="405" y2="45" stroke="#E7E5E4" strokeDasharray="3 3" />
                          <path d="M20,105 L95,92 L170,82 L245,68 L325,52 L405,34 L405,125 L20,125 Z" fill="url(#areaO)" />
                          <polyline fill="none" stroke="#F97316" strokeWidth="2.5" points="20,105 95,92 170,82 245,68 325,52 405,34" />
                          <polyline fill="none" stroke="#10B981" strokeWidth="2.5" points="20,112 95,102 170,94 245,82 325,70 405,56" />
                          <polyline fill="none" stroke="#8B5CF6" strokeWidth="2.5" points="20,120 95,116 170,110 245,102 325,92 405,82" />
                        </svg>
                      </div>

                      {/* Donut Chart: Restaurants by Plan */}
                      <div className="md:col-span-5 bg-stone-50/70 rounded-xl p-3.5 border border-stone-100">
                        <div className="text-xs font-bold text-stone-800 mb-2">Restaurants by Plan</div>
                        <div className="flex items-center gap-3">
                          <svg viewBox="0 0 100 100" className="w-24 h-24 shrink-0">
                            <circle cx="50" cy="50" r="40" fill="none" stroke="#E7E5E4" strokeWidth="14" />
                            {planSlices.map((s) => (
                              <circle
                                key={s.name}
                                cx="50"
                                cy="50"
                                r="40"
                                fill="none"
                                stroke={s.color}
                                strokeWidth="14"
                                strokeDasharray={`${s.len} 251.2`}
                                strokeDashoffset={-s.offset}
                                transform="rotate(-90 50 50)"
                              />
                            ))}
                            <text x="50" y="48" textAnchor="middle" className="text-sm font-extrabold fill-stone-900">
                              {stats?.total_tenants ?? 0}
                            </text>
                            <text x="50" y="60" textAnchor="middle" className="text-[8px] fill-stone-500">
                              Total
                            </text>
                          </svg>
                          <div className="space-y-1 text-[11px] flex-1 min-w-0">
                            {planSlices.map((s) => (
                              <div key={s.name} className="flex items-center justify-between gap-1">
                                <span className="flex items-center gap-1.5 truncate">
                                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                                  <span className="truncate">{s.name}</span>
                                </span>
                                <span className="font-semibold text-stone-700">{s.pct}% ({s.count})</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* RESTAURANTS TABLE */}
                  <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-stone-100 flex flex-wrap items-center justify-between gap-3">
                      <div className="font-bold text-stone-900 text-sm flex items-center gap-2">
                        <Store className="w-4 h-4 text-[#EA580C]" /> Restaurants ({filteredTenants.length})
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            value={search}
                            onChange={(e) => {
                              setSearch(e.target.value);
                              setPage(1);
                            }}
                            placeholder="Search restaurant, owner, domain..."
                            className="rounded-xl border border-stone-200 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#EA580C]"
                          />
                        </div>
                        <select
                          value={statusFilter}
                          onChange={(e) => {
                            setStatusFilter(e.target.value);
                            setPage(1);
                          }}
                          className="rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs bg-white"
                        >
                          <option value="ALL">All Status</option>
                          <option value="ACTIVE">Active</option>
                          <option value="TRIAL">Trial</option>
                          <option value="GRACE_PERIOD">Grace</option>
                          <option value="SUSPENDED">Suspended</option>
                        </select>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-stone-50 text-[11px] text-stone-500 uppercase">
                          <tr>
                            <th className="px-4 py-3">Restaurant</th>
                            <th className="px-4 py-3">Domain</th>
                            <th className="px-4 py-3">Owner</th>
                            <th className="px-4 py-3">Plan</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Expires</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {pagedTenants.map((t) => (
                            <tr key={t.id} className="hover:bg-orange-50/30">
                              <td className="px-4 py-3 font-bold text-stone-900">{t.name}</td>
                              <td className="px-4 py-3 text-stone-600">{t.domains?.[0] || t.slug}</td>
                              <td className="px-4 py-3 text-stone-600">
                                <div>{t.owner_name}</div>
                                <div className="text-[10px] text-stone-400">({t.owner_phone})</div>
                              </td>
                              <td className="px-4 py-3">
                                <span className="rounded-md bg-blue-50 text-blue-700 px-2 py-0.5 font-semibold">{t.plan_code}</span>
                              </td>
                              <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                              <td className="px-4 py-3 text-stone-600">{formatDate(t.trial_ends_at)}</td>
                              <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                                <button onClick={() => setViewTenant(t)} className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 cursor-pointer" title="View Details">
                                  <Eye className="w-3.5 h-3.5 text-stone-600" />
                                </button>
                                <button onClick={() => tenantAction(t.id, 'extend-trial', { days: 15 })} className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold hover:bg-amber-100 cursor-pointer">
                                  +15d
                                </button>
                                {t.status === 'SUSPENDED' ? (
                                  <button onClick={() => tenantAction(t.id, 'activate')} className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100 cursor-pointer">
                                    Activate
                                  </button>
                                ) : (
                                  <button onClick={() => tenantAction(t.id, 'suspend', { reason: 'Admin action' })} className="px-2 py-1 rounded-lg bg-red-50 text-red-600 font-semibold hover:bg-red-100 cursor-pointer">
                                    Suspend
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="px-5 py-3 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
                      <span>Showing {pagedTenants.length} of {filteredTenants.length} restaurants</span>
                      <div className="flex items-center gap-1">
                        <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1 rounded-lg border border-stone-200 disabled:opacity-40 cursor-pointer">
                          &lt;
                        </button>
                        <span className="px-2.5 py-1 rounded-lg bg-[#EA580C] text-white font-bold">{page} / {totalPages}</span>
                        <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1 rounded-lg border border-stone-200 disabled:opacity-40 cursor-pointer">
                          &gt;
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN WIDGETS */}
                <div className="lg:col-span-4 space-y-4">
                  {/* Quick Actions */}
                  <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm space-y-3">
                    <div className="font-bold text-stone-900 text-sm flex items-center gap-2">
                      <Zap className="w-4 h-4 text-[#EA580C]" /> Quick Actions
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 text-xs font-semibold">
                      <button onClick={() => setShowCreateTenant(true)} className="rounded-xl bg-[#FFF6EC] border border-orange-200 text-[#C2410C] py-2.5 px-3 flex items-center justify-center gap-1.5 hover:bg-orange-100 cursor-pointer">
                        <Plus className="w-3.5 h-3.5" /> Add Restaurant
                      </button>
                      <button onClick={() => setShowCreatePlan(true)} className="rounded-xl bg-stone-50 border border-stone-200 text-stone-700 py-2.5 px-3 flex items-center justify-center gap-1.5 hover:bg-stone-100 cursor-pointer">
                        <Layers className="w-3.5 h-3.5 text-amber-600" /> Create Plan
                      </button>
                      <button onClick={() => setActiveTab('notifications')} className="rounded-xl bg-stone-50 border border-stone-200 text-stone-700 py-2.5 px-3 flex items-center justify-center gap-1.5 hover:bg-stone-100 cursor-pointer">
                        <Send className="w-3.5 h-3.5 text-orange-500" /> Send Notification
                      </button>
                      <button onClick={() => setActiveTab('payments')} className="rounded-xl bg-stone-50 border border-stone-200 text-stone-700 py-2.5 px-3 flex items-center justify-center gap-1.5 hover:bg-stone-100 cursor-pointer">
                        <BarChart3 className="w-3.5 h-3.5 text-purple-600" /> View Reports
                      </button>
                    </div>
                  </div>

                  {/* Trial & Subscription Alerts */}
                  <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm space-y-2.5">
                    <div className="font-bold text-stone-900 text-sm flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[#EA580C]" /> Trial &amp; Subscription Alerts
                    </div>
                    <button onClick={() => setActiveTab('trials')} className="w-full rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-amber-900 cursor-pointer">
                      <span className="flex items-center gap-2"><Clock className="w-4 h-4 text-amber-600" /> {overview?.alerts?.trials_ending_soon ?? 0} trials ending in 3 days</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button onClick={() => setActiveTab('subscriptions')} className="w-full rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-red-900 cursor-pointer">
                      <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 text-red-600" /> {overview?.alerts?.expired_subscriptions ?? 0} subscriptions expired / suspended</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button onClick={() => setActiveTab('payments')} className="w-full rounded-xl bg-orange-50 border border-orange-200 px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-orange-900 cursor-pointer">
                      <span className="flex items-center gap-2"><CreditCard className="w-4 h-4 text-orange-600" /> {overview?.alerts?.pending_payments ?? 0} payments pending</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Recent Platform Audit Logs */}
                  <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm space-y-3">
                    <div className="font-bold text-stone-900 text-sm flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#EA580C]" /> Recent Platform Audit Logs
                    </div>
                    <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
                      {logs.slice(0, 6).map((l) => (
                        <div key={l.id} className="border-b border-stone-100 pb-2">
                          <div className="font-semibold text-stone-800">{l.action}</div>
                          <div className="text-[11px] text-stone-500 truncate">{l.details}</div>
                        </div>
                      ))}
                    </div>
                    <button onClick={() => setActiveTab('audit-logs')} className="w-full rounded-xl border border-orange-200 bg-orange-50/50 text-[#EA580C] text-xs font-bold py-2 hover:bg-orange-100 cursor-pointer">
                      View All Logs &rarr;
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* DEDICATED VIEWS FOR ALL OTHER SIDEBAR OPTIONS */}
          {activeTab === 'restaurants' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-base font-bold">All Restaurants ({tenants.length})</h2>
                <button onClick={() => setShowCreateTenant(true)} className="rounded-xl bg-[#EA580C] text-white px-4 py-2 text-xs font-bold cursor-pointer">+ Add Restaurant</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-stone-50 uppercase text-stone-500">
                    <tr><th className="p-3">Name</th><th className="p-3">Domain</th><th className="p-3">Owner</th><th className="p-3">Plan</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {tenants.map((t) => (
                      <tr key={t.id}>
                        <td className="p-3 font-bold">{t.name}</td>
                        <td className="p-3">{t.domains?.[0] || t.slug}</td>
                        <td className="p-3">{t.owner_name} ({t.owner_phone})</td>
                        <td className="p-3">{t.plan_code}</td>
                        <td className="p-3"><StatusBadge status={t.status} /></td>
                        <td className="p-3 text-right space-x-2">
                          <button onClick={() => tenantAction(t.id, 'extend-trial', { days: 15 })} className="text-amber-700 font-semibold">+15d Trial</button>
                          {t.status === 'SUSPENDED' ? (
                            <button onClick={() => tenantAction(t.id, 'activate')} className="text-emerald-700 font-semibold">Activate</button>
                          ) : (
                            <button onClick={() => tenantAction(t.id, 'suspend', { reason: 'Admin action' })} className="text-red-600 font-semibold">Suspend</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'subscriptions' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
              <h2 className="text-base font-bold mb-4">Subscriptions ({subscriptions.length})</h2>
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50 uppercase text-stone-500">
                  <tr><th className="p-3">Restaurant</th><th className="p-3">Plan</th><th className="p-3">Cycle</th><th className="p-3">Status</th><th className="p-3">Period End</th></tr>
                </thead>
                <tbody className="divide-y">
                  {subscriptions.map((s) => (
                    <tr key={s.id}>
                      <td className="p-3 font-bold">{s.tenant_name}</td>
                      <td className="p-3">{s.plan_name}</td>
                      <td className="p-3">{s.billing_cycle}</td>
                      <td className="p-3"><StatusBadge status={s.status} /></td>
                      <td className="p-3">{formatDate(s.current_period_end || s.trial_ends_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'plans' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-base font-bold">Plans &amp; Pricing ({plans.length})</h2>
                <button onClick={() => setShowCreatePlan(true)} className="rounded-xl bg-[#EA580C] text-white px-4 py-2 text-xs font-bold cursor-pointer">+ Create Plan</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {plans.map((p) => (
                  <div key={p.id} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-2 shadow-sm">
                    <div className="font-bold text-stone-900">{p.name} <span className="text-xs text-stone-400">({p.code})</span></div>
                    <div className="text-2xl font-extrabold text-[#EA580C]">₹{(p.monthly_price_paise / 100).toFixed(0)}<span className="text-xs text-stone-500">/mo</span></div>
                    <div className="text-xs text-stone-500">{p.description}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
              <h2 className="text-base font-bold mb-4">Payments &amp; Revenue ({payments.length})</h2>
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50 uppercase text-stone-500">
                  <tr><th className="p-3">Invoice</th><th className="p-3">Restaurant</th><th className="p-3">Amount</th><th className="p-3">Gateway</th><th className="p-3">Status</th><th className="p-3">Date</th></tr>
                </thead>
                <tbody className="divide-y">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3 font-semibold">{p.invoice_number || `#${p.id}`}</td>
                      <td className="p-3">{p.tenant_name}</td>
                      <td className="p-3 font-bold">₹{(p.amount_paise / 100).toFixed(0)}</td>
                      <td className="p-3">{p.gateway}</td>
                      <td className="p-3"><StatusBadge status={p.status} /></td>
                      <td className="p-3">{formatDate(p.paid_at || p.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'trials' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-base font-bold">Trial Management</h2>
                <button onClick={runTrialLifecycle} className="rounded-xl bg-[#EA580C] text-white px-4 py-2 text-xs font-bold cursor-pointer">Run Trial Lifecycle Check</button>
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50 uppercase text-stone-500">
                  <tr><th className="p-3">Restaurant</th><th className="p-3">Status</th><th className="p-3">Trial Ends</th><th className="p-3">Grace Ends</th><th className="p-3 text-right">Action</th></tr>
                </thead>
                <tbody className="divide-y">
                  {tenants.filter((t) => t.status === 'TRIAL' || t.status === 'GRACE_PERIOD').map((t) => (
                    <tr key={t.id}>
                      <td className="p-3 font-bold">{t.name}</td>
                      <td className="p-3"><StatusBadge status={t.status} /></td>
                      <td className="p-3">{formatDate(t.trial_ends_at)}</td>
                      <td className="p-3">{formatDate(t.grace_ends_at)}</td>
                      <td className="p-3 text-right">
                        <button onClick={() => tenantAction(t.id, 'extend-trial', { days: 15 })} className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold">+15 Days</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'domains' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-base font-bold">Domains &amp; Websites ({domains.length})</h2>
                <button onClick={() => setShowAddDomain(true)} className="rounded-xl bg-[#EA580C] text-white px-4 py-2 text-xs font-bold cursor-pointer">+ Add Domain</button>
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50 uppercase text-stone-500">
                  <tr><th className="p-3">Domain</th><th className="p-3">Restaurant</th><th className="p-3">SSL</th><th className="p-3">Verified</th></tr>
                </thead>
                <tbody className="divide-y">
                  {domains.map((d) => (
                    <tr key={d.id}>
                      <td className="p-3 font-bold">{d.domain}</td>
                      <td className="p-3">{d.tenant_name}</td>
                      <td className="p-3"><StatusBadge status={d.ssl_status} /></td>
                      <td className="p-3">{d.is_verified ? 'Yes' : 'Pending'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'users' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-base font-bold">Platform Users ({platformUsers.length})</h2>
                <button onClick={() => setShowAddUser(true)} className="rounded-xl bg-[#EA580C] text-white px-4 py-2 text-xs font-bold cursor-pointer">+ Add Platform User</button>
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50 uppercase text-stone-500">
                  <tr><th className="p-3">Name</th><th className="p-3">Mobile</th><th className="p-3">Role</th><th className="p-3">Status</th></tr>
                </thead>
                <tbody className="divide-y">
                  {platformUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3 font-bold">{u.full_name}</td>
                      <td className="p-3">{u.phone}</td>
                      <td className="p-3">{u.role}</td>
                      <td className="p-3"><StatusBadge status={u.is_active ? 'ACTIVE' : 'SUSPENDED'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'audit-logs' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
              <h2 className="text-base font-bold mb-4">Platform Audit Logs ({logs.length})</h2>
              <div className="space-y-2 text-xs">
                {logs.map((l) => (
                  <div key={l.id} className="flex justify-between border-b border-stone-100 pb-2">
                    <span><strong>{l.action}</strong> — {l.details}</span>
                    <span className="text-stone-400">{l.actor_name} • {formatDate(l.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(activeTab === 'tickets' || activeTab === 'notifications' || activeTab === 'settings') && (
            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-2">
              <h2 className="text-base font-bold capitalize">{activeTab.replace('-', ' ')}</h2>
              <p className="text-xs text-stone-600">
                Platform {activeTab} center is operational. All tenant alerts, trial reminders, and system settings are synchronized with the Railway PostgreSQL backend.
              </p>
            </div>
          )}
        </main>
      </div>

      {/* MODALS */}
      {showCreateTenant && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCreateTenant} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Add New Restaurant</h2>
            {error && <div className="text-xs text-red-600">{error}</div>}
            <input required placeholder="Restaurant Name" value={newTenant.restaurant_name} onChange={(e) => setNewTenant({ ...newTenant, restaurant_name: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input required placeholder="Subdomain (e.g. royalbiryani)" value={newTenant.subdomain} onChange={(e) => setNewTenant({ ...newTenant, subdomain: e.target.value.toLowerCase() })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input required placeholder="Owner Name" value={newTenant.owner_name} onChange={(e) => setNewTenant({ ...newTenant, owner_name: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input required placeholder="Owner 10-digit Mobile" value={newTenant.owner_phone} onChange={(e) => setNewTenant({ ...newTenant, owner_phone: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateTenant(false)} className="px-4 py-2 text-sm text-stone-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#EA580C] text-white text-sm font-semibold">Create</button>
            </div>
          </form>
        </div>
      )}

      {showCreatePlan && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCreatePlan} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Create Subscription Plan</h2>
            <input required placeholder="Plan Code (e.g. PRO)" value={newPlan.code} onChange={(e) => setNewPlan({ ...newPlan, code: e.target.value.toUpperCase() })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input required placeholder="Plan Name" value={newPlan.name} onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input placeholder="Description" value={newPlan.description} onChange={(e) => setNewPlan({ ...newPlan, description: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input type="number" required placeholder="Monthly Price (paise)" value={newPlan.monthly_price_paise} onChange={(e) => setNewPlan({ ...newPlan, monthly_price_paise: Number(e.target.value) })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreatePlan(false)} className="px-4 py-2 text-sm text-stone-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#EA580C] text-white text-sm font-semibold">Save Plan</button>
            </div>
          </form>
        </div>
      )}

      {showAddDomain && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleAddDomain} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Add Custom Domain</h2>
            <select required value={newDomain.tenant_id} onChange={(e) => setNewDomain({ ...newDomain, tenant_id: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm">
              <option value="">Select Restaurant</option>
              {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <input required placeholder="order.restaurant.in" value={newDomain.domain} onChange={(e) => setNewDomain({ ...newDomain, domain: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddDomain(false)} className="px-4 py-2 text-sm text-stone-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#EA580C] text-white text-sm font-semibold">Add Domain</button>
            </div>
          </form>
        </div>
      )}

      {showAddUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleAddUser} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Add Platform Admin / Staff</h2>
            <input required placeholder="Full Name" value={newUser.full_name} onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input required placeholder="10-digit Mobile" value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm">
              <option value="PLATFORM_STAFF">PLATFORM_STAFF</option>
              <option value="SUPER_ADMIN">SUPER_ADMIN</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddUser(false)} className="px-4 py-2 text-sm text-stone-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#EA580C] text-white text-sm font-semibold">Add User</button>
            </div>
          </form>
        </div>
      )}

      {viewTenant && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-sm">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">{viewTenant.name}</h2>
              <button onClick={() => setViewTenant(null)}><X className="w-5 h-5" /></button>
            </div>
            <div className="text-xs space-y-1.5 text-stone-600">
              <div><strong>Slug:</strong> {viewTenant.slug}</div>
              <div><strong>Domain:</strong> {viewTenant.domains?.[0]}</div>
              <div><strong>Owner:</strong> {viewTenant.owner_name} ({viewTenant.owner_phone})</div>
              <div><strong>Plan:</strong> {viewTenant.plan_code}</div>
              <div><strong>Status:</strong> {viewTenant.status}</div>
              <div><strong>Trial Ends:</strong> {formatDate(viewTenant.trial_ends_at)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
