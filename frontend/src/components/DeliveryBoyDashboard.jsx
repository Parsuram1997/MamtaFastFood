import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Banknote,
  CheckCircle2,
  Clock,
  Eye,
  MapPin,
  Navigation,
  Package,
  Phone,
  QrCode,
  RefreshCw,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function formatDateTime(dt) {
  if (!dt) return '-';
  return new Date(dt).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const STATUS_BADGE = {
  ASSIGNED: 'bg-sky-50 text-sky-700 border border-sky-200',
  ACCEPTED: 'bg-blue-50 text-blue-700 border border-blue-200',
  PICKED_UP: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
  OUT_FOR_DELIVERY: 'bg-amber-50 text-amber-800 border border-amber-200',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  FAILED: 'bg-red-50 text-red-700 border border-red-200',
};

export default function DeliveryBoyDashboard() {
  const { token, user, hasPermission } = useAuth();
  const canUpdateStatus = hasPermission('delivery', 'edit') || hasPermission('delivery', 'manage');

  const [profile, setProfile] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [togglingAvail, setTogglingAvail] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [detailOrder, setDetailOrder] = useState(null);
  const [confirmDeliverTarget, setConfirmDeliverTarget] = useState(null);
  const [collectMethod, setCollectMethod] = useState('CASH');
  const [dynamicUpiQr, setDynamicUpiQr] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  async function loadData(silent = false) {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [meRes, aRes] = await Promise.all([
        fetch('/api/delivery/me', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/delivery/assignments', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (!meRes.ok || !aRes.ok) {
        throw new Error('Could not load your delivery dashboard');
      }
      const [meData, aData] = await Promise.all([meRes.json(), aRes.json()]);
      setProfile(meData);
      setAssignments(Array.isArray(aData) ? aData : []);
    } catch (err) {
      setError(err.message || 'Failed to load deliveries');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    const timer = setInterval(() => loadData(true), 10000);
    return () => clearInterval(timer);
  }, [token]);

  async function toggleAvailability() {
    if (!profile || togglingAvail) return;
    const isCurrentlyAvailable = profile.availability_status === 'AVAILABLE';
    const nextStatus = isCurrentlyAvailable ? 'OFFLINE' : 'AVAILABLE';
    setTogglingAvail(true);
    setActionError('');
    try {
      const res = await fetch('/api/delivery/me/availability', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ availability_status: nextStatus }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || 'Could not update availability');
      }
      setProfile(await res.json());
    } catch (err) {
      setActionError(err.message);
    } finally {
      setTogglingAvail(false);
    }
  }

  useEffect(() => {
    if (!confirmDeliverTarget || collectMethod !== 'UPI') {
      setDynamicUpiQr('');
      return;
    }
    const upiId = profile?.upi_id;
    if (!upiId) {
      setDynamicUpiQr(profile?.upi_qr_url || '');
      return;
    }
    const amountInr = ((confirmDeliverTarget.grand_total_paise || 0) / 100).toFixed(2);
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
      profile?.restaurant_name || 'Restaurant'
    )}&am=${amountInr}&cu=INR&tn=${encodeURIComponent(`Order #${confirmDeliverTarget.order_number || confirmDeliverTarget.order_id}`)}`;
    QRCode.toDataURL(upiUri, { width: 220, margin: 2 })
      .then(setDynamicUpiQr)
      .catch(() => setDynamicUpiQr(profile?.upi_qr_url || ''));
  }, [confirmDeliverTarget, collectMethod, profile?.upi_id, profile?.upi_qr_url, profile?.restaurant_name]);

  async function updateDeliveryStatus(assignmentId, nextStatus, extra = {}) {
    setUpdatingId(assignmentId);
    setActionError('');
    try {
      const res = await fetch(`/api/delivery/assignments/${assignmentId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus, ...extra }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || 'Failed to update status');
      }
      setConfirmDeliverTarget(null);
      setCancelTarget(null);
      setCancelReason('');
      await loadData(true);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setUpdatingId(null);
    }
  }

  const assignedOrders = assignments.filter((a) =>
    ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(a.status)
  );
  const recentDeliveries = assignments.filter((a) => a.status === 'DELIVERED');

  const assignedCount = assignments.filter((a) => ['ASSIGNED', 'ACCEPTED', 'PICKED_UP'].includes(a.status)).length;
  const outForDeliveryCount = assignments.filter((a) => a.status === 'OUT_FOR_DELIVERY').length;
  const deliveredCount = recentDeliveries.length;

  const isAvailable = (profile?.availability_status || 'AVAILABLE') === 'AVAILABLE';
  const displayName = profile?.name || user?.full_name || 'Delivery Partner';

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* 1. Dashboard Header */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white font-extrabold text-lg flex items-center justify-center shrink-0 shadow-sm">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold text-[#1E1410] truncate">
              Welcome, {displayName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 mt-0.5">
              {(profile?.mobile_number || user?.phone) && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  {profile?.mobile_number || user?.phone}
                </span>
              )}
              {(profile?.username || user?.username) && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <User className="w-3.5 h-3.5 text-stone-400" />@{profile?.username || user?.username}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={togglingAvail || !profile}
            onClick={toggleAvailability}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-50 ${
              isAvailable
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                : 'bg-stone-100 text-stone-700 border-stone-200 hover:bg-stone-200'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${isAvailable ? 'bg-emerald-600 animate-pulse' : 'bg-stone-400'}`} />
            {togglingAvail ? 'Updating...' : isAvailable ? 'Available' : 'Offline'}
          </button>

          <button
            type="button"
            onClick={() => loadData()}
            title="Refresh"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}
      {actionError && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
          {actionError}
        </div>
      )}

      {/* 2. Delivery Statistics (3 Compact Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex items-center gap-3.5 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 border border-sky-100 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">New / Assigned Orders</p>
            <p className="text-2xl font-extrabold text-[#1E1410]">{assignedCount}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex items-center gap-3.5 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Out for Delivery</p>
            <p className="text-2xl font-extrabold text-amber-700">{outForDeliveryCount}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex items-center gap-3.5 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Successfully Delivered</p>
            <p className="text-2xl font-extrabold text-emerald-700">{deliveredCount}</p>
          </div>
        </div>
      </div>

      {/* 3. My Assigned Orders */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#1E1410]">
            My Assigned Orders ({assignedOrders.length})
          </h2>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-xs text-stone-500">
            Loading your assigned deliveries...
          </div>
        ) : assignedOrders.length === 0 ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-1.5">
            <Truck className="w-8 h-8 text-emerald-600/50 mx-auto" />
            <p className="text-sm font-bold text-[#1E1410]">No active deliveries assigned</p>
            <p className="text-xs text-stone-500">New orders assigned to you will appear here automatically.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {assignedOrders.map((a) => {
              const isOut = a.status === 'OUT_FOR_DELIVERY';
              const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.delivery_address || '')}`;
              return (
                <div key={a.id} className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-extrabold text-sm text-[#1E1410]">
                          #{a.order_number || a.order_id}
                        </p>
                        <p className="text-[11px] text-stone-400 flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          {formatDateTime(a.order_created_at || a.assigned_at)}
                        </p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${STATUS_BADGE[a.status] || 'bg-stone-100 text-stone-700'}`}>
                        {a.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="rounded-xl bg-stone-50 border border-stone-100 p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#1E1410]">{a.customer_name || 'Customer'}</span>
                        <span className="font-extrabold text-emerald-700 text-sm">
                          {formatINR(a.grand_total_paise)}
                        </span>
                      </div>
                      {a.customer_mobile && (
                        <p className="text-stone-600 flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{a.customer_mobile}</span>
                        </p>
                      )}
                      <p className="text-stone-600 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          {a.delivery_address || 'Address not provided'}
                          {a.delivery_landmark ? ` (${a.delivery_landmark})` : ''}
                        </span>
                      </p>
                      <p className="text-[11px] text-stone-500 pt-1 border-t border-stone-200/70">
                        Payment: <strong>{a.payment_method || 'CASH'}</strong> ({a.payment_status || 'PENDING'})
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailOrder(a)}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Details
                      </button>
                      <a
                        href={a.customer_mobile ? `tel:${a.customer_mobile}` : '#'}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 text-xs font-semibold text-emerald-800"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call
                      </a>
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700"
                      >
                        <Navigation className="w-3.5 h-3.5 text-emerald-600" />
                        Navigate
                      </a>
                    </div>

                    {canUpdateStatus && (
                      <div className="flex gap-2">
                        {!isOut ? (
                          <button
                            type="button"
                            disabled={updatingId === a.id}
                            onClick={() => updateDeliveryStatus(a.id, 'OUT_FOR_DELIVERY')}
                            className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition"
                          >
                            <Truck className="w-4 h-4" />
                            {updatingId === a.id ? 'Updating...' : 'Out for Delivery'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={updatingId === a.id}
                            onClick={() => {
                              setCollectMethod(a.payment_method === 'UPI' ? 'UPI' : 'CASH');
                              setConfirmDeliverTarget(a);
                            }}
                            className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Mark Delivered
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={updatingId === a.id}
                          onClick={() => {
                            setCancelReason('');
                            setCancelTarget(a);
                          }}
                          className="px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-700 text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer transition"
                        >
                          <XCircle className="w-4 h-4" />
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. My Recent Deliveries */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-xs space-y-3">
        <h2 className="text-base font-bold text-[#1E1410]">
          My Recent Deliveries ({recentDeliveries.length})
        </h2>

        {recentDeliveries.length === 0 ? (
          <p className="text-xs text-stone-500 py-4 text-center">No completed deliveries yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead className="text-[11px] uppercase text-stone-400 border-b border-stone-100">
                <tr>
                  <th className="text-left py-2.5 pr-4">Order ID</th>
                  <th className="text-left py-2.5 pr-4">Customer</th>
                  <th className="text-left py-2.5 pr-4">Delivery Date</th>
                  <th className="text-left py-2.5 pr-4">Amount</th>
                  <th className="text-right py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {recentDeliveries.slice(0, 15).map((a) => (
                  <tr key={a.id} className="hover:bg-stone-50/70">
                    <td className="py-2.5 pr-4 font-mono font-bold text-[#1E1410]">
                      #{a.order_number || a.order_id}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-stone-700">{a.customer_name || '-'}</td>
                    <td className="py-2.5 pr-4 text-stone-500">{formatDateTime(a.delivered_at || a.assigned_at)}</td>
                    <td className="py-2.5 pr-4 font-bold text-[#1E1410]">{formatINR(a.grand_total_paise)}</td>
                    <td className="py-2.5 text-right">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        DELIVERED
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Order Details Modal */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#1E1410]">
                Order #{detailOrder.order_number || detailOrder.order_id}
              </h3>
              <button type="button" onClick={() => setDetailOrder(null)} className="text-stone-400 hover:text-stone-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs space-y-1.5 text-stone-600 bg-stone-50 rounded-xl p-3 border border-stone-100">
              <p><strong>Customer:</strong> {detailOrder.customer_name}</p>
              <p><strong>Mobile:</strong> {detailOrder.customer_mobile || '-'}</p>
              <p><strong>Address:</strong> {detailOrder.delivery_address || '-'}</p>
              <p><strong>Payment:</strong> {detailOrder.payment_method} ({detailOrder.payment_status})</p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#1E1410]">Items</p>
              <div className="divide-y divide-stone-100 border border-stone-100 rounded-xl px-3">
                {(detailOrder.items || []).map((it, idx) => (
                  <div key={idx} className="py-2 flex items-center justify-between text-xs">
                    <span>
                      {it.quantity} × {it.product_name}
                      {it.variant_name ? ` (${it.variant_name})` : ''}
                    </span>
                    <span className="font-bold">{formatINR(it.total_price_paise)}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1 text-sm font-extrabold text-[#1E1410]">
                <span>Total Amount</span>
                <span className="text-emerald-700">{formatINR(detailOrder.grand_total_paise)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDetailOrder(null)}
              className="w-full py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Confirm Delivery Modal (with Cash / Online UPI QR Payment Collection) */}
      {confirmDeliverTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1E1410]">Confirm Delivery</h3>
                <p className="text-xs text-stone-500">
                  Order <strong>#{confirmDeliverTarget.order_number}</strong> · <strong>{formatINR(confirmDeliverTarget.grand_total_paise)}</strong>
                </p>
              </div>
            </div>

            {confirmDeliverTarget.payment_status !== 'PAID' ? (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-stone-700">How did the customer pay?</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCollectMethod('CASH')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      collectMethod === 'CASH'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollectMethod('UPI')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      collectMethod === 'UPI'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">UPI QR</span>
                  </button>
                </div>

                {collectMethod === 'UPI' && (
                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-center space-y-2">
                    {dynamicUpiQr ? (
                      <img src={dynamicUpiQr} alt="UPI Payment QR" className="w-44 h-44 mx-auto rounded-lg border border-stone-200 bg-white p-1" />
                    ) : (
                      <p className="text-xs text-amber-700 py-4">UPI ID not configured in Restaurant Settings.</p>
                    )}
                    <p className="text-xs font-bold text-[#1E1410]">
                      Scan to Pay {formatINR(confirmDeliverTarget.grand_total_paise)}
                    </p>
                    {profile?.upi_id && (
                      <p className="text-[11px] font-mono text-stone-500">UPI: {profile.upi_id}</p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">
                Payment already PAID ({confirmDeliverTarget.payment_method}).
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={updatingId === confirmDeliverTarget.id}
                onClick={() => setConfirmDeliverTarget(null)}
                className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={updatingId === confirmDeliverTarget.id}
                onClick={() =>
                  updateDeliveryStatus(confirmDeliverTarget.id, 'DELIVERED', {
                    collected_payment_method: confirmDeliverTarget.payment_status !== 'PAID' ? collectMethod : undefined,
                  })
                }
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {updatingId === confirmDeliverTarget.id ? 'Saving...' : 'Confirm Delivered'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Delivery Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1E1410]">Cancel Delivery?</h3>
                <p className="text-xs text-stone-500">Order #{cancelTarget.order_number}</p>
              </div>
            </div>
            <input
              type="text"
              placeholder="Reason (e.g. Customer unavailable / cancelled)"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={updatingId === cancelTarget.id}
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                disabled={updatingId === cancelTarget.id}
                onClick={() =>
                  updateDeliveryStatus(cancelTarget.id, 'CANCELLED', {
                    failure_reason: cancelReason.trim() || 'Cancelled by delivery partner',
                  })
                }
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {updatingId === cancelTarget.id ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
