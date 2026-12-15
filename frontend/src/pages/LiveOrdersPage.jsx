import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toFixed(2).replace(/\.00$/, '')}`;
}

const STATUSES = [
  'ALL',
  'NEW',
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'REJECTED',
];

const NEXT_ACTIONS = {
  NEW: [
    { label: 'Accept', status: 'ACCEPTED', cls: 'bg-blue-600 text-white' },
    { label: 'Reject', status: 'REJECTED', cls: 'bg-red-100 text-red-700' },
  ],
  ACCEPTED: [{ label: 'Start Preparing', status: 'PREPARING', cls: 'bg-amber-600 text-white' }],
  PREPARING: [
    { label: 'Ready for Pickup', status: 'READY_FOR_PICKUP', cls: 'bg-purple-600 text-white' },
    { label: 'Out for Delivery', status: 'OUT_FOR_DELIVERY', cls: 'bg-indigo-600 text-white' },
  ],
  READY_FOR_PICKUP: [{ label: 'Mark Picked Up', status: 'PICKED_UP', cls: 'bg-emerald-600 text-white' }],
  OUT_FOR_DELIVERY: [{ label: 'Mark Delivered', status: 'DELIVERED', cls: 'bg-emerald-600 text-white' }],
};

function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // ignore audio errors if blocked by browser
  }
}

export default function LiveOrdersPage() {
  const { token } = useAuth();
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  async function fetchOrders() {
    setLoading(true);
    try {
      const qs = statusFilter !== 'ALL' ? `?status=${statusFilter}` : '';
      const res = await fetch(`/api/orders${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setOrders(await res.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchOrders();
  }, [token, statusFilter]);

  useEffect(() => {
    const es = new EventSource('/api/orders/stream');
    es.addEventListener('new_order', (e) => {
      const newOrder = JSON.parse(e.data);
      if (soundRef.current) playChime();
      setOrders((prev) => [newOrder, ...prev.filter((o) => o.id !== newOrder.id)]);
    });
    es.addEventListener('order_updated', (e) => {
      const updated = JSON.parse(e.data);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    });
    return () => es.close();
  }, []);

  async function updateStatus(orderId, newStatus) {
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) {
      const updated = await res.json();
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E1410]">Live WhatsApp Orders</h1>
          <p className="text-xs text-stone-500">
            Real-time orders from AiSensy WhatsApp Flows
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
              soundEnabled
                ? 'bg-orange-50 border-orange-200 text-[#EA580C]'
                : 'bg-white border-stone-200 text-stone-500'
            }`}
          >
            {soundEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            {soundEnabled ? 'Sound On' : 'Sound Off'}
          </button>
          <button
            onClick={fetchOrders}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-orange-200 text-xs font-semibold text-stone-700 hover:bg-orange-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {STATUSES.map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              statusFilter === st
                ? 'bg-[#EA580C] text-white'
                : 'bg-white border border-orange-200 text-stone-700 hover:bg-orange-50'
            }`}
          >
            {st.replaceAll('_', ' ')}
          </button>
        ))}
      </div>

      {/* Orders List */}
      {orders.length === 0 ? (
        <div className="bg-white rounded-xl border border-orange-100 p-10 text-center text-stone-500 text-sm">
          No orders found for this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {orders.map((order) => (
            <div
              key={order.id}
              className={`bg-white rounded-xl border p-3.5 shadow-sm space-y-2.5 ${
                order.status === 'NEW' ? 'border-[#EA580C] ring-1 ring-orange-200' : 'border-orange-100'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-sm text-[#1E1410]">{order.order_number}</span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      <MessageCircle className="w-2.5 h-2.5" /> {order.source}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500">
                    {new Date(order.created_at).toLocaleString('en-IN')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-[#EA580C]">
                  {order.status.replaceAll('_', ' ')}
                </span>
              </div>

              <div className="text-[11px] text-stone-700 space-y-0.5 bg-orange-50/50 rounded-lg p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-xs text-[#1E1410]">{order.customer_name}</span>
                  <span className="font-semibold text-[#EA580C]">{order.fulfillment_type}</span>
                </div>
                <p className="inline-flex items-center gap-1 text-stone-600">
                  <Phone className="w-3 h-3" /> {order.whatsapp_number}
                </p>
                {order.delivery_address && (
                  <p className="inline-flex items-start gap-1 text-stone-600">
                    <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                    <span>
                      {order.delivery_address}
                      {order.delivery_landmark ? ` (Near ${order.delivery_landmark})` : ''}
                    </span>
                  </p>
                )}
              </div>

              <div className="space-y-1 text-xs">
                {order.items.map((item) => (
                  <div key={item.id} className="flex justify-between text-stone-700">
                    <span>
                      {item.quantity}x {item.product_name}
                      {item.variant_name ? ` (${item.variant_name})` : ''}
                    </span>
                    <span className="font-medium">{formatINR(item.total_price_paise)}</span>
                  </div>
                ))}
                <div className="border-t border-stone-100 pt-1.5 mt-1 text-[11px] text-stone-500 flex justify-between">
                  <span>Sub: {formatINR(order.subtotal_paise)} • Del: {formatINR(order.delivery_charge_paise)}</span>
                  <span>{order.payment_method} ({order.payment_status})</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-[#1E1410]">
                  <span>Total</span>
                  <span>{formatINR(order.grand_total_paise)}</span>
                </div>
              </div>

              {NEXT_ACTIONS[order.status] && (
                <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-stone-100">
                  {NEXT_ACTIONS[order.status].map((act) => (
                    <button
                      key={act.status}
                      onClick={() => updateStatus(order.id, act.status)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${act.cls}`}
                    >
                      <CheckCircle2 className="w-3 h-3" /> {act.label}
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
