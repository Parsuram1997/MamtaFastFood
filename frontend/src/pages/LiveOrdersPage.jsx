import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ChefHat,
  Clock,
  Eye,
  Globe,
  IndianRupee,
  LayoutGrid,
  List,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  Search,
  ShoppingCart,
  Truck,
  User,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WhatsAppIcon from '../components/WhatsAppIcon';
import OrderCard from '../components/OrderCard';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

const STATUSES = [
  { key: 'NEW', label: 'New' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'READY_FOR_PICKUP', label: 'Ready' },
  { key: 'PICKED_UP', label: 'Picked Up' },
  { key: 'ASSIGN_ORDER', label: 'Assign Order' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CANCELLED', label: 'Cancelled' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'ALL', label: 'All' },
];

const STATUS_BADGE = {
  NEW: 'bg-amber-100 text-amber-800',
  ACCEPTED: 'bg-sky-100 text-sky-800',
  PREPARING: 'bg-orange-100 text-orange-800',
  READY_FOR_PICKUP: 'bg-purple-100 text-purple-800',
  PICKED_UP: 'bg-indigo-100 text-indigo-800',
  OUT_FOR_DELIVERY: 'bg-blue-100 text-blue-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-stone-200 text-stone-700',
  REJECTED: 'bg-red-100 text-red-700',
};

const NEXT_ACTIONS = {
  NEW: [
    { label: 'Accept', status: 'ACCEPTED', cls: 'bg-blue-600 hover:bg-blue-700 text-white' },
    { label: 'Reject', status: 'REJECTED', cls: 'bg-red-50 hover:bg-red-100 text-red-600 border border-red-200' },
  ],
  ACCEPTED: [{ label: 'Start Preparing', status: 'PREPARING', cls: 'bg-[#EA580C] hover:bg-[#DC2626] text-white' }],
  PREPARING: [{ label: 'Mark Ready', status: 'READY_FOR_PICKUP', cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' }],
  READY_FOR_PICKUP: [
    { label: 'Mark Picked Up', status: 'PICKED_UP', cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
    { label: 'Out for Delivery', status: 'OUT_FOR_DELIVERY', cls: 'bg-indigo-600 hover:bg-indigo-700 text-white' },
  ],
  OUT_FOR_DELIVERY: [{ label: 'Mark Delivered', status: 'DELIVERED', cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' }],
};

function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore audio errors
  }
}

export default function LiveOrdersPage() {
  const { token } = useAuth();
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('NEW');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('card');
  const [soundOn, setSoundOn] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [detailOrder, setDetailOrder] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);
  const [actionErrors, setActionErrors] = useState({});
  const [rejectTarget, setRejectTarget] = useState(null);
  const [deliveryStaff, setDeliveryStaff] = useState([]);
  const [assignmentByOrderId, setAssignmentByOrderId] = useState({});
  const [assignModal, setAssignModal] = useState(null);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');
  const prevCountRef = useRef(0);

  async function fetchDeliveryMeta() {
    try {
      const [sRes, aRes] = await Promise.all([
        fetch('/api/delivery/staff', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/delivery/assignments', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (sRes.ok) {
        const sData = await sRes.json();
        setDeliveryStaff(sData.filter((s) => s.is_active));
      }
      if (aRes.ok) {
        const aData = await aRes.json();
        const map = {};
        for (const a of aData) {
          if (a.order_id && a.delivery_staff_name) {
            map[a.order_id] = a.delivery_staff_name;
          }
        }
        setAssignmentByOrderId(map);
      }
    } catch {
      // ignore if user does not have delivery view permissions
    }
  }

  async function fetchOrders() {
    try {
      const res = await fetch('/api/orders', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const newCount = data.filter((o) => o.status === 'NEW').length;
        if (soundOn && prevCountRef.current > 0 && newCount > prevCountRef.current) {
          playChime();
        }
        prevCountRef.current = newCount;
        setOrders(data);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchOrders();
    fetchDeliveryMeta();
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(fetchOrders, 5000);
    return () => clearInterval(id);
  }, [autoRefresh, soundOn]);

  async function updateStatus(orderId, status) {
    if (updatingId === orderId) return;
    setUpdatingId(orderId);
    setActionErrors((prev) => ({ ...prev, [orderId]: '' }));
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || 'Failed to update order status');
      }
      setRejectTarget(null);
      await fetchOrders();
    } catch (err) {
      setActionErrors((prev) => ({ ...prev, [orderId]: err.message }));
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleAssignDelivery(e) {
    e.preventDefault();
    if (!assignModal?.order || !selectedStaffId) return;
    setAssigning(true);
    setAssignError('');
    try {
      const res = await fetch('/api/delivery/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          order_id: assignModal.order.id,
          delivery_staff_id: Number(selectedStaffId),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || 'Could not assign delivery boy');
      }
      const orderToAdvance = assignModal.markOutForDelivery ? assignModal.order.id : null;
      setAssignModal(null);
      setSelectedStaffId('');
      await fetchDeliveryMeta();
      if (orderToAdvance) {
        await updateStatus(orderToAdvance, 'OUT_FOR_DELIVERY');
      } else {
        await fetchOrders();
      }
    } catch (err) {
      setAssignError(err.message);
    } finally {
      setAssigning(false);
    }
  }

  function openAssignModal(ord, markOutForDelivery = false) {
    setAssignError('');
    setSelectedStaffId('');
    setAssignModal({ order: ord, markOutForDelivery });
    if (deliveryStaff.length === 0) fetchDeliveryMeta();
  }

  const isAssignQueueOrder = (o) =>
    o.fulfillment_type !== 'PICKUP' &&
    o.source !== 'DINE_IN' &&
    ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.status) &&
    Boolean(assignmentByOrderId[o.id]);

  const todayStr = new Date().toDateString();
  const todayOrders = orders.filter((o) => o.created_at && new Date(o.created_at).toDateString() === todayStr);

  const countByStatus = (key) => {
    if (key === 'ALL') return todayOrders.length;
    if (key === 'ASSIGN_ORDER') return todayOrders.filter(isAssignQueueOrder).length;
    if (key === 'READY_FOR_PICKUP') {
      return todayOrders.filter((o) => o.status === 'READY_FOR_PICKUP' && !assignmentByOrderId[o.id]).length;
    }
    return todayOrders.filter((o) => o.status === key).length;
  };

  const filtered = todayOrders.filter((o) => {
    if (statusFilter === 'ASSIGN_ORDER') {
      if (!isAssignQueueOrder(o)) return false;
    } else if (statusFilter === 'READY_FOR_PICKUP') {
      if (o.status !== 'READY_FOR_PICKUP' || assignmentByOrderId[o.id]) return false;
    } else if (statusFilter !== 'ALL' && o.status !== statusFilter) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        (o.order_number || '').toLowerCase().includes(q) ||
        (o.customer_name || '').toLowerCase().includes(q) ||
        (o.customer_phone || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const todaySalesPaise = todayOrders.reduce((s, o) => s + (o.grand_total_paise ?? o.total_paise ?? 0), 0);

  const kpis = [
    { label: "Today's Orders", value: todayOrders.length, icon: ShoppingCart, bg: 'bg-orange-50 text-[#EA580C]', badge: '+26%' },
    { label: "Today's Sales", value: formatINR(todaySalesPaise), icon: IndianRupee, bg: 'bg-amber-50 text-amber-600', badge: '+32%' },
    { label: 'Preparing', value: countByStatus('PREPARING'), icon: ChefHat, bg: 'bg-purple-50 text-purple-600' },
    { label: 'Ready for Pickup', value: countByStatus('READY_FOR_PICKUP'), icon: PackageCheck, bg: 'bg-pink-50 text-pink-600' },
    { label: 'Out for Delivery', value: countByStatus('OUT_FOR_DELIVERY'), icon: Truck, bg: 'bg-indigo-50 text-indigo-600' },
    { label: 'Delivered', value: countByStatus('DELIVERED'), icon: Check, bg: 'bg-emerald-50 text-emerald-600' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <WhatsAppIcon className="w-9 h-9 shrink-0" />
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Live WhatsApp Orders</h1>
            <p className="text-xs text-stone-500">Real-time orders from AiSensy WhatsApp automation</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
            Live Updates: ON
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </span>
          <button
            onClick={() => setSoundOn((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
              soundOn ? 'bg-orange-50 text-[#EA580C] border-orange-200' : 'bg-white text-stone-600 border-stone-200'
            }`}
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundOn ? 'Sound On' : 'Sound Off'}
          </button>
          <button
            onClick={() => setAutoRefresh((a) => !a)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-xs font-semibold text-stone-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${autoRefresh ? 'text-emerald-600' : 'text-stone-400'}`} />
            Auto Refresh (5s)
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

      {/* Status Filter Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-11 gap-2">
        {STATUSES.map((s) => (
          <button
            key={s.key}
            onClick={() => setStatusFilter(s.key)}
            className={`w-full px-2 py-1.5 rounded-full text-xs font-semibold text-center whitespace-nowrap transition cursor-pointer ${
              statusFilter === s.key
                ? 'bg-[#EA580C] text-white shadow-sm'
                : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
            }`}
          >
            {s.label} ({countByStatus(s.key)})
          </button>
        ))}
      </div>

      {/* Search & View Toggle */}
      <div className="bg-white rounded-xl border border-stone-200 p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by Order ID, Customer Name or WhatsApp Number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-stone-200 text-xs focus:outline-none focus:border-[#EA580C]"
          />
        </div>
        <div className="inline-flex rounded-lg border border-stone-200 p-0.5 bg-stone-50">
          <button
            onClick={() => setViewMode('card')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              viewMode === 'card' ? 'bg-[#EA580C] text-white' : 'text-stone-600'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Card View
          </button>
          <button
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              viewMode === 'table' ? 'bg-[#EA580C] text-white' : 'text-stone-600'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Table View
          </button>
        </div>
      </div>

      {/* Card View */}
      {viewMode === 'card' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              onStatusChange={updateStatus}
              onRequestReject={(ord) => setRejectTarget(ord)}
              onViewDetails={(ord) => setDetailOrder(ord)}
              onAssignDelivery={openAssignModal}
              assignedStaffName={assignmentByOrderId[o.id]}
              showAssignButton={statusFilter === 'ASSIGN_ORDER'}
              updatingId={updatingId}
              actionError={actionErrors[o.id]}
            />
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
              <tr>
                <th className="text-left px-3 py-2">#</th>
                <th className="text-left px-3 py-2">Order ID</th>
                <th className="text-left px-3 py-2">Source</th>
                <th className="text-left px-3 py-2">Customer</th>
                <th className="text-left px-3 py-2">Address / Type</th>
                <th className="text-left px-3 py-2">Items</th>
                <th className="text-left px-3 py-2">Payment</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-left px-3 py-2">Total</th>
                <th className="text-right px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filtered.map((o, idx) => (
                <tr key={o.id} className="hover:bg-orange-50/30">
                  <td className="px-3 py-2 text-stone-500 font-medium">{idx + 1}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <p className="font-mono font-bold text-[#1E1410]">{o.order_number}</p>
                    <p className="text-[10px] text-stone-400">
                      {o.created_at ? new Date(o.created_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                    </p>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {o.source === 'WEB' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-semibold">
                        <Globe className="w-3 h-3" /> Website
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                        <WhatsAppIcon className="w-3 h-3" /> WhatsApp
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <p className="font-semibold text-[#1E1410]">{o.customer_name || 'Walk-in'}</p>
                    <p className="text-[10px] text-stone-500">{o.whatsapp_number || o.customer_phone || '-'}</p>
                  </td>
                  <td className="px-3 py-2 max-w-[160px] truncate text-stone-600" title={o.delivery_address || 'Counter / Pickup'}>
                    {o.delivery_address || 'Counter / Pickup'}
                  </td>
                  <td className="px-3 py-2 max-w-[200px]">
                    {(o.items || []).map((it, i) => (
                      <p key={i} className="truncate text-stone-700">
                        {it.quantity} × {it.product_name}
                      </p>
                    ))}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={`text-[10px] font-bold ${o.payment_status === 'PAID' ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {o.payment_method || 'CASH'} ({o.payment_status || 'PENDING'})
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${STATUS_BADGE[o.status] || 'bg-stone-100'}`}>
                      {o.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-bold whitespace-nowrap">{formatINR(o.grand_total_paise ?? o.total_paise)}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1">
                      {statusFilter === 'ASSIGN_ORDER' &&
                        ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(o.status) &&
                        o.fulfillment_type !== 'PICKUP' &&
                        o.source !== 'DINE_IN' && (
                          <button
                            onClick={() => openAssignModal(o, false)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                              assignmentByOrderId[o.id]
                                ? 'border-violet-200 bg-violet-50 text-violet-800'
                                : 'border-orange-300 bg-orange-50 text-[#EA580C]'
                            }`}
                          >
                            {assignmentByOrderId[o.id] || 'Assign'}
                          </button>
                        )}
                      {(NEXT_ACTIONS[o.status] || [])
                        .filter((a) => {
                          if (o.status !== 'READY_FOR_PICKUP') return true;
                          const isPickup = o.fulfillment_type === 'PICKUP' || o.source === 'DINE_IN';
                          if (isPickup) return a.status === 'PICKED_UP';
                          return a.status === 'OUT_FOR_DELIVERY' && Boolean(assignmentByOrderId[o.id]);
                        })
                        .map((a) => (
                        <button
                          key={a.status}
                          onClick={() => updateStatus(o.id, a.status)}
                          className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${a.cls}`}
                        >
                          {a.label}
                        </button>
                      ))}
                      {o.status === 'READY_FOR_PICKUP' &&
                        o.fulfillment_type !== 'PICKUP' &&
                        o.source !== 'DINE_IN' &&
                        !assignmentByOrderId[o.id] && (
                          <button
                            onClick={() => openAssignModal(o, false)}
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-[#EA580C] hover:bg-[#DC2626] text-white cursor-pointer"
                          >
                            Assign Order
                          </button>
                        )}
                      <button
                        onClick={() => setDetailOrder(o)}
                        title="View Details"
                        className="p-1 rounded border border-stone-200 hover:bg-stone-50 text-stone-600 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={`https://wa.me/${(o.whatsapp_number || o.customer_phone || '').replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        title="Message on WhatsApp"
                        className="p-1 rounded border border-stone-200 hover:bg-emerald-50"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detailOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{detailOrder.order_number}</h2>
              <button onClick={() => setDetailOrder(null)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <div className="text-xs space-y-1 text-stone-600">
              <p><strong>Customer:</strong> {detailOrder.customer_name}</p>
              <p><strong>Phone:</strong> {detailOrder.customer_phone}</p>
              <p><strong>Status:</strong> {detailOrder.status}</p>
              <p><strong>Total:</strong> {formatINR(detailOrder.grand_total_paise ?? detailOrder.total_paise)}</p>
            </div>
          </div>
        </div>
      )}
      {assignModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAssignDelivery} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#1E1410]">
                Assign Delivery Boy · #{assignModal.order.order_number}
              </h3>
              <button type="button" onClick={() => setAssignModal(null)}>
                <X className="w-5 h-5 text-stone-400" />
              </button>
            </div>
            {assignModal.markOutForDelivery && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                Out for Delivery karne se pehle delivery boy assign karna zaroori hai.
              </p>
            )}
            {assignError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{assignError}</p>
            )}
            <select
              required
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
            >
              <option value="">Select Delivery Boy...</option>
              {deliveryStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name || s.full_name} {s.mobile_number ? `(${s.mobile_number})` : ''}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignModal(null)}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={assigning}
                className="px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {assigning ? 'Assigning...' : assignModal.markOutForDelivery ? 'Assign & Out for Delivery' : 'Assign Order'}
              </button>
            </div>
          </form>
        </div>
      )}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <h3 className="text-base font-bold text-[#1E1410]">Reject Order #{rejectTarget.order_number}?</h3>
            <p className="text-xs text-stone-500">
              Are you sure you want to reject this order from <strong>{rejectTarget.customer_name || 'Customer'}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingId === rejectTarget.id}
                onClick={() => updateStatus(rejectTarget.id, 'REJECTED')}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {updatingId === rejectTarget.id ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
