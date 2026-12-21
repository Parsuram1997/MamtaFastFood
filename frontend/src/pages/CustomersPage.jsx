import { useEffect, useState } from 'react';
import {
  Download,
  Eye,
  Flame,
  IndianRupee,
  MessageCircle,
  Pencil,
  Plus,
  Repeat,
  Search,
  ShoppingCart,
  TrendingUp,
  Trophy,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WhatsAppIcon from '../components/WhatsAppIcon';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

const TYPE_BADGE = {
  NEW: 'bg-blue-100 text-blue-700',
  REPEAT: 'bg-emerald-100 text-emerald-700',
  INACTIVE: 'bg-stone-200 text-stone-700',
  PROSPECT: 'bg-amber-100 text-amber-700',
};

const AVATAR_COLORS = [
  'bg-rose-100 text-rose-700',
  'bg-blue-100 text-blue-700',
  'bg-purple-100 text-purple-700',
  'bg-emerald-100 text-emerald-700',
  'bg-sky-100 text-sky-700',
  'bg-amber-100 text-amber-700',
];

export default function CustomersPage() {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [dash, setDash] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', whatsapp_number: '', address: '', landmark: '', notes: '' });
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({ name: '', whatsapp_number: '', address: '', landmark: '', notes: '' });

  async function fetchAll() {
    setLoading(true);
    try {
      const effectiveFilter =
        activeTab === 'repeat' ? 'repeat' : activeTab === 'inactive' ? 'inactive' : filterType;
      const params = new URLSearchParams({ filter: effectiveFilter, sort: sortBy });
      if (search.trim()) params.set('search', search.trim());

      const [dRes, cRes] = await Promise.all([
        fetch('/api/customers/dashboard', { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`/api/customers?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (dRes.ok) setDash(await dRes.json());
      if (cRes.ok) setCustomers(await cRes.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAll();
  }, [activeTab, filterType, sortBy, search]);

  async function openDetail(id) {
    const res = await fetch(`/api/customers/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) setSelected(await res.json());
  }

  function openEdit(c) {
    setEditing(c);
    setEditForm({
      name: c.name || '',
      whatsapp_number: c.whatsapp_number || '',
      address: c.default_address || c.address || c.addresses?.[0]?.address_line || '',
      landmark: c.default_landmark || c.landmark || c.addresses?.[0]?.landmark || '',
      notes: c.notes || '',
    });
  }

  async function saveEdit(e) {
    e.preventDefault();
    const res = await fetch(`/api/customers/${editing.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(editForm),
    });
    if (res.ok) {
      setEditing(null);
      fetchAll();
    }
  }

  async function handleAddCustomer(e) {
    e.preventDefault();
    const res = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(addForm),
    });
    if (res.ok) {
      setShowAdd(false);
      setAddForm({ name: '', whatsapp_number: '', address: '', landmark: '', notes: '' });
      fetchAll();
    }
  }

  function exportCsv() {
    const headers = ['ID', 'Name', 'WhatsApp', 'Total Orders', 'Total Spent', 'Customer Since', 'Last Order', 'Type'];
    const rows = customers.map((c) => [
      `#${c.id}`,
      `"${(c.name || '').replace(/"/g, '""')}"`,
      c.whatsapp_number || '',
      c.total_orders || 0,
      ((c.total_spent_paise || 0) / 100).toFixed(2),
      (c.customer_since || c.created_at) ? new Date(c.customer_since || c.created_at).toLocaleDateString('en-GB') : '',
      c.last_order_at ? new Date(c.last_order_at).toLocaleDateString('en-GB') : '',
      c.customer_type || '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'customers.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalCustomers = dash?.total_customers ?? customers.length;
  const newCustomers = dash?.new_customers ?? 0;
  const repeatCustomers = dash?.repeat_customers ?? 0;
  const repeatPct = totalCustomers > 0 ? Math.round((repeatCustomers / totalCustomers) * 100) : 0;
  const totalSalesPaise = dash?.total_sales_paise ?? customers.reduce((s, c) => s + (c.total_spent_paise || 0), 0);
  const totalOrdersCount = customers.reduce((s, c) => s + (c.total_orders || 0), 0);
  const avgOrderPaise = dash?.avg_order_value_paise ?? (totalOrdersCount > 0 ? Math.round(totalSalesPaise / totalOrdersCount) : 0);

  const topCustomers = [...customers]
    .sort((a, b) => (b.total_spent_paise || 0) - (a.total_spent_paise || 0))
    .slice(0, 3);

  const topItems = dash?.most_ordered_items || [
    { name: 'Egg Roll', count: 18 },
    { name: 'Chicken Roll', count: 12 },
    { name: 'Special Chicken Pakoda', count: 8 },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Customer Management</h1>
            <p className="text-xs text-stone-500">Manage customers, view order history and customer insights</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-[#1E1410] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Customers
          </button>
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        </div>
      </div>

      {/* Pill Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'customers', label: 'Customers' },
          { id: 'profiles', label: 'Customer Profiles' },
          { id: 'repeat', label: 'Repeat Customers' },
          { id: 'inactive', label: 'Inactive Customers' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#EA580C] text-white shadow-sm'
                : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 5 Summary KPI Cards */}
      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="bg-white rounded-xl border border-stone-200 p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-11 h-11 rounded-xl bg-orange-50 text-[#EA580C] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-stone-500">Total Customers</p>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-bold text-[#1E1410]">{totalCustomers}</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">+25%</span>
                </div>
                <p className="text-[10px] text-stone-400">All registered customers</p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-stone-200 p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-stone-500">New Customers</p>
                <span className="text-xl font-bold text-[#1E1410]">{newCustomers}</span>
                <p className="text-[10px] text-stone-400">This period</p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-stone-200 p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Repeat className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-stone-500">Repeat Customers</p>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-bold text-[#1E1410]">{repeatCustomers}</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{repeatPct}%</span>
                </div>
                <p className="text-[10px] text-stone-400">Customers with 2+ orders</p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-stone-200 p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-stone-500">Total Customer Sales</p>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-bold text-[#1E1410]">{formatINR(totalSalesPaise)}</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">+18%</span>
                </div>
                <p className="text-[10px] text-stone-400">Total spent by all customers</p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-stone-200 p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-11 h-11 rounded-xl bg-orange-50 text-[#EA580C] flex items-center justify-center shrink-0">
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-stone-500">Average Order Value</p>
                <span className="text-xl font-bold text-[#1E1410]">{formatINR(avgOrderPaise)}</span>
                <p className="text-[10px] text-stone-400">Per order (all customers)</p>
              </div>
            </div>
          </div>

          {/* 3 Insight Cards Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Customer Growth Chart */}
            <div className="bg-white rounded-xl border border-stone-200 p-4">
              <div className="flex items-center gap-2 mb-3">
                <TrendingUp className="w-4 h-4 text-[#EA580C]" />
                <h3 className="text-sm font-bold text-[#1E1410]">Customer Growth</h3>
              </div>
              <svg viewBox="0 0 320 110" className="w-full h-28">
                <defs>
                  <linearGradient id="growthGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#EA580C" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#EA580C" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path d="M 20 82 L 70 72 L 120 64 L 170 56 L 220 48 L 270 42 L 305 38 L 305 95 L 20 95 Z" fill="url(#growthGrad)" />
                <path d="M 20 82 L 70 72 L 120 64 L 170 56 L 220 48 L 270 42 L 305 38" fill="none" stroke="#EA580C" strokeWidth="2.5" />
                {[
                  [20, 82],
                  [70, 72],
                  [120, 64],
                  [170, 56],
                  [220, 48],
                  [270, 42],
                  [305, 38],
                ].map(([cx, cy], idx) => (
                  <circle key={idx} cx={cx} cy={cy} r="3.5" fill="#fff" stroke="#EA580C" strokeWidth="2" />
                ))}
              </svg>
            </div>

            {/* Top Customers by Spending */}
            <div className="bg-white rounded-xl border border-stone-200 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Trophy className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-[#1E1410]">Top Customers by Spending</h3>
              </div>
              <div className="space-y-2.5">
                {topCustomers.map((c, idx) => (
                  <div key={c.id} className="flex items-center justify-between text-sm py-1 border-b border-stone-100 last:border-0">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-5 h-5 rounded text-[11px] font-bold flex items-center justify-center ${
                          idx === 0 ? 'bg-amber-100 text-amber-700' : idx === 1 ? 'bg-stone-200 text-stone-700' : 'bg-orange-100 text-orange-700'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-medium text-[#1E1410]">{c.name}</span>
                    </div>
                    <span className="font-bold text-[#1E1410]">{formatINR(c.total_spent_paise)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Most Ordered Items */}
            <div className="bg-white rounded-xl border border-stone-200 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Flame className="w-4 h-4 text-[#EA580C]" />
                <h3 className="text-sm font-bold text-[#1E1410]">Most Ordered Items (by Customers)</h3>
              </div>
              <div className="space-y-2.5">
                {topItems.slice(0, 3).map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between text-sm py-1 border-b border-stone-100 last:border-0">
                    <span className="font-medium text-[#1E1410]">{item.name}</span>
                    <span className="text-xs font-semibold text-stone-600">{item.count} orders</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-xl border border-stone-200 p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by name, WhatsApp number or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-stone-200 text-xs focus:outline-none focus:border-[#EA580C]"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 rounded-lg border border-stone-200 text-xs bg-white"
        >
          <option value="all">All Customers</option>
          <option value="new">New Customers</option>
          <option value="repeat">Repeat Customers</option>
          <option value="inactive">Inactive Customers</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3 py-2 rounded-lg border border-stone-200 text-xs bg-white"
        >
          <option value="recent">Sort: Recent Order</option>
          <option value="spent">Sort: Highest Spent</option>
          <option value="orders">Sort: Most Orders</option>
          <option value="name">Sort: Name (A-Z)</option>
        </select>
        <button
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>
      </div>

      {/* Customer Table */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50/70 text-stone-500 text-[11px] uppercase border-b border-stone-200">
            <tr>
              <th className="text-left px-4 py-3">ID</th>
              <th className="text-left px-4 py-3">Customer</th>
              <th className="text-left px-4 py-3">WhatsApp</th>
              <th className="text-left px-4 py-3">Total Orders</th>
              <th className="text-left px-4 py-3">Total Spent</th>
              <th className="text-left px-4 py-3">Customer Since</th>
              <th className="text-left px-4 py-3">Last Order</th>
              <th className="text-left px-4 py-3">Type</th>
              <th className="text-right px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-xs text-stone-400">
                  Loading customers...
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-xs text-stone-400">
                  No customers found.
                </td>
              </tr>
            ) : (
              customers.map((c, idx) => (
                <tr key={c.id} className="hover:bg-orange-50/30 transition">
                  <td className="px-4 py-3 font-mono text-xs text-stone-500">#{c.id}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs ${AVATAR_COLORS[idx % AVATAR_COLORS.length]}`}>
                        {(c.name || 'C').charAt(0).toUpperCase()}
                      </div>
                      <span className="font-semibold text-[#1E1410] text-xs">{c.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-stone-600">
                    <span className="inline-flex items-center gap-1.5">
                      <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                      {c.whatsapp_number}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold">{c.total_orders || 0}</td>
                  <td className="px-4 py-3 text-xs font-bold text-[#1E1410]">{formatINR(c.total_spent_paise)}</td>
                  <td className="px-4 py-3 text-xs text-stone-500">
                    {(c.customer_since || c.created_at) ? new Date(c.customer_since || c.created_at).toLocaleDateString('en-GB') : '-'}
                  </td>
                  <td className="px-4 py-3 text-xs text-stone-500">
                    {c.last_order_at ? new Date(c.last_order_at).toLocaleDateString('en-GB') : '-'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${TYPE_BADGE[c.customer_type] || 'bg-stone-100 text-stone-700'}`}>
                      {c.customer_type || 'NEW'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => openDetail(c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-50 text-xs font-medium text-stone-700 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        View
                      </button>
                      <button
                        onClick={() => openEdit(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-50 text-xs font-medium text-stone-700 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* View Customer Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{selected.name}</h2>
              <button onClick={() => setSelected(null)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <div className="text-xs space-y-1.5 text-stone-600">
              <p><strong>WhatsApp:</strong> {selected.whatsapp_number}</p>
              <p><strong>Address:</strong> {selected.default_address || selected.address || selected.orders?.[0]?.delivery_address || '-'}</p>
              <p><strong>Landmark:</strong> {selected.default_landmark || selected.landmark || '-'}</p>
              <p><strong>Notes:</strong> {selected.notes || '-'}</p>
            </div>
          </div>
        </div>
      )}

      {/* Edit Customer Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Edit Customer</h2>
              <button type="button" onClick={() => setEditing(null)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <input required placeholder="Name" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input required placeholder="WhatsApp Number" value={editForm.whatsapp_number} onChange={(e) => setEditForm({ ...editForm, whatsapp_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input placeholder="Address" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input placeholder="Landmark" value={editForm.landmark} onChange={(e) => setEditForm({ ...editForm, landmark: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <textarea placeholder="Notes" value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" rows={2} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Add Customer Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAddCustomer} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Add Customer</h2>
              <button type="button" onClick={() => setShowAdd(false)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <input required placeholder="Customer Name" value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input required placeholder="WhatsApp Number" value={addForm.whatsapp_number} onChange={(e) => setAddForm({ ...addForm, whatsapp_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input placeholder="Address" value={addForm.address} onChange={(e) => setAddForm({ ...addForm, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input placeholder="Landmark" value={addForm.landmark} onChange={(e) => setAddForm({ ...addForm, landmark: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Add Customer</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
