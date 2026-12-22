import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  ShoppingBag,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const KITCHEN_STATUSES = ['NEW', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'];

function getOrderTypeLabel(o) {
  if (o.source === 'DINE_IN' || o.fulfillment_type === 'DINE_IN') return 'Dine-in';
  if (o.fulfillment_type === 'PICKUP') return 'Takeaway';
  return 'Delivery';
}

function getOrderTypeBadge(type) {
  if (type === 'Dine-in') return 'bg-purple-100 text-purple-800 border-purple-200';
  if (type === 'Takeaway') return 'bg-sky-100 text-sky-800 border-sky-200';
  return 'bg-orange-100 text-[#EA580C] border-orange-200';
}

function getKitchenStage(status) {
  if (status === 'NEW' || status === 'ACCEPTED') return 'PENDING';
  if (status === 'PREPARING') return 'PREPARING';
  if (status === 'READY_FOR_PICKUP') return 'READY';
  return status;
}

function formatTime(dt) {
  if (!dt) return '-';
  return new Date(dt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function playKitchenBell() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch {
    // ignore audio block
  }
}

export default function KitchenPage() {
  const { token, hasPermission } = useAuth();
  const canEditKitchen = hasPermission('kitchen', 'edit') || hasPermission('orders', 'edit');

  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState(null);
  const [actionErrors, setActionErrors] = useState({});
  const [soundOn, setSoundOn] = useState(true);
  const prevPendingRef = useRef(0);

  async function fetchKitchenOrders(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/orders', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || 'Failed to load kitchen orders');
      }
      const data = await res.json();
      const uniqueMap = new Map();
      for (const o of Array.isArray(data) ? data : []) {
        if (KITCHEN_STATUSES.includes(o.status) && !uniqueMap.has(o.id)) {
          uniqueMap.set(o.id, o);
        }
      }
      const list = Array.from(uniqueMap.values());
      const pendingCnt = list.filter((o) => o.status === 'NEW' || o.status === 'ACCEPTED').length;
      if (soundOn && prevPendingRef.current > 0 && pendingCnt > prevPendingRef.current) {
        playKitchenBell();
      }
      prevPendingRef.current = pendingCnt;
      setOrders(list);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load kitchen queue');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    fetchKitchenOrders();

    // Real-time SSE sync + 5s polling fallback
    const es = new EventSource('/api/orders/stream');
    const onEvent = () => fetchKitchenOrders(true);
    es.addEventListener('new_order', onEvent);
    es.addEventListener('order_updated', onEvent);

    const timer = setInterval(() => fetchKitchenOrders(true), 5000);
    return () => {
      es.close();
      clearInterval(timer);
    };
  }, [token]);

  async function updateKitchenStatus(orderId, nextStatus) {
    if (updatingId === orderId) return;
    setUpdatingId(orderId);
    setActionErrors((prev) => ({ ...prev, [orderId]: '' }));
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || 'Failed to update kitchen status');
      }
      await fetchKitchenOrders(true);
    } catch (err) {
      setActionErrors((prev) => ({ ...prev, [orderId]: err.message }));
    } finally {
      setUpdatingId(null);
    }
  }

  const pendingOrders = orders.filter((o) => o.status === 'NEW' || o.status === 'ACCEPTED');
  const preparingOrders = orders.filter((o) => o.status === 'PREPARING');
  const readyOrders = orders.filter((o) => o.status === 'READY_FOR_PICKUP');

  const filteredOrders = orders.filter((o) => {
    if (filter === 'PENDING') return o.status === 'NEW' || o.status === 'ACCEPTED';
    if (filter === 'PREPARING') return o.status === 'PREPARING';
    if (filter === 'READY') return o.status === 'READY_FOR_PICKUP';
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shadow-sm shrink-0">
            <ChefHat className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Kitchen Display</h1>
            <p className="text-xs text-stone-500">Live preparation queue · Pending → Preparing → Ready</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
            Live Sync: ON
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </span>
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
              soundOn ? 'bg-orange-50 text-[#EA580C] border-orange-200' : 'bg-white text-stone-600 border-stone-200'
            }`}
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundOn ? 'Sound On' : 'Sound Off'}
          </button>
        </div>
      </div>

      {/* 3 Live Kitchen Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-amber-50/80 to-white rounded-2xl border border-amber-200 p-4 flex items-center gap-3.5 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-amber-800">Pending Orders</p>
            <p className="text-2xl font-extrabold text-[#1E1410]">{pendingOrders.length}</p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-orange-50/80 to-white rounded-2xl border border-orange-200 p-4 flex items-center gap-3.5 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#EA580C]">Preparing Orders</p>
            <p className="text-2xl font-extrabold text-[#EA580C]">{preparingOrders.length}</p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-emerald-50/80 to-white rounded-2xl border border-emerald-200 p-4 flex items-center gap-3.5 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-emerald-700">Ready Orders</p>
            <p className="text-2xl font-extrabold text-emerald-700">{readyOrders.length}</p>
          </div>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { key: 'PENDING', label: `Pending (${pendingOrders.length})` },
          { key: 'PREPARING', label: `Preparing (${preparingOrders.length})` },
          { key: 'READY', label: `Ready (${readyOrders.length})` },
          { key: 'ALL', label: `All (${orders.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`w-full px-4 py-2 rounded-full text-xs font-semibold border cursor-pointer transition text-center ${
              filter === t.key
                ? 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs'
                : 'bg-white text-stone-600 border-stone-200 hover:bg-orange-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Kitchen Order Cards */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center text-xs text-stone-500">
          Loading kitchen orders...
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-2">
          <ChefHat className="w-9 h-9 text-orange-300 mx-auto" />
          <p className="text-sm font-bold text-[#1E1410]">Kitchen queue is clear</p>
          <p className="text-xs text-stone-500">Confirmed orders will appear here automatically in real time.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredOrders.map((o) => {
            const stage = getKitchenStage(o.status);
            const orderType = getOrderTypeLabel(o);
            const isDineIn = orderType === 'Dine-in';
            const cardBorder =
              stage === 'PENDING'
                ? 'border-amber-200'
                : stage === 'PREPARING'
                  ? 'border-orange-200'
                  : 'border-emerald-200';
            const headerBg =
              stage === 'PENDING'
                ? 'from-amber-500 to-orange-500'
                : stage === 'PREPARING'
                  ? 'from-[#EA580C] to-[#DC2626]'
                  : 'from-emerald-600 to-teal-600';
            const stagePill =
              stage === 'PENDING'
                ? 'bg-amber-300 text-amber-950'
                : stage === 'PREPARING'
                  ? 'bg-white text-[#EA580C]'
                  : 'bg-emerald-200 text-emerald-950';

            return (
              <div
                key={o.id}
                className={`bg-white rounded-2xl border ${cardBorder} shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col justify-between`}
              >
                {/* Gradient Card Header */}
                <div className={`bg-gradient-to-r ${headerBg} px-4 py-3 text-white flex items-center justify-between gap-2`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0">
                      <ChefHat className="w-4 h-4 text-white" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-mono font-extrabold text-sm leading-tight truncate">#{o.order_number}</p>
                      <p className="text-[11px] text-white/85 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" /> {formatTime(o.created_at)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/20 text-white backdrop-blur-xs">
                      {orderType}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${stagePill}`}>
                      {stage}
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between bg-gradient-to-b from-white to-orange-50/20">
                  <div className="space-y-3">
                    {/* Table Number if Dine-in */}
                    {isDineIn && o.delivery_address && (
                      <div className="px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-xs font-bold text-purple-900 flex items-center gap-2">
                        <UtensilsCrossed className="w-4 h-4 text-purple-700 shrink-0" />
                        <span>{o.delivery_address}</span>
                      </div>
                    )}

                    {/* Items List with Thumbnails */}
                    <div className="rounded-xl bg-white border border-stone-200/80 divide-y divide-stone-100 px-3 shadow-2xs">
                      {(o.items || []).map((it, idx) => (
                        <div key={idx} className="py-2.5 flex items-center justify-between gap-2.5 text-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {it.product_image_url ? (
                              <img
                                src={it.product_image_url}
                                alt={it.product_name}
                                className="w-10 h-10 rounded-xl object-cover border border-orange-100 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center shrink-0">
                                <UtensilsCrossed className="w-4 h-4 text-[#EA580C]" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-[#1E1410] truncate">{it.product_name}</p>
                              {it.variant_name && (
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-stone-100 text-[10px] font-semibold text-stone-600">
                                  {it.variant_name}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-orange-100 to-amber-100 text-[#EA580C] font-extrabold text-xs shrink-0 border border-orange-200">
                            × {it.quantity}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Special Instructions */}
                    {o.notes && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Special Instructions</p>
                        <p className="mt-0.5 font-medium">{o.notes}</p>
                      </div>
                    )}

                    {actionErrors[o.id] && (
                      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                        {actionErrors[o.id]}
                      </p>
                    )}
                  </div>

                  {/* Kitchen Workflow Action */}
                  <div className="pt-2 border-t border-stone-200/70">
                    {stage === 'PENDING' && canEditKitchen && (
                      <button
                        type="button"
                        disabled={updatingId === o.id}
                        onClick={() => updateKitchenStatus(o.id, 'PREPARING')}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#DC2626] hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer transition"
                      >
                        <Flame className="w-4 h-4" />
                        {updatingId === o.id ? 'Updating...' : 'Accept / Start Preparing'}
                      </button>
                    )}
                    {stage === 'PREPARING' && canEditKitchen && (
                      <button
                        type="button"
                        disabled={updatingId === o.id}
                        onClick={() => updateKitchenStatus(o.id, 'READY_FOR_PICKUP')}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer transition"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {updatingId === o.id ? 'Updating...' : 'Mark as Ready'}
                      </button>
                    )}
                    {stage === 'READY' && (
                      <div className="w-full py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5">
                        <ShoppingBag className="w-4 h-4" />
                        Ready for Pickup / Dispatch
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
