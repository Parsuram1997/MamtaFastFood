import {
  Calendar,
  Check,
  CreditCard,
  Eye,
  Globe,
  MapPin,
  Phone,
  Store,
  Truck,
  User,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import WhatsAppIcon from './WhatsAppIcon';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

const STATUS_STYLE = {
  NEW: 'bg-yellow-300 text-amber-950',
  ACCEPTED: 'bg-sky-100 text-sky-900',
  PREPARING: 'bg-amber-100 text-amber-900',
  READY_FOR_PICKUP: 'bg-purple-100 text-purple-900',
  PICKED_UP: 'bg-indigo-100 text-indigo-900',
  OUT_FOR_DELIVERY: 'bg-blue-100 text-blue-900',
  DELIVERED: 'bg-emerald-100 text-emerald-900',
  CANCELLED: 'bg-stone-200 text-stone-800',
  REJECTED: 'bg-red-100 text-red-900',
};

const PAYMENT_STYLE = {
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
};

export default function OrderCard({
  order,
  onStatusChange,
  onRequestReject,
  onViewDetails,
  onAssignDelivery,
  assignedStaffName,
  showAssignButton = false,
  updatingId,
  actionError,
}) {
  const o = order;
  const phone = o.whatsapp_number || o.customer_phone || '';
  const items = o.items || [];

  // Calculate subtotal from actual items if available, fallback to order.subtotal_paise
  const computedItemsSubtotal = items.reduce(
    (sum, it) => sum + (it.total_price_paise ?? it.line_total_paise ?? (it.unit_price_paise || 0) * (it.quantity || 1)),
    0
  );
  const subtotalPaise = items.length > 0 ? computedItemsSubtotal : (o.subtotal_paise || 0);
  const deliveryPaise = o.delivery_charge_paise || 0;
  const grandTotalPaise = o.grand_total_paise ?? o.total_paise ?? subtotalPaise + deliveryPaise;
  const otherChargesPaise = Math.max(0, grandTotalPaise - (subtotalPaise + deliveryPaise));

  const isUpdating = updatingId === o.id;
  const isPickup = o.fulfillment_type === 'PICKUP';
  const isDineIn = o.source === 'DINE_IN' || o.fulfillment_type === 'DINE_IN';

  return (
    <div className="bg-white rounded-2xl border border-orange-100 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col justify-between">
      <div>
        {/* GRADIENT CARD HEADER */}
        <div className="bg-gradient-to-r from-[#EA580C] via-[#DC2626] to-[#B91C1C] px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/uploads/branding/logo_6ba9ba1d.png"
              alt="Logo"
              className="w-9 h-9 rounded-full object-cover bg-white ring-2 ring-amber-300/70 shrink-0"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
            <div className="min-w-0">
              <p className="font-bold text-sm tracking-tight truncate">Order #{o.order_number}</p>
              <p className="text-[11px] text-orange-100 flex items-center gap-1">
                <Calendar className="w-3 h-3 shrink-0" />
                {o.created_at
                  ? new Date(o.created_at).toLocaleString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '-'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isDineIn ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-[#EA580C] text-[10px] font-bold shadow-2xs">
                <UtensilsCrossed className="w-3 h-3" />
                Dine-In
              </span>
            ) : o.source === 'WEB' ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-blue-700 text-[10px] font-bold shadow-2xs">
                <Globe className="w-3 h-3" />
                Website Order
              </span>
            ) : o.source === 'WALKIN' ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-stone-700 text-[10px] font-bold shadow-2xs">
                <Store className="w-3 h-3" />
                Walk-in
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-emerald-700 text-[10px] font-bold shadow-2xs">
                <WhatsAppIcon className="w-3 h-3" />
                WhatsApp
              </span>
            )}
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase shadow-2xs ${STATUS_STYLE[o.status] || 'bg-stone-100 text-stone-800'}`}>
              {o.status.replace(/_/g, ' ')}
            </span>
          </div>
        </div>

        {/* BODY */}
        <div className="p-4 space-y-3">
          {/* CUSTOMER SECTION */}
          <div className="rounded-xl bg-orange-50/70 border border-orange-100 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="font-bold text-xs text-[#1E1410] flex items-center gap-1.5 truncate">
                <User className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                <span className="truncate">{o.customer_name || 'Walk-in'}</span>
              </p>
              <a
                href={phone ? `tel:${phone}` : undefined}
                className="text-xs text-stone-700 hover:text-emerald-700 font-medium flex items-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{phone || '-'}</span>
              </a>
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${isDineIn ? 'bg-amber-100 text-amber-800' : isPickup ? 'bg-purple-100 text-purple-700' : 'bg-orange-100 text-[#EA580C]'}`}>
                {isDineIn ? 'Dine-In' : isPickup ? 'Pickup' : 'Delivery'}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-orange-200 text-[#1E1410] text-[11px] font-semibold max-w-[170px] truncate" title={o.delivery_address || 'Counter / Pickup'}>
                <MapPin className="w-3 h-3 text-[#EA580C] shrink-0" />
                <span className="truncate">{o.delivery_address || 'Counter / Pickup'}</span>
              </span>
            </div>
          </div>

          {/* ORDER ITEMS */}
          <div className="space-y-2">
            {items.map((it, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3 p-2 rounded-xl bg-stone-50/80 border border-stone-100">
                <div className="flex items-center gap-3 min-w-0">
                  {it.product_image_url ? (
                    <img
                      src={it.product_image_url}
                      alt={it.product_name}
                      className="w-12 h-12 rounded-xl object-cover border border-stone-200 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-orange-100/70 text-[#EA580C] flex items-center justify-center shrink-0">
                      <UtensilsCrossed className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-xs text-[#1E1410] truncate">
                      {it.product_name}
                      {it.variant_name ? <span className="font-normal text-stone-500"> ({it.variant_name})</span> : null}
                    </p>
                    <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-stone-200/70 text-[10px] font-semibold text-stone-700">
                      Qty: {it.quantity}
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-orange-50 text-[#B91C1C] font-bold text-xs shrink-0">
                  {formatINR(it.total_price_paise ?? it.line_total_paise ?? (it.unit_price_paise || 0) * (it.quantity || 1))}
                </span>
              </div>
            ))}
          </div>

          {/* PAYMENT & BREAKDOWN SUMMARY */}
          <div className="rounded-xl bg-stone-50/70 border border-stone-100 px-3 py-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-[11px] text-stone-500">
              <span>Items Subtotal</span>
              <span>{formatINR(subtotalPaise)}</span>
            </div>
            {deliveryPaise > 0 && (
              <div className="flex items-center justify-between text-[11px] text-stone-500">
                <span>Delivery Charges</span>
                <span>{formatINR(deliveryPaise)}</span>
              </div>
            )}
            {otherChargesPaise > 0 && (
              <div className="flex items-center justify-between text-[11px] text-stone-500">
                <span>Other Charges</span>
                <span>{formatINR(otherChargesPaise)}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-stone-200">
              <div className="flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#EA580C]" />
                <span className="text-stone-600">Payment:</span>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${PAYMENT_STYLE[o.payment_status] || PAYMENT_STYLE.PENDING}`}>
                  {o.payment_method || 'CASH'} ({o.payment_status || 'PENDING'})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#DC2626]" />
                <span className="text-stone-600 font-semibold">Total:</span>
                <span className="px-2 py-0.5 rounded-lg bg-red-50 text-[#B91C1C] font-extrabold text-sm">
                  {formatINR(grandTotalPaise)}
                </span>
              </div>
            </div>
          </div>

          {actionError && (
            <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 px-2.5 py-1.5 rounded-lg">
              {actionError}
            </p>
          )}
        </div>
      </div>

      {/* ACTION BUTTONS */}
      <div className="px-4 pb-4 pt-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {o.status === 'NEW' && (
            <>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onStatusChange(o.id, 'ACCEPTED')}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {isUpdating ? 'Accepting...' : 'Accept'}
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onRequestReject(o)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Reject
              </button>
            </>
          )}
          {o.status === 'ACCEPTED' && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => onStatusChange(o.id, 'PREPARING')}
              className="px-3.5 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {isUpdating ? 'Updating...' : 'Start Preparing'}
            </button>
          )}
          {o.status === 'PREPARING' && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => onStatusChange(o.id, 'READY_FOR_PICKUP')}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {isUpdating ? 'Updating...' : 'Mark Ready'}
            </button>
          )}
          {showAssignButton &&
            ['ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(o.status) &&
            o.fulfillment_type !== 'PICKUP' &&
            o.source !== 'DINE_IN' &&
            onAssignDelivery && (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onAssignDelivery(o, false)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-50 ${
                  assignedStaffName
                    ? 'border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100'
                    : 'border-orange-300 bg-orange-50 text-[#EA580C] hover:bg-orange-100'
                }`}
              >
                <Truck className="w-3.5 h-3.5" />
                {assignedStaffName ? `Boy: ${assignedStaffName}` : 'Assign Order'}
              </button>
            )}
          {o.status === 'READY_FOR_PICKUP' && (
            <>
              {(o.fulfillment_type === 'PICKUP' || o.source === 'DINE_IN') ? (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onStatusChange(o.id, 'PICKED_UP')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  Mark Picked Up
                </button>
              ) : !assignedStaffName ? (
                onAssignDelivery && (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => onAssignDelivery(o, false)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    Assign Order
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onStatusChange(o.id, 'OUT_FOR_DELIVERY')}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  Out for Delivery
                </button>
              )}
            </>
          )}
          {o.status === 'OUT_FOR_DELIVERY' && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => onStatusChange(o.id, 'DELIVERED')}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {isUpdating ? 'Updating...' : 'Mark Delivered'}
            </button>
          )}
          {['DELIVERED', 'PICKED_UP', 'CANCELLED', 'REJECTED'].includes(o.status) && (
            <button
              type="button"
              onClick={() => onViewDetails(o)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              View Details
            </button>
          )}
        </div>

        <a
          href={`https://wa.me/${phone.replace(/\D/g, '')}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-xs font-bold text-[#1E1410]"
        >
          <WhatsAppIcon className="w-4 h-4" />
          Message
        </a>
      </div>
    </div>
  );
}
