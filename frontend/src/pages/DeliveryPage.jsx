import { useEffect, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import DeliveryBoyDashboard from '../components/DeliveryBoyDashboard';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

const STATUS_BADGE = {
  ASSIGNED: 'bg-sky-100 text-sky-700',
  ACCEPTED: 'bg-blue-100 text-blue-700',
  PICKED_UP: 'bg-purple-100 text-purple-700',
  OUT_FOR_DELIVERY: 'bg-emerald-100 text-emerald-700',
  DELIVERED: 'bg-emerald-100 text-emerald-700',
  FAILED: 'bg-red-100 text-red-700',
};

export default function DeliveryPage() {
  const { token, user, hasPermission } = useAuth();
  const isDeliveryManager = user?.role?.name !== 'DELIVERY_BOY' && hasPermission('delivery', 'manage');
  const [tab, setTab] = useState('assignments');
  const [range, setRange] = useState('today');
  const [dash, setDash] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [unassigned, setUnassigned] = useState([]);
  const [zones, setZones] = useState([]);
  const [staff, setStaff] = useState([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [assignModalOrder, setAssignModalOrder] = useState(null);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [loading, setLoading] = useState(true);
  const [zoneModal, setZoneModal] = useState(null);
  const [zoneForm, setZoneForm] = useState({ name: '', delivery_charge_paise: 2000, min_order_paise: 0, estimated_minutes: 30, is_active: true });
  const [deleteZoneTarget, setDeleteZoneTarget] = useState(null);
  const [zoneError, setZoneError] = useState('');

  async function loadAll() {
    setLoading(true);
    try {
      const [dRes, aRes, uRes, zRes, sRes] = await Promise.all([
        fetch(`/api/delivery/dashboard?range=${range}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/delivery/assignments', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/delivery/unassigned', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/delivery/zones', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/delivery/staff', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (dRes.ok) setDash(await dRes.json());
      if (aRes.ok) setAssignments(await aRes.json());
      if (uRes.ok) setUnassigned(await uRes.json());
      if (zRes.ok) setZones(await zRes.json());
      if (sRes.ok) setStaff(await sRes.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isDeliveryManager) loadAll();
  }, [range, isDeliveryManager]);

  if (!isDeliveryManager) {
    return <DeliveryBoyDashboard />;
  }

  async function handleAssign(e) {
    e.preventDefault();
    if (!assignModalOrder || !selectedStaffId) return;
    const res = await fetch('/api/delivery/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        order_id: assignModalOrder.id,
        delivery_staff_id: Number(selectedStaffId),
      }),
    });
    if (res.ok) {
      setAssignModalOrder(null);
      setSelectedStaffId('');
      loadAll();
    }
  }

  async function handleSaveZone(e) {
    e.preventDefault();
    const isEdit = Boolean(zoneModal?.id);
    const url = isEdit ? `/api/delivery/zones/${zoneModal.id}` : '/api/delivery/zones';
    const method = isEdit ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name: zoneForm.name,
        delivery_charge_paise: Number(zoneForm.delivery_charge_paise),
        min_order_paise: Number(zoneForm.min_order_paise),
        estimated_minutes: Number(zoneForm.estimated_minutes),
        is_active: zoneForm.is_active,
      }),
    });
    if (res.ok) {
      setZoneModal(null);
      loadAll();
    }
  }

  async function toggleZoneActive(z) {
    const res = await fetch(`/api/delivery/zones/${z.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ is_active: !z.is_active }),
    });
    if (res.ok) loadAll();
  }

  async function handleDeleteZone(z) {
    setZoneError('');
    const res = await fetch(`/api/delivery/zones/${z.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setDeleteZoneTarget(null);
      loadAll();
    } else {
      const data = await res.json().catch(() => ({}));
      setZoneError(data.detail || 'Cannot delete zone');
    }
  }

  const filteredUnassigned = unassigned.filter((o) => {
    if (!orderSearch.trim()) return true;
    const q = orderSearch.trim().toLowerCase();
    return (
      (o.order_number || '').toLowerCase().includes(q) ||
      (o.customer_name || '').toLowerCase().includes(q) ||
      (o.customer_phone || '').toLowerCase().includes(q)
    );
  });

  const activeDeliveries = assignments.filter((a) => !['DELIVERED', 'FAILED'].includes(a.status));
  const deliveredCount = dash?.delivered ?? assignments.filter((a) => a.status === 'DELIVERED').length;
  const failedCount = dash?.failed ?? assignments.filter((a) => a.status === 'FAILED').length;
  const totalDeliveries = dash?.total_deliveries ?? assignments.length;
  const successRate = totalDeliveries > 0 ? Math.round((deliveredCount / totalDeliveries) * 100) : 90;

  const kpis = [
    { label: 'Total Deliveries', value: totalDeliveries, icon: Truck, bg: 'bg-orange-50 text-[#EA580C]', badge: '+33%' },
    { label: 'Pending Assignment', value: unassigned.length, icon: Clock, bg: 'bg-amber-50 text-amber-600' },
    { label: 'Assigned', value: dash?.assigned ?? assignments.filter((a) => a.status === 'ASSIGNED').length, icon: UserCheck, bg: 'bg-sky-50 text-sky-600' },
    { label: 'Out for Delivery', value: dash?.out_for_delivery ?? assignments.filter((a) => a.status === 'OUT_FOR_DELIVERY').length, icon: Truck, bg: 'bg-purple-50 text-purple-600' },
    { label: 'Delivered', value: deliveredCount, icon: CheckCircle2, bg: 'bg-emerald-50 text-emerald-600', badge: '+28%' },
    { label: 'Failed', value: failedCount, icon: XCircle, bg: 'bg-red-50 text-red-600' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Delivery Management</h1>
            <p className="text-xs text-stone-500">Manage assignments, delivery staff, zones and delivery reports</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="px-3 py-2 rounded-lg bg-white border border-stone-200 text-xs font-medium text-stone-700"
          >
            <option value="today">Today ({new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })})</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
          </select>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-[#1E1410] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => unassigned[0] && setAssignModalOrder(unassigned[0])}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Assign Order
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="bg-white rounded-xl border border-stone-200 p-3.5 flex items-center gap-3 shadow-2xs">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${k.bg}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-stone-500 truncate">{k.label}</p>
                <div className="flex items-center gap-1.5">
                  <span className="text-lg font-bold text-[#1E1410]">{k.value}</span>
                  {k.badge && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                      {k.badge}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pill Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'assignments', label: `Assignments (${assignments.length})`, icon: Truck },
          { id: 'zones', label: `Delivery Zones (${zones.length})`, icon: MapPin },
          { id: 'staff', label: `Delivery Staff (${staff.length})`, icon: Users },
          { id: 'reports', label: 'Reports', icon: BarChart3 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-[#EA580C] text-white shadow-sm'
                  : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ASSIGNMENTS */}
      {tab === 'assignments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left: Unassigned Delivery Orders */}
            <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#1E1410]">Unassigned Delivery Orders ({filteredUnassigned.length})</h2>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    placeholder="Search by Order ID, Customer..."
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 text-xs w-52"
                  />
                </div>
              </div>
              <div className="divide-y divide-stone-100">
                {filteredUnassigned.length === 0 ? (
                  <p className="text-xs text-stone-400 py-6 text-center">No unassigned delivery orders.</p>
                ) : (
                  filteredUnassigned.slice(0, 5).map((o) => (
                    <div key={o.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-xs text-[#1E1410]">{o.order_number}</p>
                        <p className="text-xs font-semibold text-stone-700">{formatINR(o.total_paise)}</p>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-[#1E1410] truncate">{o.customer_name || 'Walk-in'}</p>
                        <p className="text-[11px] text-stone-500 truncate">{o.customer_phone} · {o.delivery_address || 'Counter / Pickup'}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">NEW</span>
                        <button
                          onClick={() => setAssignModalOrder(o)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Assign
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Right: Active Deliveries + Delivery Staff */}
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-stone-200 p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold text-[#1E1410]">Active Deliveries ({activeDeliveries.length})</h2>
                  <button onClick={() => setTab('reports')} className="text-xs font-semibold text-[#EA580C] cursor-pointer">View All →</button>
                </div>
                <table className="w-full text-xs">
                  <thead className="text-[10px] uppercase text-stone-400 border-b border-stone-100">
                    <tr>
                      <th className="text-left py-2">Order ID</th>
                      <th className="text-left py-2">Customer</th>
                      <th className="text-left py-2">Delivery Boy</th>
                      <th className="text-left py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {activeDeliveries.slice(0, 4).map((a) => (
                      <tr key={a.id}>
                        <td className="py-2 font-mono font-semibold">{a.order_number || `#${a.order_id}`}</td>
                        <td className="py-2">{a.customer_name || '-'}</td>
                        <td className="py-2">{a.staff_name || '-'}</td>
                        <td className="py-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${STATUS_BADGE[a.status] || 'bg-stone-100'}`}>
                            {a.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-white rounded-xl border border-stone-200 p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold text-[#1E1410]">Delivery Staff ({staff.length})</h2>
                  <button onClick={() => setTab('staff')} className="text-xs font-semibold text-[#EA580C] cursor-pointer">View All →</button>
                </div>
                <div className="divide-y divide-stone-100 overflow-x-auto">
                  {staff.slice(0, 3).map((s) => (
                    <div key={s.id} className="py-2 flex items-center justify-between gap-3 text-xs whitespace-nowrap">
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center shrink-0">
                          {(s.name || s.full_name || 'D').charAt(0).toUpperCase()}
                        </div>
                        <span className="font-semibold text-[#1E1410]">{s.name || s.full_name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">Available</span>
                      </div>
                      <div className="flex items-center gap-2.5 text-stone-500 shrink-0">
                        <span>{s.assigned_count ?? s.active_assignments ?? 0} Assigned</span>
                        <span>{s.completed_count ?? s.completed_deliveries ?? 0} Delivered</span>
                        <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Row: Recent Delivery Activity + Delivery Performance */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white rounded-xl border border-stone-200 p-4 overflow-hidden">
              <h2 className="text-sm font-bold text-[#1E1410] mb-3">Recent Delivery Activity</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs whitespace-nowrap">
                  <thead className="text-[10px] uppercase text-stone-400 border-b border-stone-100">
                    <tr>
                      <th className="text-left py-2 pr-3">Order ID</th>
                      <th className="text-left py-2 pr-3">Customer</th>
                      <th className="text-left py-2 pr-3">Activity</th>
                      <th className="text-left py-2">Delivery Boy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {assignments.slice(0, 4).map((a) => (
                      <tr key={a.id}>
                        <td className="py-2 pr-3 font-mono font-semibold">{a.order_number || `#${a.order_id}`}</td>
                        <td className="py-2 pr-3">{a.customer_name || '-'}</td>
                        <td className="py-2 pr-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${STATUS_BADGE[a.status] || 'bg-stone-100'}`}>
                            {a.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-2 text-stone-600">{a.delivery_staff_name || a.staff_name || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-stone-200 p-4 flex items-center justify-between gap-4">
              <div className="w-24 h-24 rounded-full border-8 border-emerald-500 flex flex-col items-center justify-center shrink-0">
                <span className="text-lg font-bold text-[#1E1410]">{successRate}%</span>
                <span className="text-[10px] text-stone-500">Success Rate</span>
              </div>
              <div className="flex-1 space-y-2 text-xs">
                <div className="flex justify-between"><span>Delivered</span><strong>{deliveredCount}</strong></div>
                <div className="flex justify-between"><span>Failed</span><strong>{failedCount}</strong></div>
                <div className="flex justify-between"><span>Avg. Time</span><strong>24 min</strong></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ZONES */}
      {tab === 'zones' && (
        <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Delivery Zones ({zones.length})</h2>
            <button
              onClick={() => {
                setZoneForm({ name: '', delivery_charge_paise: 2000, min_order_paise: 0, estimated_minutes: 30, is_active: true });
                setZoneModal({});
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Zone
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {zones.map((z) => (
              <div key={z.id} className="p-3.5 rounded-xl border border-stone-200 text-xs flex flex-col justify-between gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#1E1410]">{z.name}</p>
                    <p className="text-stone-500 mt-0.5">
                      Charge: {formatINR(z.delivery_charge_paise)} · Min Order: {formatINR(z.min_order_paise)} · {z.estimated_minutes}m
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${z.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                    {z.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-stone-100">
                  <button
                    onClick={() => toggleZoneActive(z)}
                    className={`px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                      z.is_active ? 'border-amber-200 text-amber-700 hover:bg-amber-50' : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    {z.is_active ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    onClick={() => {
                      setZoneForm({
                        name: z.name,
                        delivery_charge_paise: z.delivery_charge_paise,
                        min_order_paise: z.min_order_paise,
                        estimated_minutes: z.estimated_minutes,
                        is_active: z.is_active,
                      });
                      setZoneModal(z);
                    }}
                    title="Edit Zone"
                    className="p-1.5 rounded border border-stone-200 hover:bg-stone-50 text-blue-600 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => { setZoneError(''); setDeleteZoneTarget(z); }}
                    title="Delete Zone"
                    className="p-1.5 rounded border border-red-200 hover:bg-red-50 text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: STAFF */}
      {tab === 'staff' && (
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <h2 className="text-sm font-bold mb-3">Delivery Staff ({staff.length})</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {staff.map((s) => (
              <div key={s.id} className="p-3.5 rounded-xl border border-stone-200 text-xs flex flex-col justify-between gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#1E1410] text-sm">{s.name || s.full_name}</p>
                    {s.username && <p className="text-[11px] font-mono text-stone-400">@{s.username}</p>}
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${s.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                    {s.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div className="space-y-1 text-stone-600">
                  <p className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    <span>{s.mobile_number || s.phone || '-'}</span>
                  </p>
                  {s.address && (
                    <p className="flex items-center gap-1.5 truncate" title={s.address}>
                      <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      <span className="truncate">{s.address}</span>
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-stone-100 text-[11px]">
                  <span className="text-amber-700 font-semibold">Assigned: {s.assigned_count ?? 0}</span>
                  <span className="text-emerald-700 font-semibold">Delivered: {s.completed_count ?? 0}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: REPORTS */}
      {tab === 'reports' && (
        <div className="bg-white rounded-xl border border-stone-200 p-4 text-xs text-stone-600">
          Total Deliveries: <strong>{totalDeliveries}</strong> · Delivered: <strong>{deliveredCount}</strong> · Failed: <strong>{failedCount}</strong>
        </div>
      )}

      {/* Assign Modal */}
      {assignModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAssign} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Assign Order {assignModalOrder.order_number}</h2>
              <button type="button" onClick={() => setAssignModalOrder(null)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <select
              required
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
            >
              <option value="">Select Delivery Boy...</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>{s.name || s.full_name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignModalOrder(null)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Assign</button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Zone Modal */}
      {zoneModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveZone} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{zoneModal.id ? 'Edit Delivery Zone' : 'Add Delivery Zone'}</h2>
              <button type="button" onClick={() => setZoneModal(null)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Zone Name *</label>
              <input required value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Delivery Charge (₹)</label>
                <input type="number" min={0} value={Math.round(zoneForm.delivery_charge_paise / 100)} onChange={(e) => setZoneForm({ ...zoneForm, delivery_charge_paise: Number(e.target.value) * 100 })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ETA (Minutes)</label>
                <input type="number" min={5} value={zoneForm.estimated_minutes} onChange={(e) => setZoneForm({ ...zoneForm, estimated_minutes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setZoneModal(null)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Save Zone</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Zone Confirmation Modal */}
      {deleteZoneTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <h3 className="text-base font-bold text-[#1E1410]">Delete Delivery Zone?</h3>
            <p className="text-xs text-stone-500">
              Are you sure you want to delete <strong>{deleteZoneTarget.name}</strong>?
            </p>
            {zoneError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">{zoneError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteZoneTarget(null)} className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="button" onClick={() => handleDeleteZone(deleteZoneTarget)} className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
