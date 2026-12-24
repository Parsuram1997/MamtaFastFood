import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Banknote,
  CheckCircle2,
  Clock,
  MapPin,
  Minus,
  Phone,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Store,
  Truck,
  User,
  X,
} from 'lucide-react';
import WhatsAppIcon from '../components/WhatsAppIcon';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function getDiscountedPaise(pricePaise, discountPercent) {
  const pct = Number(discountPercent || 0);
  if (pct <= 0) return pricePaise;
  return Math.max(0, Math.round((pricePaise * (100 - Math.min(pct, 90))) / 100));
}

function renderBoldText(text) {
  if (!text) return null;
  return String(text)
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, idx) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={idx} className="font-bold text-[#1E1410]">
          {part.slice(2, -2)}
        </strong>
      ) : (
        <span key={idx}>{part}</span>
      )
    );
}

function getEffectiveDiscount(product, variant) {
  const vPct = Number(variant?.discount_percent || 0);
  if (vPct > 0) return vPct;
  return Number(product?.discount_percent || 0);
}

export default function PublicStorePage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const tableNumber = searchParams.get('table');
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeCat, setActiveCat] = useState('ALL');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [selectedVariants, setSelectedVariants] = useState({});
  const [showCart, setShowCart] = useState(false);

  // Checkout state
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [orderType, setOrderType] = useState(tableNumber ? 'DINE_IN' : 'DELIVERY');
  const [guestsCount, setGuestsCount] = useState(1);
  const [zoneId, setZoneId] = useState('');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [placing, setPlacing] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [trackedOrder, setTrackedOrder] = useState(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelMsg, setCancelMsg] = useState('');

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/public/${slug}/store`);
        if (!res.ok) throw new Error('Restaurant not found');
        setStore(await res.json());

        const savedOrderNum = localStorage.getItem(`last_order_${slug}`);
        if (savedOrderNum) {
          const oRes = await fetch(`/api/public/${slug}/orders/${savedOrderNum}`);
          if (oRes.ok) {
            const ordData = await oRes.json();
            if (['DELIVERED', 'PICKED_UP', 'COMPLETED'].includes(ordData.status)) {
              localStorage.removeItem(`last_order_${slug}`);
            } else {
              setTrackedOrder(ordData);
            }
          } else {
            localStorage.removeItem(`last_order_${slug}`);
          }
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [slug]);

  // Auto-refresh storefront (open/closed status, menu, zones) every 15s and on tab focus
  useEffect(() => {
    let cancelled = false;
    async function refreshStore() {
      try {
        const res = await fetch(`/api/public/${slug}/store`);
        if (res.ok && !cancelled) {
          setStore(await res.json());
        }
      } catch {
        // ignore transient network errors
      }
    }
    const timer = setInterval(refreshStore, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshStore();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [slug]);

  // Auto-refresh tracked order status every 5s while order is active, and auto-dismiss when picked up/delivered
  useEffect(() => {
    const orderNum = trackedOrder?.order_number;
    const status = trackedOrder?.status;
    if (!orderNum) return;

    if (['DELIVERED', 'PICKED_UP', 'COMPLETED'].includes(status)) {
      localStorage.removeItem(`last_order_${slug}`);
      const hideTimer = setTimeout(() => setTrackedOrder(null), 2000);
      return () => clearTimeout(hideTimer);
    }

    if (['REJECTED', 'CANCELLED'].includes(status)) {
      return;
    }

    let cancelled = false;
    async function refreshStatus() {
      try {
        const res = await fetch(`/api/public/${slug}/orders/${orderNum}`);
        if (res.ok && !cancelled) {
          const fresh = await res.json();
          setTrackedOrder((prev) =>
            prev &&
            prev.status === fresh.status &&
            prev.total_paise === fresh.total_paise &&
            prev.delivery_boy_name === fresh.delivery_boy_name
              ? prev
              : fresh
          );
        }
      } catch {
        // ignore transient network errors during polling
      }
    }

    const timer = setInterval(refreshStatus, 5000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshStatus();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [slug, trackedOrder?.order_number, trackedOrder?.status]);

  function addToCart(product, variant = null) {
    const rawPrice = variant ? variant.price_paise : product.price_paise;
    const unitPrice = getDiscountedPaise(rawPrice, getEffectiveDiscount(product, variant));
    const key = `${product.id}:${variant?.id || 'base'}`;
    setCart((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) => (i.key === key ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [
        ...prev,
        {
          key,
          product_id: product.id,
          variant_id: variant?.id || null,
          name: variant ? `${product.name} (${variant.variant_name})` : product.name,
          description: product.description || '',
          image_url: product.image_url || null,
          unit_price_paise: unitPrice,
          quantity: 1,
        },
      ];
    });
  }

  function updateQty(key, delta) {
    setCart((prev) =>
      prev
        .map((i) => (i.key === key ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  }

  const zones = store?.delivery_zones || [];
  const selectedZone = zones.find((z) => String(z.id) === String(zoneId));
  const subtotalPaise = cart.reduce((s, i) => s + i.unit_price_paise * i.quantity, 0);
  const minOrderPaise = orderType === 'DELIVERY' ? store?.restaurant?.min_order_paise || 0 : 0;
  const freeAbovePaise = store?.restaurant?.free_delivery_above_paise || 0;
  const belowMinOrder = orderType === 'DELIVERY' && minOrderPaise > 0 && subtotalPaise < minOrderPaise;
  const rawDeliveryFee =
    orderType === 'DELIVERY'
      ? selectedZone
        ? selectedZone.delivery_charge_paise
        : store?.restaurant?.delivery_charge_paise || 0
      : 0;
  const deliveryFee = orderType === 'DELIVERY' && freeAbovePaise > 0 && subtotalPaise >= freeAbovePaise ? 0 : rawDeliveryFee;
  const gstEnabled = Boolean(store?.restaurant?.tax_enabled) && Number(store?.restaurant?.tax_rate_percent || 0) > 0;
  const gstRate = gstEnabled ? Number(store.restaurant.tax_rate_percent) : 0;
  const gstInclusive = Boolean(store?.restaurant?.tax_inclusive);
  const gstPaise = gstEnabled
    ? gstInclusive
      ? Math.round((subtotalPaise * gstRate) / (100 + gstRate))
      : Math.round((subtotalPaise * gstRate) / 100)
    : 0;
  const totalPaise = subtotalPaise + deliveryFee + (gstInclusive ? 0 : gstPaise);
  const totalItems = cart.reduce((s, i) => s + i.quantity, 0);

  async function placeOrder(e) {
    e.preventDefault();
    setCheckoutError('');
    setPlacing(true);
    try {
      const idempotencyKey = `web-${slug}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch(`/api/public/${slug}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          customer_name: custName,
          customer_phone: custPhone,
          order_type: tableNumber ? 'DINE_IN' : orderType,
          table_number: tableNumber || null,
          guests_count: tableNumber ? Number(guestsCount) : 1,
          zone_id: !tableNumber && orderType === 'DELIVERY' && zoneId ? Number(zoneId) : null,
          delivery_address: tableNumber ? `Table ${tableNumber}` : orderType === 'DELIVERY' ? (selectedZone?.name || address || 'Delivery') : 'Counter Pickup',
          payment_method: paymentMethod,
          items: cart.map((i) => ({
            product_id: i.product_id,
            variant_id: i.variant_id,
            addon_ids: [],
            quantity: i.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Checkout failed');
      setCart([]);
      setShowCart(false);
      const tRes = await fetch(`/api/public/${slug}/orders/${data.order_number}`);
      if (tRes.ok) {
        localStorage.setItem(`last_order_${slug}`, data.order_number);
        setTrackedOrder(await tRes.json());
        setShowSuccessModal(true);
      }
    } catch (err) {
      setCheckoutError(err.message);
    } finally {
      setPlacing(false);
    }
  }

  async function handleCancelOrder() {
    if (!trackedOrder) return;
    setCancelling(true);
    setCancelMsg('');
    try {
      const res = await fetch(`/api/public/${slug}/orders/${trackedOrder.order_number}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_phone: custPhone || null, reason: 'Cancelled by customer' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Cancel failed');
      setTrackedOrder((prev) => (prev ? { ...prev, status: 'CANCELLED' } : prev));
      setShowCancelModal(false);
      setShowSuccessModal(false);
    } catch (err) {
      setCancelMsg(err.message);
    } finally {
      setCancelling(false);
    }
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-[#FFF8F0] text-sm text-stone-500">Loading menu...</div>;
  if (error || !store) return <div className="min-h-screen flex items-center justify-center bg-[#FFF8F0] text-sm text-red-600">{error || 'Store unavailable'}</div>;

  const { restaurant, categories, products } = store;
  const filteredProducts = products.filter((p) => {
    if (activeCat !== 'ALL' && p.category_id !== activeCat) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#FFF8F0] text-[#1E1410] flex flex-col">
      {/* Hero Banner */}
      <header className="relative overflow-hidden bg-gradient-to-br from-[#1E1410] via-[#4A1C0F] to-[#EA580C] text-white shadow-lg">
        <div className="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-orange-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 left-1/3 w-56 h-56 rounded-full bg-amber-400/10 blur-2xl pointer-events-none" />

        <div className="relative max-w-5xl mx-auto px-4 pt-5 pb-4 space-y-3.5">
          {/* Top Brand + Cart Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              {restaurant.logo_url ? (
                <img
                  src={restaurant.logo_url}
                  alt={restaurant.name}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover ring-4 ring-white/25 bg-white shadow-xl shrink-0"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#EA580C] ring-4 ring-white/25 flex items-center justify-center shadow-xl shrink-0">
                  <Store className="w-8 h-8 sm:w-9 sm:h-9 text-white" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight truncate">{restaurant.name}</h1>
                <p className="text-xs sm:text-sm text-orange-200 font-medium mt-0.5 truncate">{restaurant.tagline}</p>
                {tableNumber && (
                  <span className="inline-flex items-center gap-1 mt-1.5 px-2.5 py-0.5 rounded-full bg-amber-400 text-amber-950 text-[11px] font-bold">
                    🍽️ Table {tableNumber} (Dine-In)
                  </span>
                )}
              </div>
            </div>

            <button
              onClick={() => setShowCart(true)}
              className="w-full sm:w-auto inline-flex items-center justify-between sm:justify-center gap-2.5 px-4 py-2.5 sm:px-5 sm:py-3 rounded-xl sm:rounded-2xl bg-white hover:bg-orange-50 text-[#1E1410] text-xs font-bold shadow-lg transition cursor-pointer shrink-0"
            >
              <span className="inline-flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-[#EA580C]" />
                <span>View Cart ({totalItems})</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-lg bg-orange-100 text-[#EA580C] font-bold">{formatINR(subtotalPaise)}</span>
            </button>
          </div>

          {/* Structured Info Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-stone-100">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/10 backdrop-blur-xs min-w-0">
              <MapPin className="w-3.5 h-3.5 text-orange-300 shrink-0" />
              <span className="truncate">{restaurant.address || 'Local Kitchen'}</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/10 backdrop-blur-xs">
              <Clock className="w-3.5 h-3.5 text-orange-300 shrink-0" />
              <span>Prep: 15-25 min</span>
            </div>
            <div className="col-span-2 sm:col-span-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/10 backdrop-blur-xs">
              <Phone className="w-3.5 h-3.5 text-orange-300 shrink-0" />
              <span className="truncate">{restaurant.phone || 'Delivery & Self Pickup'}</span>
            </div>
          </div>

          {/* Full-width Open/Closed Status */}
          {restaurant.is_open ? (
            <div className="w-full rounded-xl bg-emerald-600/95 border border-emerald-400/50 px-4 py-2 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-white shadow-md text-center">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
              <span>OPEN NOW — Accepting fresh orders • Fast Delivery &amp; Self Pickup</span>
            </div>
          ) : (
            <div className="w-full rounded-xl bg-red-600/95 border border-red-400/50 px-4 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-white shadow-md text-center">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
              <span>
                CLOSED NOW — {restaurant.holiday_message || 'Currently not accepting online orders.'}
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Order Tracking Banner */}
      {trackedOrder && (
        <div className="max-w-5xl mx-auto px-4 mt-5">
          <div className="bg-emerald-50/90 border border-emerald-200 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-700">Order Placed</p>
                  <p className="text-sm font-extrabold font-mono text-emerald-950 truncate">
                    #{trackedOrder.order_number}
                  </p>
                </div>
              </div>
              {!['DELIVERED', 'PICKED_UP', 'REJECTED', 'CANCELLED', 'COMPLETED'].includes(trackedOrder.status) && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                  Live
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 bg-white/80 rounded-xl border border-emerald-100 px-3 py-2 text-xs">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">Status</p>
                <p className="font-bold text-emerald-900 mt-0.5">
                  {trackedOrder.status === 'READY_FOR_PICKUP' && trackedOrder.delivery_boy_name
                    ? 'DELIVERY BOY ASSIGNED'
                    : trackedOrder.status.replace(/_/g, ' ')}
                </p>
                {trackedOrder.delivery_boy_name && (
                  <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
                    Rider: <strong>{trackedOrder.delivery_boy_name}</strong>
                  </p>
                )}
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">Total</p>
                <p className="font-extrabold text-[#1E1410] mt-0.5">{formatINR(trackedOrder.total_paise)}</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              {['NEW', 'ACCEPTED'].includes(trackedOrder.status) && (
                <button
                  onClick={() => { setCancelMsg(''); setShowCancelModal(true); }}
                  className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer transition"
                >
                  Cancel Order
                </button>
              )}
              <button
                onClick={() => {
                  localStorage.removeItem(`last_order_${slug}`);
                  setTrackedOrder(null);
                }}
                className="flex-1 sm:flex-none px-4 py-2 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-100/60 text-emerald-900 text-xs font-semibold cursor-pointer transition"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search & Categories */}
      <div className="max-w-5xl mx-auto px-4 mt-5 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Search dishes (e.g. Egg Roll, Chicken Pakoda)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:border-[#EA580C]"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveCat('ALL')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
              activeCat === 'ALL' ? 'bg-[#EA580C] text-white' : 'bg-white text-stone-700 border border-stone-200'
            }`}
          >
            All ({products.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => setActiveCat(c.id)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                activeCat === c.id ? 'bg-[#EA580C] text-white' : 'bg-white text-stone-700 border border-stone-200'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map((p) => {
            const variants = p.variants || [];
            const activeVariant = selectedVariants[p.id] || variants[0] || null;
            const rawPrice = activeVariant ? activeVariant.price_paise : p.price_paise;
            const discountPct = getEffectiveDiscount(p, activeVariant);
            const displayPrice = getDiscountedPaise(rawPrice, discountPct);
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col justify-between gap-3 shadow-2xs">
                <div className="flex gap-3">
                  {p.image_url ? (
                    <img src={p.image_url} alt={p.name} className="w-20 h-20 rounded-xl object-cover border border-stone-100 shrink-0" />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-orange-50 flex items-center justify-center shrink-0">
                      <Store className="w-7 h-7 text-orange-300" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${p.food_type === 'VEG' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                        {p.food_type}
                      </span>
                      {discountPct > 0 && (
                        <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold uppercase">
                          {discountPct}% OFF
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-sm text-[#1E1410] mt-0.5 truncate">{p.name}</h3>
                    <p className="text-[11px] text-stone-500 line-clamp-2">{p.description}</p>
                    <p className="text-xs text-stone-400 flex items-center gap-1 mt-1">
                      <Clock className="w-3 h-3" /> {p.preparation_time} min
                    </p>
                  </div>
                </div>

                {variants.length > 1 && (
                  <div className={`grid gap-2 ${variants.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
                    {variants.map((v) => {
                      const isSel = activeVariant?.id === v.id;
                      const vPrice = getDiscountedPaise(v.price_paise, getEffectiveDiscount(p, v));
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariants((prev) => ({ ...prev, [p.id]: v }))}
                          className={`w-full py-2 px-2.5 rounded-xl text-xs font-bold border text-center cursor-pointer transition ${
                            isSel
                              ? 'bg-[#EA580C] border-[#EA580C] text-white shadow-sm'
                              : 'bg-orange-50/40 border-stone-200 text-stone-700 hover:border-orange-300 hover:bg-orange-50'
                          }`}
                        >
                          {v.variant_name} · {formatINR(vPrice)}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-bold text-base text-[#1E1410]">{formatINR(displayPrice)}</span>
                    {discountPct > 0 && (
                      <span className="text-xs text-stone-400 line-through">{formatINR(rawPrice)}</span>
                    )}
                  </div>
                  {p.in_stock === false ? (
                    <span className="px-2.5 py-1 rounded-lg bg-red-100 text-red-700 text-[11px] font-bold">
                      Out of Stock
                    </span>
                  ) : (
                    <button
                      disabled={!restaurant.is_open}
                      onClick={() => addToCart(p, activeVariant)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Storefront Footer */}
      <footer className="mt-10 bg-[#1E1410] text-stone-300 border-t border-stone-800 pb-24 sm:pb-8">
        <div className="max-w-5xl mx-auto px-4 py-8 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              {restaurant.logo_url ? (
                <img
                  src={restaurant.logo_url}
                  alt={restaurant.name}
                  className="w-9 h-9 rounded-xl object-cover border border-stone-700"
                />
              ) : (
                <div className="w-9 h-9 rounded-xl bg-[#EA580C] flex items-center justify-center text-white">
                  <Store className="w-4 h-4" />
                </div>
              )}
              <div>
                <p className="font-bold text-sm text-white">{restaurant.name}</p>
                <p className="text-[11px] text-orange-300">{restaurant.tagline}</p>
              </div>
            </div>
            <p className="text-stone-400 leading-relaxed">
              Freshly prepared food with fast local delivery &amp; easy self pickup.
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-bold text-white uppercase tracking-wider text-[11px]">Contact &amp; Location</p>
            {restaurant.address && (
              <p className="flex items-start gap-2 text-stone-300">
                <MapPin className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
                <span>{restaurant.address}</span>
              </p>
            )}
            {restaurant.phone && (
              <a href={`tel:${restaurant.phone}`} className="flex items-center gap-2 text-stone-300 hover:text-white">
                <Phone className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                <span>{restaurant.phone}</span>
              </a>
            )}
            {restaurant.whatsapp && (
              <a
                href={`https://wa.me/${restaurant.whatsapp.replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-emerald-400 hover:text-emerald-300 font-semibold"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Chat on WhatsApp</span>
              </a>
            )}
          </div>

          <div className="space-y-2">
            <p className="font-bold text-white uppercase tracking-wider text-[11px]">Order &amp; Payments</p>
            <div className="flex flex-wrap gap-1.5">
              {restaurant.delivery_enabled && (
                <span className="px-2 py-0.5 rounded bg-stone-800 text-stone-200 text-[11px]">Home Delivery</span>
              )}
              {restaurant.pickup_enabled && (
                <span className="px-2 py-0.5 rounded bg-stone-800 text-stone-200 text-[11px]">Self Pickup</span>
              )}
              {restaurant.cod_enabled && (
                <span className="px-2 py-0.5 rounded bg-stone-800 text-stone-200 text-[11px]">Cash on Delivery</span>
              )}
              {restaurant.upi_enabled && (
                <span className="px-2 py-0.5 rounded bg-stone-800 text-stone-200 text-[11px]">UPI</span>
              )}
            </div>
            <p className="text-[11px] text-stone-400 pt-1">
              Live order updates sent directly to your WhatsApp.
            </p>
          </div>
        </div>
        <div className="max-w-5xl mx-auto px-4 pt-4 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
          <span>© {new Date().getFullYear()} {restaurant.name}. All rights reserved.</span>
          <span>Powered by Mamta&apos;s Fastfood Ordering</span>
        </div>
      </footer>

      {/* Floating Mobile Cart Bar */}
      {totalItems > 0 && !showCart && (
        <div className="fixed bottom-4 inset-x-4 max-w-xl mx-auto z-40">
          <button
            onClick={() => setShowCart(true)}
            className="w-full py-3.5 px-5 rounded-2xl bg-[#1E1410] text-white flex items-center justify-between shadow-xl cursor-pointer"
          >
            <span className="text-xs font-bold">{totalItems} item(s) in cart</span>
            <span className="text-sm font-bold text-orange-400">Checkout · {formatINR(subtotalPaise)} →</span>
          </button>
        </div>
      )}

      {/* Cart & Checkout Drawer */}
      {showCart && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex justify-end">
          <div className="bg-[#FFFDF9] w-full max-w-md h-full flex flex-col justify-between shadow-2xl rounded-l-2xl overflow-hidden">
            {/* Drawer Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#EA580C] to-[#DC2626] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold leading-tight">Your Order</h2>
                  <p className="text-[11px] text-orange-100">
                    {totalItems} {totalItems === 1 ? 'item' : 'items'} · {formatINR(subtotalPaise)}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowCart(false)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cart.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <ShoppingBag className="w-10 h-10 text-orange-200 mx-auto" />
                  <p className="text-xs font-semibold text-stone-400">Your cart is empty.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {cart.map((item) => (
                    <div key={item.key} className="bg-white rounded-2xl border border-orange-100 p-3 flex items-center justify-between gap-2.5 text-xs shadow-2xs">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.image_url ? (
                          <img src={item.image_url} alt={item.name} className="w-12 h-12 rounded-xl object-cover border border-orange-100 shrink-0" />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-orange-50 flex items-center justify-center shrink-0">
                            <Store className="w-5 h-5 text-orange-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-[#1E1410] truncate">{item.name}</p>
                          {item.description && <p className="text-[10px] text-stone-400 truncate">{item.description}</p>}
                          <p className="text-[#EA580C] font-bold mt-0.5">
                            {formatINR(item.unit_price_paise)} × {item.quantity} = {formatINR(item.unit_price_paise * item.quantity)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 bg-orange-50 border border-orange-200 rounded-xl p-1 shrink-0">
                        <button type="button" onClick={() => updateQty(item.key, -1)} className="w-6 h-6 rounded-lg bg-white text-[#EA580C] hover:bg-orange-100 flex items-center justify-center cursor-pointer shadow-2xs">
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-extrabold w-5 text-center text-[#1E1410]">{item.quantity}</span>
                        <button type="button" onClick={() => updateQty(item.key, 1)} className="w-6 h-6 rounded-lg bg-[#EA580C] text-white hover:bg-[#DC2626] flex items-center justify-center cursor-pointer shadow-2xs">
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {cart.length > 0 && (
                <form id="checkout-order-form" onSubmit={placeOrder} className="space-y-3.5">
                  {checkoutError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 p-2.5 rounded-xl font-medium">{checkoutError}</p>}

                  {/* Customer Details */}
                  <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 space-y-2.5 shadow-2xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Customer Details</p>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                      <input required placeholder="Your Name *" value={custName} onChange={(e) => setCustName(e.target.value)} className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:border-[#EA580C] outline-none text-xs" />
                    </div>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                      <input required placeholder="Mobile / WhatsApp Number *" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white focus:border-[#EA580C] outline-none text-xs" />
                    </div>
                  </div>

                  {/* Order Type & Address */}
                  {tableNumber ? (
                    <div className="bg-orange-50/70 rounded-2xl border border-orange-200 p-3.5 space-y-2">
                      <div className="text-xs font-extrabold text-[#EA580C]">
                        🍽️ Dine-In Order for Table {tableNumber}
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#1E1410]">Number of Seats / Guests *</span>
                        <select
                          value={guestsCount}
                          onChange={(e) => setGuestsCount(Number(e.target.value))}
                          className="px-2.5 py-1 rounded-lg border border-orange-200 bg-white font-bold"
                        >
                          {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                            <option key={n} value={n}>{n} {n === 1 ? 'Seat' : 'Seats'}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 space-y-2.5 shadow-2xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Order Type</p>
                      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100">
                        {[
                          { value: 'DELIVERY', label: 'Delivery', icon: Truck },
                          { value: 'PICKUP', label: 'Self Pickup', icon: Store },
                        ].map((t) => {
                          const Icon = t.icon;
                          const active = orderType === t.value;
                          return (
                            <button
                              type="button"
                              key={t.value}
                              onClick={() => setOrderType(t.value)}
                              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                                active ? 'bg-gradient-to-r from-[#EA580C] to-[#DC2626] text-white shadow-sm' : 'text-stone-600 hover:text-[#1E1410]'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" /> {t.label}
                            </button>
                          );
                        })}
                      </div>

                      {orderType === 'DELIVERY' && (
                        zones.length > 0 ? (
                          <div className="relative">
                            <MapPin className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5 pointer-events-none" />
                            <select
                              required
                              value={zoneId}
                              onChange={(e) => setZoneId(e.target.value)}
                              className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 text-xs bg-stone-50/50 focus:bg-white focus:border-[#EA580C] outline-none"
                            >
                              <option value="">Select Delivery Zone *</option>
                              {zones.map((z) => (
                                <option key={z.id} value={z.id}>
                                  {z.name} ({formatINR(z.delivery_charge_paise)} delivery · {z.estimated_minutes} min)
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <textarea required placeholder="Full Delivery Address *" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50/50 focus:bg-white text-xs" rows={2} />
                        )
                      )}
                      {orderType === 'DELIVERY' && restaurant.delivery_instructions && (
                        <div className="rounded-xl bg-orange-50/60 border border-orange-100 p-2.5 text-[11px] text-stone-600 whitespace-pre-line leading-relaxed">
                          <p className="font-bold text-[#EA580C] mb-1">Delivery Info</p>
                          {renderBoldText(restaurant.delivery_instructions)}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Payment Method */}
                  <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 space-y-2 shadow-2xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Payment Method</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { value: 'COD', label: 'Cash', icon: Banknote },
                        { value: 'UPI', label: 'UPI', icon: QrCode },
                      ].map((pm) => {
                        const Icon = pm.icon;
                        const active = paymentMethod === pm.value;
                        return (
                          <button
                            type="button"
                            key={pm.value}
                            onClick={() => setPaymentMethod(pm.value)}
                            className={`py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition ${
                              active ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs' : 'bg-stone-50/50 border-stone-200 text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" /> {pm.label}
                          </button>
                        );
                      })}
                    </div>
                    {restaurant.payment_instructions && (
                      <div className="rounded-xl bg-emerald-50/60 border border-emerald-100 p-2.5 text-[11px] text-stone-600 whitespace-pre-line leading-relaxed">
                        <p className="font-bold text-emerald-800 mb-1">Payment Info</p>
                        {renderBoldText(restaurant.payment_instructions)}
                      </div>
                    )}
                  </div>

                  {/* Bill Summary */}
                  <div className="bg-gradient-to-br from-orange-50/80 to-amber-50/50 rounded-2xl border border-orange-200/80 p-3.5 space-y-1.5 text-xs">
                    <div className="flex justify-between text-stone-600"><span>Subtotal</span><span className="font-semibold text-[#1E1410]">{formatINR(subtotalPaise)}</span></div>
                    <div className="flex justify-between text-stone-600">
                      <span>Delivery Fee</span>
                      <span className="font-semibold text-emerald-700">{orderType === 'DELIVERY' && deliveryFee === 0 && rawDeliveryFee > 0 ? 'FREE' : formatINR(deliveryFee)}</span>
                    </div>
                    {gstEnabled && (
                      <div className="flex justify-between text-stone-600">
                        <span>GST ({gstRate}%{gstInclusive ? ' Incl.' : ''})</span>
                        <span className="font-semibold text-[#1E1410]">{formatINR(gstPaise)}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center font-extrabold text-sm pt-2 border-t border-dashed border-orange-200 text-[#B91C1C]">
                      <span>Grand Total</span>
                      <span>{formatINR(totalPaise)}</span>
                    </div>
                  </div>

                  {belowMinOrder && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-1.5">
                      <p className="text-[11px] text-amber-900 font-semibold">
                        Min order for delivery is <strong>{formatINR(minOrderPaise)}</strong> · Add <strong>{formatINR(minOrderPaise - subtotalPaise)}</strong> more (or switch to Self Pickup)
                      </p>
                      <div className="h-1.5 bg-amber-200/70 rounded-full overflow-hidden">
                        <div className="h-full bg-[#EA580C] rounded-full transition-all" style={{ width: `${Math.min(100, Math.round((subtotalPaise / Math.max(1, minOrderPaise)) * 100))}%` }} />
                      </div>
                    </div>
                  )}
                </form>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-4 bg-white border-t border-stone-200 shrink-0">
                <button
                  type="submit"
                  form="checkout-order-form"
                  disabled={placing || belowMinOrder}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#EA580C] to-[#DC2626] hover:from-[#DC2626] hover:to-[#B91C1C] text-white text-sm font-extrabold shadow-lg shadow-orange-500/25 disabled:opacity-45 disabled:shadow-none cursor-pointer transition"
                >
                  {placing ? 'Placing Order...' : `Place Order · ${formatINR(totalPaise)}`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Order Confirmation Modal */}
      {showSuccessModal && trackedOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 text-center space-y-4 shadow-2xl border border-stone-200">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#1E1410]">Order Placed Successfully!</h2>
              <p className="text-xs text-stone-500 mt-1">
                Order ID: <strong className="font-mono text-[#1E1410]">#{trackedOrder.order_number}</strong> · Total: <strong>{formatINR(trackedOrder.total_paise)}</strong>
              </p>
            </div>

            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3 text-left">
              <WhatsAppIcon className="w-7 h-7 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 space-y-1">
                <p className="font-bold">WhatsApp Status Updates Active</p>
                <p className="text-emerald-800 leading-relaxed">
                  Aapko aapke order ka live status (Accepted, Preparing, Out for Delivery, Delivered) seedha aapke <strong>WhatsApp number</strong> par milta rahega!
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              {['NEW', 'ACCEPTED'].includes(trackedOrder.status) && (
                <button
                  type="button"
                  onClick={() => { setCancelMsg(''); setShowCancelModal(true); }}
                  className="flex-1 py-3 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-sm font-bold cursor-pointer"
                >
                  Cancel Order
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSuccessModal(false)}
                className="flex-1 py-3 rounded-xl bg-[#EA580C] hover:bg-[#DC2626] text-white text-sm font-bold cursor-pointer"
              >
                OK, Got It
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Order Confirmation Modal */}
      {showCancelModal && trackedOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-stone-200">
            <h3 className="text-base font-bold text-[#1E1410]">Cancel Order #{trackedOrder.order_number}?</h3>
            <p className="text-xs text-stone-500">
              Aap apna order cancel kar sakte hain kyunki abhi preparation start nahi hui hai.
            </p>
            {cancelMsg && <p className="text-xs text-red-600 bg-red-50 p-2 rounded">{cancelMsg}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancelOrder}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                {cancelling ? 'Cancelling...' : 'Yes, Cancel Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
