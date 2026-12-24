import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  CreditCard,
  Globe,
  ImagePlus,
  MessageSquare,
  RotateCcw,
  Save,
  Settings,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const TABS = [
  { id: 'info', label: 'Restaurant Info', icon: Store },
  { id: 'hours', label: 'Business Hours', icon: Clock },
  { id: 'delivery', label: 'Delivery', icon: Truck },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
  { id: 'general', label: 'General', icon: Globe },
];

export default function SettingsPage() {
  const { token } = useAuth();
  const [tab, setTab] = useState('info');
  const [savedData, setSavedData] = useState(null);
  const [form, setForm] = useState(null);
  const [waStatus, setWaStatus] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  async function loadAll() {
    const [sRes, wRes] = await Promise.all([
      fetch('/api/settings', { headers: { Authorization: `Bearer ${token}` } }),
      fetch('/api/whatsapp/integration', { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    if (sRes.ok) {
      const data = await sRes.json();
      setSavedData(data);
      setForm(data);
      setDirty(false);
    }
    if (wRes.ok) setWaStatus(await wRes.json());
  }

  useEffect(() => {
    loadAll();
  }, [token]);

  function updateField(key, val) {
    setForm((prev) => ({ ...prev, [key]: val }));
    setDirty(true);
    setMsg({ type: '', text: '' });
  }

  function updateHour(idx, key, val) {
    const next = form.business_hours.map((h, i) => (i === idx ? { ...h, [key]: val } : h));
    updateField('business_hours', next);
  }

  function updateNotify(key, val) {
    updateField('notify_preferences', { ...form.notify_preferences, [key]: val });
  }

  async function handleSave(e) {
    e.preventDefault();
    setMsg({ type: '', text: '' });
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      const updated = await res.json();
      setSavedData(updated);
      setForm(updated);
      setDirty(false);
      setMsg({ type: 'success', text: 'Settings saved successfully!' });
    } else {
      setMsg({ type: 'error', text: 'Failed to save settings.' });
    }
  }

  function handleReset() {
    setForm(savedData);
    setDirty(false);
    setMsg({ type: '', text: '' });
  }

  async function uploadFile(endpoint, file) {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    if (res.ok) {
      const updated = await res.json();
      setSavedData(updated);
      setForm(updated);
      setMsg({ type: 'success', text: 'Image uploaded!' });
      window.dispatchEvent(new Event('settings-updated'));
    }
  }

  async function removeLogo() {
    const res = await fetch('/api/settings/logo', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const updated = await res.json();
      setSavedData(updated);
      setForm(updated);
      window.dispatchEvent(new Event('settings-updated'));
    }
  }

  if (!form) return <div className="text-sm text-stone-500">Loading Business Settings...</div>;

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shadow-sm">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Business Settings</h1>
            <p className="text-xs text-stone-500">Manage your restaurant/business profile, timings, location and other details.</p>
          </div>
        </div>
        <span
          className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${
            form.computed_is_open ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'
          }`}
        >
          Live Status: {form.computed_is_open ? 'OPEN' : 'CLOSED'}
        </span>
      </div>

      <div className="bg-amber-50/80 border border-amber-200 text-amber-900 text-xs px-4 py-2.5 rounded-xl flex items-center gap-2">
        <span className="font-bold">ⓘ</span>
        <span>
          <strong>Keep your business information updated.</strong> This information will be used in your WhatsApp ordering, website and customer communication.
        </span>
      </div>

      {dirty && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium px-4 py-2.5 rounded-lg">
          You have unsaved changes. Click Save Changes to persist them.
        </div>
      )}

      {msg.text && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl border border-stone-200">
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto ${
                msg.type === 'success' ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-600'
              }`}
            >
              {msg.type === 'success' ? <CheckCircle2 className="w-8 h-8" /> : <AlertCircle className="w-8 h-8" />}
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-extrabold text-[#1E1410]">
                {msg.type === 'success' ? 'Success!' : 'Error'}
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">{msg.text}</p>
            </div>
            <button
              type="button"
              onClick={() => setMsg({ type: '', text: '' })}
              className={`w-full py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer transition ${
                msg.type === 'success'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700'
                  : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition whitespace-nowrap ${
                tab === t.id
                  ? 'bg-gradient-to-r from-[#EA580C] to-[#DC2626] text-white shadow-sm'
                  : 'bg-white text-stone-700 border border-stone-200 hover:bg-orange-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" /> {t.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-orange-100 p-4 sm:p-5 shadow-sm space-y-4">
        {/* SECTION 1: RESTAURANT INFO */}
        {tab === 'info' && (
          <div className="space-y-3.5">
            <div className="rounded-xl bg-gradient-to-r from-orange-50 via-amber-50/60 to-orange-50 border border-orange-100 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-white border border-orange-200 overflow-hidden flex items-center justify-center shadow-2xs shrink-0">
                  {form.logo_url ? (
                    <img src={form.logo_url} alt="Logo" className="w-full h-full object-cover" />
                  ) : (
                    <Store className="w-6 h-6 text-orange-400" />
                  )}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#B91C1C]">Business Details</h2>
                  <p className="text-[11px] text-stone-500">Update your restaurant profile, logo &amp; contact info.</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-orange-200 text-[#EA580C] text-xs font-semibold cursor-pointer hover:bg-orange-50">
                  <ImagePlus className="w-3.5 h-3.5" /> Upload Logo
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile('/api/settings/logo', e.target.files?.[0])} />
                </label>
                {form.logo_url && (
                  <button type="button" onClick={removeLogo} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold mb-1 text-[#1E1410]">
                  <Store className="w-3.5 h-3.5 text-[#DC2626]" /> Restaurant Name *
                </label>
                <input type="text" required value={form.restaurant_name} onChange={(e) => updateField('restaurant_name', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium" />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold mb-1 text-[#1E1410]">
                  <User className="w-3.5 h-3.5 text-[#DC2626]" /> Owner Name *
                </label>
                <input type="text" value={form.owner_name || ''} onChange={(e) => updateField('owner_name', e.target.value)} placeholder="e.g. Parsuram Naik" className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">Tagline</label>
                <input type="text" value={form.tagline} onChange={(e) => updateField('tagline', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">Contact Phone</label>
                <input type="text" value={form.phone_number || ''} onChange={(e) => updateField('phone_number', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">WhatsApp Number</label>
                <input type="text" value={form.whatsapp_number || ''} onChange={(e) => updateField('whatsapp_number', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">Business Email</label>
                <input type="email" value={form.business_email || ''} onChange={(e) => updateField('business_email', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">Full Address</label>
                <input type="text" value={form.address || ''} onChange={(e) => updateField('address', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">Google Maps URL</label>
                <input type="url" value={form.google_maps_url || ''} onChange={(e) => updateField('google_maps_url', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">City</label>
                <input type="text" value={form.city || ''} onChange={(e) => updateField('city', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">State</label>
                <input type="text" value={form.state || ''} onChange={(e) => updateField('state', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">PIN Code</label>
                <input type="text" value={form.pin_code || ''} onChange={(e) => updateField('pin_code', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">Restaurant Description</label>
                <textarea rows={2} value={form.description || ''} onChange={(e) => updateField('description', e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs resize-none" />
              </div>
            </div>
          </div>
        )}

        {/* SECTION 2: BUSINESS HOURS */}
        {tab === 'hours' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-6">
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.is_open} onChange={(e) => updateField('is_open', e.target.checked)} />
                Restaurant Open
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.temporary_closed} onChange={(e) => updateField('temporary_closed', e.target.checked)} />
                Temporary Closed
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.vacation_mode} onChange={(e) => updateField('vacation_mode', e.target.checked)} />
                Vacation Mode
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Weekly Closing Day</label>
                <select value={form.weekly_closing_day || ''} onChange={(e) => updateField('weekly_closing_day', e.target.value || null)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white">
                  <option value="">None (Open all 7 days)</option>
                  {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Holiday / Closed Message</label>
                <input type="text" value={form.holiday_message || ''} onChange={(e) => updateField('holiday_message', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-bold uppercase text-stone-500">Day-wise Hours</h3>
              {form.business_hours.map((h, idx) => (
                <div key={h.day_of_week} className="grid grid-cols-4 items-center gap-3 text-sm py-1.5 border-b border-stone-100">
                  <span className="font-semibold">{h.day_of_week}</span>
                  <input type="time" value={h.open_time} onChange={(e) => updateHour(idx, 'open_time', e.target.value)} className="px-2 py-1 rounded border border-stone-300 text-xs" />
                  <input type="time" value={h.close_time} onChange={(e) => updateHour(idx, 'close_time', e.target.value)} className="px-2 py-1 rounded border border-stone-300 text-xs" />
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={h.is_closed} onChange={(e) => updateHour(idx, 'is_closed', e.target.checked)} />
                    Closed
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SECTION 3: DELIVERY */}
        {tab === 'delivery' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-6">
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.delivery_enabled} onChange={(e) => updateField('delivery_enabled', e.target.checked)} />
                Home Delivery Enabled
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.pickup_enabled} onChange={(e) => updateField('pickup_enabled', e.target.checked)} />
                Self Pickup Enabled
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Default Delivery Charge (₹)</label>
                <input type="number" value={form.default_delivery_charge_paise / 100} onChange={(e) => updateField('default_delivery_charge_paise', Math.round(Number(e.target.value) * 100))} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Minimum Order Amount (₹)</label>
                <input type="number" value={form.min_order_amount_paise / 100} onChange={(e) => updateField('min_order_amount_paise', Math.round(Number(e.target.value) * 100))} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Free Delivery Above (₹)</label>
                <input type="number" value={form.free_delivery_above_paise / 100} onChange={(e) => updateField('free_delivery_above_paise', Math.round(Number(e.target.value) * 100))} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Max Delivery Distance (km)</label>
                <input type="number" value={form.max_delivery_distance_km} onChange={(e) => updateField('max_delivery_distance_km', Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Delivery Instructions</label>
              <textarea rows={6} value={form.delivery_instructions || ''} onChange={(e) => updateField('delivery_instructions', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm resize-y" />
            </div>
          </div>
        )}

        {/* SECTION 4: ORDERS */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Acceptance Mode</label>
                <select value={form.order_acceptance_mode} onChange={(e) => updateField('order_acceptance_mode', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white">
                  <option value="MANUAL">Manual Acceptance</option>
                  <option value="AUTO">Automatic Acceptance</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Max Pending Orders</label>
                <input type="number" value={form.max_pending_orders} onChange={(e) => updateField('max_pending_orders', Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Default Prep Time (mins)</label>
                <input type="number" value={form.estimated_prep_minutes} onChange={(e) => updateField('estimated_prep_minutes', Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
            </div>
            <div className="flex flex-wrap gap-6">
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.allow_preorders} onChange={(e) => updateField('allow_preorders', e.target.checked)} />
                Allow Pre-orders
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.allow_orders_when_closed} onChange={(e) => updateField('allow_orders_when_closed', e.target.checked)} />
                Allow Orders When Closed
              </label>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Cancellation Policy</label>
              <textarea rows={6} value={form.cancellation_policy || ''} onChange={(e) => updateField('cancellation_policy', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm resize-y" />
            </div>
          </div>
        )}

        {/* SECTION 5: PAYMENTS */}
        {tab === 'payments' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-6">
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.cod_enabled} onChange={(e) => updateField('cod_enabled', e.target.checked)} />
                Cash on Delivery
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.cop_enabled} onChange={(e) => updateField('cop_enabled', e.target.checked)} />
                Cash on Pickup
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.upi_enabled} onChange={(e) => updateField('upi_enabled', e.target.checked)} />
                UPI Payment
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">UPI ID</label>
                <input type="text" value={form.upi_id || ''} onChange={(e) => updateField('upi_id', e.target.value)} placeholder="mamtafastfood@upi" className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">UPI QR Code</label>
                <div className="flex items-center gap-3">
                  {form.upi_qr_url && <img src={form.upi_qr_url} alt="UPI QR" className="w-12 h-12 rounded border object-cover" />}
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 text-[#EA580C] text-xs font-semibold cursor-pointer">
                    <ImagePlus className="w-4 h-4" /> Upload QR
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile('/api/settings/upi-qr', e.target.files?.[0])} />
                  </label>
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-orange-50/60 border border-orange-100 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#1E1410] uppercase tracking-wider">GST / Tax Configuration</h3>
                  <p className="text-[11px] text-stone-500">Applied automatically to Cart Checkout &amp; Table Bills</p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#1E1410] cursor-pointer">
                  <input type="checkbox" checked={Boolean(form.tax_enabled)} onChange={(e) => updateField('tax_enabled', e.target.checked)} />
                  Enable GST
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">GST Rate (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="28"
                    value={form.tax_rate_percent ?? 0}
                    onChange={(e) => updateField('tax_rate_percent', Number(e.target.value))}
                    placeholder="e.g. 5"
                    className="w-full px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">GST Mode</label>
                  <select
                    value={form.tax_inclusive ? 'inclusive' : 'exclusive'}
                    onChange={(e) => updateField('tax_inclusive', e.target.value === 'inclusive')}
                    className="w-full px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold"
                  >
                    <option value="exclusive">Exclusive (Added to bill)</option>
                    <option value="inclusive">Inclusive (Included in price)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-[#1E1410]">GSTIN Number (Optional)</label>
                  <input
                    type="text"
                    value={(form.gst_number || '').toUpperCase()}
                    onChange={(e) => updateField('gst_number', e.target.value.toUpperCase())}
                    placeholder="e.g. 22AAAAA0000A1Z5"
                    className="w-full px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-mono uppercase"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Payment Instructions</label>
              <textarea rows={6} value={form.payment_instructions || ''} onChange={(e) => updateField('payment_instructions', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm resize-y" />
            </div>
          </div>
        )}

        {/* SECTION 6: NOTIFICATIONS */}
        {tab === 'notifications' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Object.entries(form.notify_preferences || {}).map(([key, val]) => (
              <label key={key} className="flex items-center justify-between p-3 rounded-lg border border-stone-200 text-sm">
                <span className="font-medium capitalize">{key.replaceAll('_', ' ')}</span>
                <input type="checkbox" checked={val} onChange={(e) => updateNotify(key, e.target.checked)} />
              </label>
            ))}
          </div>
        )}

        {/* SECTION 7: WHATSAPP */}
        {tab === 'whatsapp' && (
          <div className="space-y-3 text-sm">
            <p>
              AiSensy Status:{' '}
              <span className="font-bold text-[#EA580C]">{waStatus?.status || 'NOT_CONNECTED'}</span>
            </p>
            <p className="text-xs text-stone-500">
              API keys and webhook secrets are stored securely server-side and masked in the UI.
            </p>
            <Link to="/whatsapp" className="inline-block px-4 py-2 rounded-lg bg-[#1E1410] text-white text-xs font-semibold">
              Open AiSensy Integration Settings
            </Link>
          </div>
        )}

        {/* SECTION 8: GENERAL */}
        {tab === 'general' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Currency</label>
              <input type="text" value={form.currency} onChange={(e) => updateField('currency', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Currency Symbol</label>
              <input type="text" value={form.currency_symbol} onChange={(e) => updateField('currency_symbol', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Timezone</label>
              <input type="text" value={form.timezone} onChange={(e) => updateField('timezone', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Invoice Prefix</label>
              <input type="text" value={form.invoice_prefix} onChange={(e) => updateField('invoice_prefix', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Order ID Prefix</label>
              <input type="text" value={form.order_id_prefix} onChange={(e) => updateField('order_id_prefix', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            </div>
            <div className="flex items-center gap-3 pt-5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={form.tax_enabled} onChange={(e) => updateField('tax_enabled', e.target.checked)} />
                Enable Tax (%)
              </label>
              {form.tax_enabled && (
                <input type="number" min="0" max="50" value={form.tax_rate_percent} onChange={(e) => updateField('tax_rate_percent', Number(e.target.value))} className="w-20 px-2 py-1 rounded border text-sm" />
              )}
            </div>
          </div>
        )}

        {/* Save / Reset Bar */}
        <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-stone-100">
          <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">
            <Save className="w-4 h-4" /> Save Changes
          </button>
          <button type="button" onClick={handleReset} disabled={!dirty} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold disabled:opacity-50 cursor-pointer">
            <RotateCcw className="w-4 h-4" /> Reset to Saved
          </button>
        </div>
      </form>
    </div>
  );
}
