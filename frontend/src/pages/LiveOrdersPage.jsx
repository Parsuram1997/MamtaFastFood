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

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

const STATUSES = [
  { key: 'NEW', label: 'New' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'READY_FOR_PICKUP', label: 'Ready' },
  { key: 'PICKED_UP', label: 'Picked Up' },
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
  const prevCountRef = useRef(0);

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
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(fetchOrders, 5000);
    return () => clearInterval(id);
  }, [autoRefresh, soundOn]);

  async function updateStatus(orderId, status) {
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status }),
    });
    if (res.ok) fetchOrders();
  }

  const countByStatus = (key) => (key === 'ALL' ? orders.length : orders.filter((o) => o.status === key).length);

  const filtered = orders.filter((o) => {
    if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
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

  const todayStr = new Date().toDateString();
  const todayOrdersList = orders.filter((o) => o.created_at && new Date(o.created_at).toDateString() === todayStr);
  const todaySalesPaise = todayOrdersList.reduce((s, o) => s + (o.grand_total_paise ?? o.total_paise ?? 0), 0);

  const kpis = [
    { label: "Today's Orders", value: todayOrdersList.length, icon: ShoppingCart, bg: 'bg-orange-50 text-[#EA580C]', badge: '+26%' },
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
          <button
            onClick={fetchOrders}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-[#1E1410] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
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
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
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
          {filtered.map((o) => {
            const actions = NEXT_ACTIONS[o.status] || [];
            return (
              <div key={o.id} className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col justify-between gap-3 shadow-xs hover:shadow-md transition">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[#1E1410]">{o.order_number}</span>
                      {o.source === 'WEB' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-semibold">
                          <Globe className="w-3 h-3" />
                          Website
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                          <WhatsAppIcon className="w-3 h-3" />
                          WhatsApp
                        </span>
                      )}
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${STATUS_BADGE[o.status] || 'bg-stone-100 text-stone-700'}`}>
                      {o.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <p className="text-[11px] text-stone-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {o.created_at ? new Date(o.created_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                  </p>

                  <div className="flex items-center justify-between gap-2 py-2.5 px-3 rounded-xl bg-orange-50/50 border border-orange-100">
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold text-xs text-[#1E1410] flex items-center gap-1.5 truncate">
                        <User className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                        <span className="truncate">{o.customer_name || 'Walk-in'}</span>
                      </p>
                      <p className="text-[11px] text-stone-600 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{o.whatsapp_number || o.customer_phone || '-'}</span>
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-orange-200 text-[#EA580C] text-[10px] font-semibold shrink-0 shadow-2xs">
                      <MapPin className="w-3 h-3" />
                      {o.delivery_address ? o.delivery_address.slice(0, 18) : 'Counter / Pickup'}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    {(o.items || []).map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between text-stone-700 gap-2.5 p-1.5 rounded-lg bg-stone-50/70">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {it.product_image_url ? (
                            <img
                              src={it.product_image_url}
                              alt={it.product_name}
                              className="w-11 h-11 rounded-lg object-cover border border-stone-200 shadow-2xs shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-orange-100/70 text-[#EA580C] flex items-center justify-center shrink-0">
                              <UtensilsCrossed className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-[#1E1410] truncate">{it.product_name}</p>
                            <p className="text-[11px] text-stone-500">Qty: {it.quantity}</p>
                          </div>
                        </div>
                        <span className="font-bold text-[#1E1410] shrink-0">{formatINR(it.total_price_paise ?? it.line_total_paise)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-stone-100">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-500">
                      Payment: <strong className={o.payment_status === 'PAID' ? 'text-emerald-700' : 'text-amber-700'}>{o.payment_method || 'Cash'} ({o.payment_status || 'Pending'})</strong>
                    </span>
                    <span className="font-bold text-sm text-[#1E1410]">Total: {formatINR(o.grand_total_paise ?? o.total_paise)}</span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {actions.length > 0 ? (
                        actions.map((a) => (
                          <button
                            key={a.status}
                            onClick={() => updateStatus(o.id, a.status)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${a.cls}`}
                          >
                            {a.label}
                          </button>
                        ))
                      ) : (
                        <button
                          onClick={() => setDetailOrder(o)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Details
                        </button>
                      )}
                    </div>
                    <a
                      href={`https://wa.me/${(o.whatsapp_number || o.customer_phone || '').replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 hover:bg-emerald-50 text-xs font-semibold text-stone-700"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                      Message
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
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
                      {(NEXT_ACTIONS[o.status] || []).map((a) => (
                        <button
                          key={a.status}
                          onClick={() => updateStatus(o.id, a.status)}
                          className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${a.cls}`}
                        >
                          {a.label}
                        </button>
                      ))}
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
    </div>
  );
}
