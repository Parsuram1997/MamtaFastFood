import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  Truck,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toFixed(2).replace(/\.00$/, '')}`;
}

const STAFF_ACTIONS = {
  ASSIGNED: [{ label: 'Accept', status: 'ACCEPTED', cls: 'bg-blue-600 text-white' }],
  ACCEPTED: [{ label: 'Picked Up', status: 'PICKED_UP', cls: 'bg-amber-600 text-white' }],
  PICKED_UP: [{ label: 'Out for Delivery', status: 'OUT_FOR_DELIVERY', cls: 'bg-indigo-600 text-white' }],
  OUT_FOR_DELIVERY: [
    { label: 'Delivered', status: 'DELIVERED', cls: 'bg-emerald-600 text-white' },
    { label: 'Failed', status: 'FAILED', cls: 'bg-red-600 text-white' },
  ],
};

export default function DeliveryPage() {
  const { token, isOwner } = useAuth();
  const [tab, setTab] = useState('assignments');
  const [range, setRange] = useState('today');
  const [dash, setDash] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [unassigned, setUnassigned] = useState([]);
  const [zones, setZones] = useState([]);
  const [staff, setStaff] = useState([]);
  const [reports, setReports] = useState(null);

  // Filters & modals
  const [zoneSearch, setZoneSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [detailItem, setDetailItem] = useState(null);
  const [assignModal, setAssignModal] = useState(null);
  const [assignStaffId, setAssignStaffId] = useState('');
  const [assignZoneId, setAssignZoneId] = useState('');

  const [showZoneModal, setShowZoneModal] = useState(false);
  const [zoneForm, setZoneForm] = useState({
    name: '',
    delivery_charge_inr: '20',
    min_order_inr: '50',
    estimated_minutes: '30',
    delivery_until_time: '',
  });

  const [showStaffModal, setShowStaffModal] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: '',
    mobile_number: '',
    address: '',
    username: '',
    password: '',
  });

  async function loadAll() {
    const headers = { Authorization: `Bearer ${token}` };
    const reqs = [
      fetch(`/api/delivery/dashboard?range=${range}`, { headers }),
      fetch('/api/delivery/assignments', { headers }),
      fetch('/api/delivery/zones', { headers }),
    ];
    if (isOwner) {
      reqs.push(fetch('/api/delivery/unassigned', { headers }));
      reqs.push(fetch('/api/delivery/staff', { headers }));
      reqs.push(fetch('/api/delivery/reports', { headers }));
    }
    const res = await Promise.all(reqs);
    if (res[0].ok) setDash(await res[0].json());
    if (res[1].ok) setAssignments(await res[1].json());
    if (res[2].ok) setZones(await res[2].json());
    if (isOwner) {
      if (res[3]?.ok) setUnassigned(await res[3].json());
      if (res[4]?.ok) setStaff(await res[4].json());
      if (res[5]?.ok) setReports(await res[5].json());
    }
  }

  useEffect(() => {
    loadAll();
  }, [token, range, isOwner]);

  async function updateStatus(assignmentId, newStatus) {
    let failure_reason = null;
    if (newStatus === 'FAILED') {
      failure_reason = prompt('Enter failure reason:');
      if (!failure_reason) return;
    }
    const res = await fetch(`/api/delivery/assignments/${assignmentId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: newStatus, failure_reason }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Status update failed');
      return;
    }
    loadAll();
  }

  async function submitAssignment(e) {
    e.preventDefault();
    const res = await fetch('/api/delivery/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        order_id: assignModal.id,
        delivery_staff_id: assignStaffId ? Number(assignStaffId) : null,
        zone_id: assignZoneId ? Number(assignZoneId) : null,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Assignment failed');
      return;
    }
    setAssignModal(null);
    loadAll();
  }

  async function saveZone(e) {
    e.preventDefault();
    const res = await fetch('/api/delivery/zones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name: zoneForm.name.trim(),
        delivery_charge_paise: Math.round(Number(zoneForm.delivery_charge_inr) * 100),
        min_order_paise: Math.round(Number(zoneForm.min_order_inr) * 100),
        estimated_minutes: Number(zoneForm.estimated_minutes) || 30,
        delivery_until_time: zoneForm.delivery_until_time || null,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Failed to add zone');
      return;
    }
    setShowZoneModal(false);
    setZoneForm({ name: '', delivery_charge_inr: '20', min_order_inr: '50', estimated_minutes: '30', delivery_until_time: '' });
    loadAll();
  }

  async function toggleZone(z) {
    await fetch(`/api/delivery/zones/${z.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ is_active: !z.is_active }),
    });
    loadAll();
  }

  async function deleteZone(id) {
    if (!confirm('Delete this zone?')) return;
    const res = await fetch(`/api/delivery/zones/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Cannot delete zone');
      return;
    }
    loadAll();
  }

  async function saveStaff(e) {
    e.preventDefault();
    const res = await fetch('/api/delivery/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(staffForm),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Failed to add delivery boy');
      return;
    }
    setShowStaffModal(false);
    setStaffForm({ name: '', mobile_number: '', address: '', username: '', password: '' });
    loadAll();
  }

  async function toggleStaff(s) {
    await fetch(`/api/delivery/staff/${s.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ is_active: !s.is_active }),
    });
    loadAll();
  }

  async function downloadCsv() {
    const res = await fetch('/api/delivery/reports/csv', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mamta_delivery_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const filteredZones = zones.filter((z) => {
    if (zoneSearch && !z.name.toLowerCase().includes(zoneSearch.toLowerCase())) return false;
    if (zoneFilter === 'ACTIVE' && !z.is_active) return false;
    if (zoneFilter === 'INACTIVE' && z.is_active) return false;
    return true;
  });

  // --- STAFF PANEL ---
  if (!isOwner) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#1E1410]">My Assigned Deliveries</h1>
          <p className="text-xs text-stone-500">Delivery Staff Panel</p>
        </div>
        {assignments.length === 0 ? (
          <div className="bg-white rounded-xl border border-orange-100 p-8 text-center text-sm text-stone-500">
            No deliveries assigned to you yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {assignments.map((a) => (
              <div key={a.id} className="bg-white rounded-xl border border-orange-100 p-5 shadow-sm space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-bold text-base">{a.order_number}</p>
                    <p className="text-sm font-semibold text-stone-700">{a.customer_name}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded text-xs font-bold bg-orange-100 text-[#EA580C]">
                    {a.status.replaceAll('_', ' ')}
                  </span>
                </div>
                <p className="text-xs text-stone-600">{a.delivery_address}</p>
                <div className="flex flex-wrap gap-2">
                  {a.customer_mobile && (
                    <a
                      href={`tel:${a.customer_mobile}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-100 text-xs font-semibold"
                    >
                      <Phone className="w-3.5 h-3.5" /> Call
                    </a>
                  )}
                  {a.delivery_address && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.delivery_address)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Maps
                    </a>
                  )}
                </div>
                {STAFF_ACTIONS[a.status] && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-100">
                    {STAFF_ACTIONS[a.status].map((act) => (
                      <button
                        key={act.status}
                        onClick={() => updateStatus(a.id, act.status)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${act.cls}`}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- OWNER PANEL ---
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E1410]">Delivery Management</h1>
          <p className="text-xs text-stone-500">Zones, delivery staff, assignments &amp; reports</p>
        </div>
        <div className="flex gap-1.5 bg-white border border-orange-200 rounded-lg p-1">
          {[
            { k: 'today', l: 'Today' },
            { k: 'yesterday', l: 'Yesterday' },
            { k: '7d', l: '7 Days' },
            { k: '30d', l: '30 Days' },
          ].map((r) => (
            <button
              key={r.k}
              onClick={() => setRange(r.k)}
              className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                range === r.k ? 'bg-[#EA580C] text-white' : 'text-stone-600'
              }`}
            >
              {r.l}
            </button>
          ))}
        </div>
      </div>

      {/* Dashboard Cards */}
      {dash && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Deliveries', val: dash.total_deliveries },
            { label: 'Pending Assign', val: dash.pending_assignment },
            { label: 'Assigned', val: dash.assigned },
            { label: 'Out for Delivery', val: dash.out_for_delivery },
            { label: 'Delivered', val: dash.delivered },
            { label: 'Failed', val: dash.failed },
          ].map((c) => (
            <div key={c.label} className="bg-white rounded-xl border border-orange-100 p-4 shadow-sm">
              <p className="text-[11px] font-medium text-stone-500">{c.label}</p>
              <p className="text-xl font-bold text-[#1E1410] mt-1">{c.val}</p>
            </div>
          ))}
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-orange-100 pb-2">
        {[
          { k: 'assignments', l: `Assignments (${assignments.length})` },
          { k: 'zones', l: `Delivery Zones (${zones.length})` },
          { k: 'staff', l: `Delivery Staff (${staff.length})` },
          { k: 'reports', l: 'Reports' },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === t.k ? 'bg-[#1E1410] text-white' : 'bg-white text-stone-700 border border-orange-200'
            }`}
          >
            {t.l}
          </button>
        ))}
      </div>

      {/* TAB 1: ASSIGNMENTS */}
      {tab === 'assignments' && (
        <div className="space-y-6">
          {unassigned.length > 0 && (
            <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-4 space-y-3">
              <h2 className="text-sm font-bold text-amber-900">
                Unassigned Delivery Orders ({unassigned.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {unassigned.map((o) => (
                  <div key={o.id} className="bg-white rounded-lg p-3 border border-amber-200 flex justify-between items-center">
                    <div className="text-xs">
                      <p className="font-bold text-sm">{o.order_number} — {o.customer_name}</p>
                      <p className="text-stone-500">{o.delivery_address}</p>
                    </div>
                    <button
                      onClick={() => {
                        setAssignModal(o);
                        setAssignStaffId(staff.find((s) => s.is_active)?.id || '');
                        setAssignZoneId(zones.find((z) => z.is_active)?.id || '');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
                    >
                      Assign
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-orange-100 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-orange-50/70 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Zone / Boy</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-orange-50/40">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{a.order_number}</p>
                      <p className="text-xs text-stone-500">{formatINR(a.grand_total_paise)}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-sm">{a.customer_name}</p>
                      <p className="text-stone-500">{a.delivery_address}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold">{a.delivery_staff_name || 'Unassigned'}</p>
                      <p className="text-stone-500">{a.zone_name || 'No zone'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-orange-100 text-[#EA580C]">
                        {a.status.replaceAll('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button
                        onClick={() => setDetailItem(a)}
                        className="p-1.5 rounded text-stone-600 hover:bg-orange-50 cursor-pointer"
                        title="View Details"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {STAFF_ACTIONS[a.status]?.map((act) => (
                        <button
                          key={act.status}
                          onClick={() => updateStatus(a.id, act.status)}
                          className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${act.cls}`}
                        >
                          {act.label}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ZONES */}
      {tab === 'zones' && (
        <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search zone..."
                  value={zoneSearch}
                  onChange={(e) => setZoneSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-stone-300 text-sm"
                />
              </div>
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-stone-300 text-sm bg-white"
              >
                <option value="ALL">All</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
            <button
              onClick={() => setShowZoneModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Zone
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredZones.map((z) => (
              <div key={z.id} className="p-4 rounded-xl border border-stone-200 flex justify-between items-center">
                <div>
                  <p className="font-bold text-[#1E1410]">{z.name}</p>
                  <p className="text-xs text-stone-500">
                    Charge: {formatINR(z.delivery_charge_paise)} • Min: {formatINR(z.min_order_paise)} • {z.estimated_minutes}m
                    {z.delivery_until_time ? ` • Cutoff: ${z.delivery_until_time}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => toggleZone(z)}
                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                      z.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'
                    }`}
                  >
                    {z.is_active ? 'Active' : 'Inactive'}
                  </button>
                  <button onClick={() => deleteZone(z.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DELIVERY STAFF */}
      {tab === 'staff' && (
        <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-base font-bold">Delivery Boys</h2>
            <button
              onClick={() => setShowStaffModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
            >
              <UserPlus className="w-4 h-4" /> Add Delivery Boy
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {staff.map((s) => (
              <div key={s.id} className="p-4 rounded-xl border border-stone-200 flex justify-between items-center">
                <div>
                  <p className="font-bold text-[#1E1410]">{s.name}</p>
                  <p className="text-xs text-stone-500">
                    {s.mobile_number} • @{s.username} • {s.completed_count} delivered
                  </p>
                </div>
                <button
                  onClick={() => toggleStaff(s)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                    s.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                  }`}
                >
                  {s.is_active ? 'Active' : 'Inactive'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: REPORTS */}
      {tab === 'reports' && reports && (
        <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-base font-bold">Delivery Reports</h2>
            <button
              onClick={downloadCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1410] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div className="p-3 rounded-lg bg-orange-50/60">
              <p className="text-xs text-stone-500">Total</p>
              <p className="font-bold text-lg">{reports.total_deliveries}</p>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50/60">
              <p className="text-xs text-stone-500">Completed</p>
              <p className="font-bold text-lg">{reports.completed_deliveries}</p>
            </div>
            <div className="p-3 rounded-lg bg-orange-50/60">
              <p className="text-xs text-stone-500">Delivery Charges</p>
              <p className="font-bold text-lg">{formatINR(reports.total_delivery_charges_paise)}</p>
            </div>
            <div className="p-3 rounded-lg bg-orange-50/60">
              <p className="text-xs text-stone-500">Avg Time</p>
              <p className="font-bold text-lg">{reports.average_delivery_minutes} mins</p>
            </div>
          </div>
        </div>
      )}

      {/* Assign Modal */}
      {assignModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={submitAssignment} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
            <h2 className="text-lg font-bold">Assign Delivery — {assignModal.order_number}</h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Delivery Boy</label>
              <select
                required
                value={assignStaffId}
                onChange={(e) => setAssignStaffId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
              >
                <option value="">Select delivery boy</option>
                {staff.filter((s) => s.is_active).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Delivery Zone</label>
              <select
                value={assignZoneId}
                onChange={(e) => setAssignZoneId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
              >
                <option value="">Optional zone</option>
                {zones.filter((z) => z.is_active).map((z) => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignModal(null)} className="px-4 py-2 text-xs font-semibold border rounded-lg">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-[#EA580C] text-white rounded-lg">
                Assign
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Details Modal */}
      {detailItem && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">{detailItem.order_number}</h2>
              <button onClick={() => setDetailItem(null)}><X className="w-5 h-5" /></button>
            </div>
            <div className="text-xs space-y-1 bg-orange-50/60 p-3 rounded-lg">
              <p className="font-bold text-sm">{detailItem.customer_name} ({detailItem.customer_mobile})</p>
              <p>{detailItem.delivery_address}</p>
              {detailItem.delivery_address && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(detailItem.delivery_address)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 font-semibold mt-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Google Maps
                </a>
              )}
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-bold uppercase text-stone-500">Items</p>
              {detailItem.items?.map((i, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>{i.quantity}x {i.product_name} {i.variant_name ? `(${i.variant_name})` : ''}</span>
                  <span className="font-semibold">{formatINR(i.total_price_paise)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-bold uppercase text-stone-500">Status Timeline</p>
              {detailItem.status_history?.map((h) => (
                <div key={h.id} className="flex justify-between py-1 border-b border-stone-100">
                  <span>{h.new_status}</span>
                  <span className="text-stone-400">{new Date(h.created_at).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add Zone Modal */}
      {showZoneModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={saveZone} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Add Delivery Zone</h2>
            <input type="text" required placeholder="Zone Name" value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="number" required placeholder="Delivery Charge (₹)" value={zoneForm.delivery_charge_inr} onChange={(e) => setZoneForm({ ...zoneForm, delivery_charge_inr: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="number" required placeholder="Est. Minutes" value={zoneForm.estimated_minutes} onChange={(e) => setZoneForm({ ...zoneForm, estimated_minutes: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">Delivery Available Until (Optional)</label>
              <input type="time" value={zoneForm.delivery_until_time} onChange={(e) => setZoneForm({ ...zoneForm, delivery_until_time: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowZoneModal(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-[#EA580C] text-white rounded-lg">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Add Delivery Boy Modal */}
      {showStaffModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={saveStaff} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Add Delivery Boy</h2>
            <input type="text" required placeholder="Full Name" value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="text" required placeholder="Mobile Number" value={staffForm.mobile_number} onChange={(e) => setStaffForm({ ...staffForm, mobile_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="text" required placeholder="Login Username" value={staffForm.username} onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="password" required minLength={6} placeholder="Password" value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowStaffModal(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-[#EA580C] text-white rounded-lg">Create</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
