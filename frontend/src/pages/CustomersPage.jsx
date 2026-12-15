import { useEffect, useState } from 'react';
import { Eye, IndianRupee, Pencil, Repeat, Search, UserPlus, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toFixed(2).replace(/\.00$/, '')}`;
}

const TYPE_BADGE = {
  NEW: 'bg-blue-100 text-blue-800',
  REPEAT: 'bg-emerald-100 text-emerald-800',
  INACTIVE: 'bg-stone-200 text-stone-700',
  PROSPECT: 'bg-amber-100 text-amber-800',
};

export default function CustomersPage() {
  const { token } = useAuth();
  const [dash, setDash] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', whatsapp_number: '', address: '', landmark: '', notes: '' });

  async function fetchAll() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ filter: filterType, sort: sortBy });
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
  }, [token, filterType, sortBy]);

  async function openProfile(id) {
    const res = await fetch(`/api/customers/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) setSelected(await res.json());
  }

  function openEdit(c) {
    const defAddr = c.addresses?.find((a) => a.is_default) || c.addresses?.[0];
    setEditing(c);
    setEditForm({
      name: c.name,
      whatsapp_number: c.whatsapp_number,
      address: defAddr?.address_line || '',
      landmark: defAddr?.landmark || '',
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
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Failed to update customer');
      return;
    }
    setEditing(null);
    fetchAll();
  }

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1E1410]">Customer Management</h1>
        <p className="text-xs text-stone-500">Auto-captured from AiSensy WhatsApp orders</p>
      </div>

      {/* Dashboard Cards */}
      {dash && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-orange-100 p-4 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs text-stone-500">Total Customers</p>
              <p className="text-xl font-bold text-[#1E1410] mt-1">{dash.total_customers}</p>
            </div>
            <Users className="w-5 h-5 text-[#EA580C]" />
          </div>
          <div className="bg-white rounded-xl border border-orange-100 p-4 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs text-stone-500">New Customers</p>
              <p className="text-xl font-bold text-blue-700 mt-1">{dash.new_customers}</p>
            </div>
            <UserPlus className="w-5 h-5 text-blue-600" />
          </div>
          <div className="bg-white rounded-xl border border-orange-100 p-4 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs text-stone-500">Repeat Customers</p>
              <p className="text-xl font-bold text-emerald-700 mt-1">{dash.repeat_customers}</p>
            </div>
            <Repeat className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="bg-white rounded-xl border border-orange-100 p-4 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs text-stone-500">Total Customer Sales</p>
              <p className="text-xl font-bold text-[#1E1410] mt-1">{formatINR(dash.total_customer_sales_paise)}</p>
            </div>
            <IndianRupee className="w-5 h-5 text-[#EA580C]" />
          </div>
        </div>
      )}

      {/* Search, Filters & Sort */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { k: 'all', l: 'All' },
            { k: 'new', l: 'New' },
            { k: 'repeat', l: 'Repeat' },
            { k: 'recent', l: 'Recent (7d)' },
            { k: 'inactive', l: 'Inactive (60d+)' },
          ].map((f) => (
            <button
              key={f.k}
              onClick={() => setFilterType(f.k)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                filterType === f.k ? 'bg-[#EA580C] text-white' : 'bg-white border border-orange-200 text-stone-700'
              }`}
            >
              {f.l}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchAll();
            }}
            className="relative"
          >
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or WhatsApp..."
              className="pl-9 pr-4 py-1.5 rounded-lg border border-orange-200 bg-white text-sm"
            />
          </form>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-orange-200 bg-white text-xs font-semibold"
          >
            <option value="recent">Sort: Recent Order</option>
            <option value="highest_spending">Sort: Highest Spending</option>
            <option value="most_orders">Sort: Most Orders</option>
          </select>
        </div>
      </div>

      {/* Customer Table */}
      <div className="bg-white rounded-xl border border-orange-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-orange-50/70 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">WhatsApp</th>
                <th className="px-4 py-3">Orders</th>
                <th className="px-4 py-3">Total Spent</th>
                <th className="px-4 py-3">Since</th>
                <th className="px-4 py-3">Last Order</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {loading ? (
                <tr><td colSpan={9} className="px-5 py-8 text-center text-stone-500 text-xs">Loading...</td></tr>
              ) : customers.length === 0 ? (
                <tr><td colSpan={9} className="px-5 py-8 text-center text-stone-500 text-xs">No customers found.</td></tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-orange-50/40">
                    <td className="px-4 py-3 text-xs text-stone-500">#{c.id}</td>
                    <td className="px-4 py-3 font-semibold text-[#1E1410]">{c.name}</td>
                    <td className="px-4 py-3 text-stone-600">{c.whatsapp_number}</td>
                    <td className="px-4 py-3 font-medium">{c.total_orders}</td>
                    <td className="px-4 py-3 font-semibold">{formatINR(c.total_spent_paise)}</td>
                    <td className="px-4 py-3 text-xs text-stone-500">
                      {c.customer_since ? new Date(c.customer_since).toLocaleDateString('en-IN') : '-'}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-500">
                      {c.last_order_at ? new Date(c.last_order_at).toLocaleDateString('en-IN') : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${TYPE_BADGE[c.customer_type] || 'bg-stone-100'}`}>
                        {c.customer_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button onClick={() => openProfile(c.id)} className="p-1.5 rounded-lg text-stone-500 hover:bg-orange-50 hover:text-[#EA580C] cursor-pointer" title="View Profile">
                        <Eye className="w-4 h-4" />
                      </button>
                      <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg text-stone-500 hover:bg-orange-50 hover:text-[#EA580C] cursor-pointer" title="Edit">
                        <Pencil className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Profile Modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#1E1410]">{selected.name} (#{selected.id})</h2>
                <p className="text-xs text-stone-500">{selected.whatsapp_number} • {selected.customer_type}</p>
              </div>
              <button onClick={() => setSelected(null)}><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-orange-50/60">
                <p className="text-stone-500">Total Orders</p>
                <p className="font-bold text-base">{selected.total_orders}</p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50/60">
                <p className="text-stone-500">Delivered</p>
                <p className="font-bold text-base">{selected.delivered_orders}</p>
              </div>
              <div className="p-3 rounded-lg bg-orange-50/60">
                <p className="text-stone-500">Total Spent</p>
                <p className="font-bold text-base">{formatINR(selected.total_spent_paise)}</p>
              </div>
              <div className="p-3 rounded-lg bg-orange-50/60">
                <p className="text-stone-500">Avg Order</p>
                <p className="font-bold text-base">{formatINR(selected.average_order_value_paise)}</p>
              </div>
            </div>

            {selected.default_address && (
              <div className="text-xs bg-stone-50 p-3 rounded-lg">
                <span className="font-bold">Default Address:</span> {selected.default_address}
                {selected.default_landmark ? ` (Near ${selected.default_landmark})` : ''}
              </div>
            )}

            <div>
              <h3 className="text-xs font-bold uppercase text-stone-500 mb-2">Order History</h3>
              <div className="space-y-2">
                {selected.orders.map((o) => (
                  <div key={o.id} className="p-3 rounded-lg border border-stone-100 text-xs space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span>{o.order_number} ({o.status})</span>
                      <span>{formatINR(o.grand_total_paise)}</span>
                    </div>
                    <p className="text-stone-500">
                      {o.items?.map((i) => `${i.quantity}x ${i.product_name}${i.variant_name ? ` (${i.variant_name})` : ''}`).join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 shadow-xl">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">Edit Customer</h2>
              <button type="button" onClick={() => setEditing(null)}><X className="w-5 h-5" /></button>
            </div>
            <input type="text" required placeholder="Name" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="text" required placeholder="WhatsApp Number" value={editForm.whatsapp_number} onChange={(e) => setEditForm({ ...editForm, whatsapp_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="text" placeholder="Default Address" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="text" placeholder="Landmark" value={editForm.landmark} onChange={(e) => setEditForm({ ...editForm, landmark: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <textarea rows={2} placeholder="Customer Notes" value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 border rounded-lg text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#EA580C] text-white rounded-lg text-xs font-semibold cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
