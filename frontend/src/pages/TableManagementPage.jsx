import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Armchair,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Settings,
  ShoppingCart,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

const STATUS_CFG = {
  AVAILABLE: { label: 'Available', card: 'bg-emerald-50/50 border-emerald-200', badge: 'bg-emerald-600 text-white', icon: 'text-emerald-600' },
  PARTIAL_OCCUPIED: { label: 'Partial Occupied', card: 'bg-amber-50/70 border-amber-300', badge: 'bg-amber-500 text-white', icon: 'text-amber-600' },
  OCCUPIED: { label: 'Occupied', card: 'bg-orange-50/60 border-orange-300', badge: 'bg-[#EA580C] text-white', icon: 'text-[#EA580C]' },
  BILL_PENDING: { label: 'Bill Pending', card: 'bg-blue-50/60 border-blue-300', badge: 'bg-blue-600 text-white', icon: 'text-blue-600' },
  RESERVED: { label: 'Reserved', card: 'bg-purple-50/60 border-purple-300', badge: 'bg-purple-600 text-white', icon: 'text-purple-600' },
  CLEANING: { label: 'Cleaning', card: 'bg-stone-100 border-stone-300', badge: 'bg-stone-600 text-white', icon: 'text-stone-500' },
};

function getTableDisplayStatus(t) {
  if (!t) return 'AVAILABLE';
  if (t.status === 'OCCUPIED' && t.allow_seat_sharing && (t.occupied_seats || 0) > 0 && (t.free_seats || 0) > 0) {
    return 'PARTIAL_OCCUPIED';
  }
  return t.status || 'AVAILABLE';
}

export default function TableManagementPage() {
  const { token, isOwner } = useAuth();
  const [stats, setStats] = useState({ available: 0, occupied: 0, bill_pending: 0, reserved: 0, total: 0 });
  const [tables, setTables] = useState([]);
  const [products, setProducts] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [newSessionMode, setNewSessionMode] = useState(false);
  const [viewMode, setViewMode] = useState('floor');
  const [tab, setTab] = useState('layout');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [msg, setMsg] = useState(null);

  // Modals
  const [tableModal, setTableModal] = useState(null);
  const [tableForm, setTableForm] = useState({ table_number: '', capacity: 4, section: 'Main Hall', allow_seat_sharing: false, is_active: true });
  const [addItemModal, setAddItemModal] = useState(false);
  const [guestsCount, setGuestsCount] = useState(2);
  const [dineCustomerName, setDineCustomerName] = useState('');
  const [dineCustomerPhone, setDineCustomerPhone] = useState('');
  const [cartItems, setCartItems] = useState([]);
  const [billModal, setBillModal] = useState(false);
  const [confirmSettleModal, setConfirmSettleModal] = useState(false);
  const [billForm, setBillForm] = useState({ payment_method: 'CASH', other_charges_paise: 0, settle_now: true });
  const [receiptData, setReceiptData] = useState(null);
  const [upiQrUrl, setUpiQrUrl] = useState('');
  const [storeInfo, setStoreInfo] = useState(null);
  const [kotModal, setKotModal] = useState(false);
  const [qrTable, setQrTable] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [resvModal, setResvModal] = useState(false);
  const [resvForm, setResvForm] = useState({ table_id: '', customer_name: '', customer_phone: '', guests_count: 2, reserved_for: '' });

  function notify(type, text) {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  }

  async function loadAll() {
    const [stRes, tRes, pRes, rRes, sRes] = await Promise.all([
      fetch('/api/tables/stats', { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`/api/tables${sectionFilter !== 'ALL' ? `?section=${encodeURIComponent(sectionFilter)}` : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch('/api/menu/products', { headers: { Authorization: `Bearer ${token}` } }),
      fetch('/api/tables/reservations/list', { headers: { Authorization: `Bearer ${token}` } }),
      fetch('/api/settings', { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    if (stRes.ok) setStats(await stRes.json());
    if (tRes.ok) {
      const list = await tRes.json();
      setTables(list);
      if (!selectedId && list.length > 0) setSelectedId(list[0].id);
    }
    if (pRes.ok) setProducts(await pRes.json());
    if (rRes.ok) setReservations(await rRes.json());
    if (sRes.ok) setStoreInfo(await sRes.json());
  }

  useEffect(() => {
    loadAll();
    const id = setInterval(loadAll, 5000);
    return () => clearInterval(id);
  }, [sectionFilter]);

  const selectedTable = tables.find((t) => t.id === selectedId) || tables[0] || null;
  const sections = ['ALL', ...Array.from(new Set(tables.map((t) => t.section).filter(Boolean)))];

  async function handleSaveTable(e) {
    e.preventDefault();
    const isEdit = Boolean(tableModal?.id);
    const url = isEdit ? `/api/tables/${tableModal.id}` : '/api/tables';
    const method = isEdit ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        table_number: tableForm.table_number,
        capacity: Number(tableForm.capacity),
        section: tableForm.section,
        allow_seat_sharing: tableForm.allow_seat_sharing,
        is_active: tableForm.is_active,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify('error', data.detail || 'Failed to save table');
      return;
    }
    setTableModal(null);
    setSelectedId(data.id);
    notify('success', `Table ${data.table_number} saved`);
    loadAll();
  }

  async function toggleSeatSharing(t) {
    const res = await fetch(`/api/tables/${t.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ allow_seat_sharing: !t.allow_seat_sharing }),
    });
    if (res.ok) {
      notify('success', `Seat Sharing ${!t.allow_seat_sharing ? 'enabled' : 'disabled'} for Table ${t.table_number}`);
      loadAll();
    }
  }

  async function handleAddOrder(e) {
    e.preventDefault();
    if (!selectedTable || cartItems.length === 0) return;
    const res = await fetch(`/api/tables/${selectedTable.id}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        guests_count: Number(guestsCount),
        customer_name: dineCustomerName.trim() || null,
        customer_phone: dineCustomerPhone.trim() || null,
        session_id: newSessionMode ? null : (session?.id || null),
        new_session: newSessionMode,
        items: cartItems.map((i) => ({ product_id: i.product_id, variant_id: i.variant_id, quantity: i.quantity })),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify('error', data.detail || 'Failed to add order');
      return;
    }
    setAddItemModal(false);
    setNewSessionMode(false);
    setDineCustomerName('');
    setDineCustomerPhone('');
    setCartItems([]);
    notify('success', `KOT added to Table ${selectedTable.table_number}`);
    loadAll();
  }

  async function generateOrSettleBill(settleNow = false, method = billForm.payment_method) {
    if (!selectedTable) return;
    const res = await fetch(`/api/tables/${selectedTable.id}/bill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        payment_method: method,
        other_charges_paise: billForm.other_charges_paise || 0,
        settle_now: settleNow,
        session_id: session?.id || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify('error', data.detail || 'Failed to generate bill');
      return;
    }
    setBillModal(false);
    const updatedSess = (data.active_sessions || []).find((s) => s.id === session?.id) || data.active_session || session;
    const upiStr = storeInfo?.upi_id
      ? `upi://pay?pa=${storeInfo.upi_id}&pn=${encodeURIComponent(storeInfo.restaurant_name || 'Mamta Fast Food')}&am=${((updatedSess?.grand_total_paise || 0) / 100).toFixed(2)}&cu=INR`
      : `upi://pay?pa=mamta@upi&pn=MamtaFastfood&am=${((updatedSess?.grand_total_paise || 0) / 100).toFixed(2)}&cu=INR`;
    QRCode.toDataURL(upiStr, { width: 140, margin: 1 }).then(setUpiQrUrl).catch(() => {});
    const rawItems = updatedSess?.kots?.flatMap((k) => k.items) || allItems || [];
    const groupedMap = new Map();
    for (const it of rawItems) {
      const key = `${it.product_name}::${it.variant_name || ''}::${it.unit_price_paise}`;
      if (groupedMap.has(key)) {
        const prev = groupedMap.get(key);
        prev.quantity += it.quantity;
        prev.total_price_paise += it.total_price_paise;
      } else {
        groupedMap.set(key, { ...it });
      }
    }
    const kotsList = updatedSess?.kots || [];
    const isPaidNow = settleNow || (kotsList.length > 0 && kotsList.every((k) => k.payment_status === 'PAID'));
    setReceiptData({
      bill_no: `BILL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(updatedSess?.id || 1).padStart(4, '0')}`,
      date: new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }),
      table_number: selectedTable.table_number,
      guests_count: updatedSess?.guests_count || 1,
      payment_method: isPaidNow ? method : 'Pending',
      paid: isPaidNow,
      items: Array.from(groupedMap.values()),
      subtotal_paise: updatedSess?.subtotal_paise || 0,
      gst_rate_percent: updatedSess?.gst_rate_percent || 0,
      gst_paise: updatedSess?.gst_paise || 0,
      tax_inclusive: Boolean(updatedSess?.tax_inclusive),
      gst_number: updatedSess?.gst_number || null,
      other_charges_paise: updatedSess?.other_charges_paise || 0,
      grand_total_paise: updatedSess?.grand_total_paise || 0,
    });
    notify('success', `Bill ${settleNow ? 'settled' : 'generated'} for Table ${selectedTable.table_number}`);
    loadAll();
  }

  async function handleGenerateBill(e) {
    e.preventDefault();
    await generateOrSettleBill(true, billForm.payment_method);
  }

  async function handleCloseTable() {
    if (!selectedTable) return;
    const res = await fetch(`/api/tables/${selectedTable.id}/close${session?.id ? `?session_id=${session.id}` : ''}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) {
      notify('error', data.detail || 'Cannot close table');
      return;
    }
    notify('success', `Table ${selectedTable.table_number} closed & now Available`);
    loadAll();
  }

  async function handleCreateReservation(e) {
    e.preventDefault();
    const res = await fetch('/api/tables/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...resvForm, table_id: Number(resvForm.table_id), guests_count: Number(resvForm.guests_count) }),
    });
    if (res.ok) {
      setResvModal(false);
      notify('success', 'Reservation confirmed');
      loadAll();
    }
  }

  async function openQrModal(table) {
    const url = `${window.location.origin}/mamtafastfood/public?table=${encodeURIComponent(table.table_number)}`;
    const dataUrl = await QRCode.toDataURL(url, { width: 360, margin: 2, color: { dark: '#1E1410', light: '#FFFFFF' } });
    setQrDataUrl(dataUrl);
    setQrTable(table);
  }

  function renderPosterCanvas(callback) {
    if (!qrTable || !qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 880;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FFF8F0';
    ctx.fillRect(0, 0, 600, 880);

    const grad = ctx.createLinearGradient(0, 0, 600, 230);
    grad.addColorStop(0, '#EA580C');
    grad.addColorStop(1, '#DC2626');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 600, 230);

    const finishDraw = (logoImg) => {
      if (logoImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(300, 78, 52, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#FCD34D';
        ctx.stroke();
        ctx.clip();
        ctx.drawImage(logoImg, 250, 28, 100, 100);
        ctx.restore();
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText("Mamta's Fastfood", 300, 172);
      ctx.fillStyle = '#FED7AA';
      ctx.font = '17px sans-serif';
      ctx.fillText('Har Bite Mein Swad!', 300, 204);

      ctx.fillStyle = '#1E1410';
      ctx.font = 'bold 32px sans-serif';
      ctx.fillText(`TABLE ${qrTable.table_number}`, 300, 290);
      ctx.fillStyle = '#78716C';
      ctx.font = '18px sans-serif';
      ctx.fillText(`${qrTable.section} · ${qrTable.capacity} Seats`, 300, 322);

      const qrImg = new Image();
      qrImg.onload = () => {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(110, 350, 380, 380);
        ctx.strokeStyle = '#FED7AA';
        ctx.lineWidth = 4;
        ctx.strokeRect(110, 350, 380, 380);
        ctx.drawImage(qrImg, 130, 370, 340, 340);

        ctx.fillStyle = '#EA580C';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText('Scan QR to Order Food', 300, 785);
        ctx.fillStyle = '#57534E';
        ctx.font = '15px sans-serif';
        ctx.fillText('Instant Menu & Live Kitchen Updates', 300, 818);

        callback(canvas.toDataURL('image/png'));
      };
      qrImg.src = qrDataUrl;
    };

    const logo = new Image();
    logo.crossOrigin = 'anonymous';
    logo.onload = () => finishDraw(logo);
    logo.onerror = () => finishDraw(null);
    logo.src = storeInfo?.logo_url || '/uploads/branding/logo_6ba9ba1d.png';
  }

  function downloadQrPoster() {
    renderPosterCanvas((posterUrl) => {
      const link = document.createElement('a');
      link.download = `Table-${qrTable.table_number}-QR.png`;
      link.href = posterUrl;
      link.click();
    });
  }

  function printQrPoster() {
    renderPosterCanvas((posterUrl) => {
      const win = window.open('', '_blank', 'width=500,height=750');
      if (!win) return;
      win.document.write(`
        <html>
          <head>
            <title>Table ${qrTable.table_number} QR</title>
            <style>
              * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
              body { margin: 0; display: flex; justify-content: center; align-items: center; min-height: 100vh; background: #fff; }
              img { max-width: 100%; height: auto; border-radius: 16px; }
            </style>
          </head>
          <body>
            <img src="${posterUrl}" onload="window.focus(); window.print();" />
          </body>
        </html>
      `);
      win.document.close();
    });
  }

  function addProductToModalCart(p, variant = null) {
    const vId = variant?.id || p.variants?.[0]?.id || null;
    const vName = variant?.variant_name || (p.variants?.length === 1 ? p.variants[0].variant_name : null);
    const price = variant ? variant.price_paise : (p.variants?.[0]?.price_paise ?? p.price_paise);
    const key = `${p.id}:${vId || 'base'}`;
    setCartItems((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) return prev.map((i) => (i.key === key ? { ...i, quantity: i.quantity + 1 } : i));
      return [
        ...prev,
        {
          key,
          product_id: p.id,
          variant_id: vId,
          name: vName && vName !== 'Regular' ? `${p.name} (${vName})` : p.name,
          price_paise: price,
          quantity: 1,
        },
      ];
    });
  }

  const activeSessions = selectedTable?.active_sessions || (selectedTable?.active_session ? [selectedTable.active_session] : []);
  const session = activeSessions.find((s) => s.id === selectedSessionId) || activeSessions[0] || null;
  const allItems = session ? session.kots.flatMap((k) => k.items.map((it) => ({ ...it, kot_number: k.kot_number }))) : [];
  const latestKot = session?.kots?.[session.kots.length - 1];

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
        <div className="lg:col-span-2 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shadow-sm shrink-0">
            <Armchair className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Table Management</h1>
            <p className="text-xs text-stone-500">Manage restaurant tables, orders, and dine-in service.</p>
          </div>
        </div>
        <div className={`grid gap-2 w-full ${isOwner ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          <span className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold whitespace-nowrap">
            Live: ON
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
          </span>
          <button
            onClick={() => setViewMode('floor')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              viewMode === 'floor' ? 'bg-orange-50 border-[#EA580C] text-[#EA580C]' : 'bg-white border-stone-200 text-stone-700'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" /> Floor Plan
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              viewMode === 'list' ? 'bg-orange-50 border-[#EA580C] text-[#EA580C]' : 'bg-white border-stone-200 text-stone-700'
            }`}
          >
            <List className="w-3.5 h-3.5 shrink-0" /> Table List
          </button>
          {isOwner && (
            <button
              onClick={() => {
                setTableForm({ table_number: `T-${String(tables.length + 1).padStart(2, '0')}`, capacity: 4, section: 'Main Hall', is_active: true });
                setTableModal({});
              }}
              className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold shadow-sm cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" /> Add Table
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className={`px-4 py-2.5 rounded-xl text-xs font-semibold border ${msg.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
          {msg.text}
        </div>
      )}

      <div className={tab === 'layout' ? 'grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch' : 'space-y-4'}>
        <div className={tab === 'layout' ? 'lg:col-span-2 space-y-4' : 'space-y-4'}>
          {/* 5 SUMMARY CARDS */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5">
            {[
              { label: 'Available', val: stats.available, color: 'text-emerald-700 bg-emerald-50 border-emerald-200', icon: Armchair },
              { label: 'Occupied', val: stats.occupied, color: 'text-[#EA580C] bg-orange-50 border-orange-200', icon: UtensilsCrossed },
              { label: 'Bill Pending', val: stats.bill_pending, color: 'text-blue-700 bg-blue-50 border-blue-200', icon: Receipt },
              { label: 'Reserved', val: stats.reserved, color: 'text-purple-700 bg-purple-50 border-purple-200', icon: Calendar },
              { label: 'Total Tables', val: stats.total, color: 'text-[#1E1410] bg-white border-stone-200', icon: Users },
            ].map((c) => {
              const Icon = c.icon;
              return (
                <div key={c.label} className={`rounded-xl border p-3 flex items-center gap-2.5 shadow-2xs ${c.color}`}>
                  <Icon className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium opacity-80 truncate">{c.label}</p>
                    <p className="text-xl font-extrabold leading-tight">{String(c.val).padStart(2, '0')}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* TABS */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'layout', label: 'Table Layout', icon: LayoutGrid },
              { id: 'orders', label: 'Current Orders', icon: ShoppingCart },
              { id: 'reservations', label: 'Reservations', icon: Calendar },
              { id: 'settings', label: 'Table Settings', icon: Settings },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
                    tab === t.id ? 'bg-[#EA580C] text-white shadow-sm' : 'bg-white text-stone-700 border border-stone-200 hover:bg-orange-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                </button>
              );
            })}
          </div>

          {/* LEFT: FLOOR PLAN / LIST */}
          {tab === 'layout' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-stone-600">Floor / Section:</span>
                <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white font-semibold">
                  {sections.map((s) => <option key={s} value={s}>{s === 'ALL' ? `All Sections (${tables.length})` : s}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-stone-600">
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Partial Occupied</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#EA580C]" /> Occupied</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-blue-600" /> Bill Pending</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-purple-600" /> Reserved</span>
              </div>
            </div>

            {viewMode === 'floor' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {tables.map((t) => {
                  const cfg = STATUS_CFG[getTableDisplayStatus(t)] || STATUS_CFG.AVAILABLE;
                  const isSel = selectedTable?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setSelectedId(t.id)}
                      className={`relative rounded-xl border p-3.5 text-center flex flex-col items-center gap-1.5 transition cursor-pointer ${cfg.card} ${
                        isSel ? 'ring-2 ring-[#EA580C] shadow-md' : 'hover:shadow-sm'
                      }`}
                    >
                      {t.active_session && (
                        <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#EA580C] text-white flex items-center justify-center">
                          <Bell className="w-3 h-3" />
                        </span>
                      )}
                      <Armchair className={`w-6 h-6 ${cfg.icon}`} />
                      <p className="font-extrabold text-sm text-[#1E1410]">{t.table_number}</p>
                      <p className="text-[11px] text-stone-500">
                        {t.allow_seat_sharing && t.occupied_seats > 0
                          ? `${t.occupied_seats}/${t.capacity} Seats (${t.free_seats} Free)`
                          : `${t.capacity} Seats`}
                      </p>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${cfg.badge}`}>{cfg.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
                  <tr>
                    <th className="text-left px-3 py-2">Table</th>
                    <th className="text-left px-3 py-2">Section</th>
                    <th className="text-left px-3 py-2">Seats</th>
                    <th className="text-left px-3 py-2">Status</th>
                    <th className="text-right px-3 py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {tables.map((t) => {
                    const cfg = STATUS_CFG[getTableDisplayStatus(t)] || STATUS_CFG.AVAILABLE;
                    return (
                      <tr key={t.id} onClick={() => setSelectedId(t.id)} className="hover:bg-orange-50/40 cursor-pointer">
                        <td className="px-3 py-2 font-bold">{t.table_number}</td>
                        <td className="px-3 py-2">{t.section}</td>
                        <td className="px-3 py-2">{t.capacity}</td>
                        <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cfg.badge}`}>{cfg.label}</span></td>
                        <td className="px-3 py-2 text-right font-bold">{t.active_session ? formatINR(t.active_session.grand_total_paise) : '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            </div>
          )}
        </div>

        {/* RIGHT: SELECTED TABLE DETAILS (Starts directly below Header) */}
        {tab === 'layout' && (
          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4 shadow-2xs h-full flex flex-col justify-between">
            {selectedTable ? (
              <>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center shrink-0">
                      <Armchair className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-[#1E1410]">Table {selectedTable.table_number}</h2>
                      <p className="text-[11px] text-stone-500">
                        {selectedTable.capacity} Seats · {session ? `${session.guests_count} Guests` : selectedTable.section}
                      </p>
                      {session && (
                        <p className="text-[11px] text-stone-400 flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" /> Started: {new Date(session.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${(STATUS_CFG[getTableDisplayStatus(selectedTable)] || STATUS_CFG.AVAILABLE).badge}`}>
                      {(STATUS_CFG[getTableDisplayStatus(selectedTable)] || STATUS_CFG.AVAILABLE).label}
                    </span>
                    {session?.all_paid && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        Bill Paid
                      </span>
                    )}
                  </div>
                </div>

                {selectedTable.allow_seat_sharing && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-orange-50/60 border border-orange-100 rounded-xl px-3 py-2 text-[11px]">
                    <span className="font-semibold text-[#1E1410]">
                      Seat Sharing ON · {selectedTable.free_seats} of {selectedTable.capacity} Seats Free
                    </span>
                    {session && selectedTable.free_seats > 0 && (
                      <button
                        type="button"
                        onClick={() => { setNewSessionMode(true); setCartItems([]); setGuestsCount(Math.min(2, selectedTable.free_seats)); setAddItemModal(true); }}
                        className="px-2.5 py-1 rounded-lg bg-[#EA580C] text-white font-bold cursor-pointer"
                      >
                        + New Seat Group
                      </button>
                    )}
                  </div>
                )}

                {activeSessions.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeSessions.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSessionId(s.id)}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          session?.id === s.id ? 'bg-[#1E1410] text-white border-[#1E1410]' : 'bg-white text-stone-700 border-stone-200'
                        }`}
                      >
                        Group {idx + 1} ({s.guests_count}G) · {formatINR(s.grand_total_paise)}
                      </button>
                    ))}
                  </div>
                )}

                {session ? (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#1E1410]">
                        Current Order ({latestKot?.kot_number || 'KOT'}) · {session.kots.length} KOT(s)
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">{latestKot?.status || 'ACTIVE'}</span>
                    </div>

                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {allItems.map((it, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2 text-xs p-2 rounded-xl bg-stone-50">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {it.product_image_url ? (
                              <img src={it.product_image_url} alt={it.product_name} className="w-9 h-9 rounded-lg object-cover shrink-0" />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-orange-100 text-[#EA580C] flex items-center justify-center shrink-0">
                                <UtensilsCrossed className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-[#1E1410] truncate">{it.product_name}</p>
                              <p className="text-[10px] text-stone-500">Qty: {it.quantity} · {it.kot_number}</p>
                            </div>
                          </div>
                          <span className="font-bold text-[#1E1410]">{formatINR(it.total_price_paise)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-stone-100 pt-2.5 space-y-1 text-xs">
                      <div className="flex justify-between text-stone-500"><span>Subtotal</span><span>{formatINR(session.subtotal_paise)}</span></div>
                      {(session.gst_paise || 0) > 0 && (
                        <div className="flex justify-between text-stone-500"><span>GST ({session.gst_rate_percent}%{session.tax_inclusive ? ' Incl.' : ''})</span><span>{formatINR(session.gst_paise)}</span></div>
                      )}
                      <div className="flex justify-between text-stone-500"><span>Other Charges</span><span>{formatINR(session.other_charges_paise)}</span></div>
                      <div className="flex justify-between font-extrabold text-base text-[#B91C1C] pt-1">
                        <span>Total</span><span>{formatINR(session.grand_total_paise)}</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-stone-400 py-8 text-center">No active order on this table. Click Add Item to start a dine-in session.</p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    onClick={() => { setCartItems([]); setAddItemModal(true); }}
                    className="inline-flex items-center justify-center gap-1 py-2 rounded-lg border border-orange-200 text-[#EA580C] hover:bg-orange-50 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Item
                  </button>
                  <button
                    disabled={!session}
                    onClick={() => setKotModal(true)}
                    className="inline-flex items-center justify-center gap-1 py-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print KOT
                  </button>
                  <button
                    onClick={() => openQrModal(selectedTable)}
                    className="inline-flex items-center justify-center gap-1 py-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 text-xs font-semibold cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Table QR
                  </button>
                  <button
                    onClick={() => setTab('orders')}
                    className="inline-flex items-center justify-center gap-1 py-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 text-xs font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> Details
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    disabled={!session}
                    onClick={() => generateOrSettleBill(false, billForm.payment_method)}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    <Receipt className="w-4 h-4" /> Generate Bill
                  </button>
                  <button
                    disabled={!session}
                    onClick={handleCloseTable}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    <X className="w-4 h-4" /> Close Table
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-stone-400">Select a table to view details.</p>
            )}
          </div>
        )}
      </div>

      {/* TAB 2: CURRENT ORDERS */}
      {tab === 'orders' && (
        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
          <h2 className="text-sm font-bold">Active Dine-In Table Orders</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {tables.filter((t) => t.active_session).map((t) => (
              <div key={t.id} className="p-4 rounded-xl border border-stone-200 space-y-2 text-xs">
                <div className="flex justify-between font-bold">
                  <span>Table {t.table_number}</span>
                  <span className="text-[#EA580C]">{formatINR(t.active_session.grand_total_paise)}</span>
                </div>
                <p className="text-stone-500">{t.active_session.kots.length} KOT(s) · {t.active_session.guests_count} Guests</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: RESERVATIONS */}
      {tab === 'reservations' && (
        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold">Table Reservations</h2>
            <button
              onClick={() => { setResvForm({ table_id: tables[0]?.id || '', customer_name: '', customer_phone: '', guests_count: 2, reserved_for: 'Tonight 8:00 PM' }); setResvModal(true); }}
              className="px-3.5 py-1.5 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
            >
              + New Reservation
            </button>
          </div>
          <div className="divide-y divide-stone-100 text-xs">
            {reservations.map((r) => (
              <div key={r.id} className="py-2.5 flex justify-between">
                <span><strong>Table {r.table_number}</strong> · {r.customer_name} ({r.customer_phone})</span>
                <span className="text-stone-500">{r.reserved_for} · {r.guests_count} Guests</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: TABLE SETTINGS */}
      {tab === 'settings' && (
        <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1E1410]">Configure Tables ({tables.length})</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {tables.map((t) => {
              const tableUrl = `${window.location.origin}/mamtafastfood/public?table=${encodeURIComponent(t.table_number)}`;
              return (
                <div key={t.id} className="p-4 rounded-2xl border border-stone-200 bg-orange-50/20 flex flex-col justify-between gap-3 shadow-2xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center shrink-0">
                        <Armchair className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-[#1E1410]">Table {t.table_number}</p>
                        <p className="text-[11px] text-stone-500">{t.section} · {t.capacity} Seats</p>
                      </div>
                    </div>
                    {isOwner && (
                      <button
                        onClick={() => toggleSeatSharing(t)}
                        className={`px-2.5 py-1 rounded-full border text-[10px] font-bold cursor-pointer ${
                          t.allow_seat_sharing
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-stone-100 border-stone-200 text-stone-600'
                        }`}
                      >
                        Sharing: {t.allow_seat_sharing ? 'ON' : 'OFF'}
                      </button>
                    )}
                  </div>

                  {/* Table Ordering Link */}
                  <div className="rounded-xl bg-white border border-stone-200 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                    <a
                      href={`/mamtafastfood/public?table=${encodeURIComponent(t.table_number)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#EA580C] font-medium truncate hover:underline inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">/mamtafastfood/public?table={t.table_number}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(tableUrl);
                        notify('success', `Copied link for Table ${t.table_number}`);
                      }}
                      title="Copy Link"
                      className="p-1 rounded hover:bg-stone-100 text-stone-600 shrink-0 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      onClick={() => openQrModal(t)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-orange-200 bg-white text-[#EA580C] hover:bg-orange-50 text-xs font-semibold cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" /> QR Code
                    </button>
                    {isOwner && (
                      <button
                        onClick={() => {
                          setTableForm({
                            table_number: t.table_number,
                            capacity: t.capacity,
                            section: t.section,
                            allow_seat_sharing: t.allow_seat_sharing,
                            is_active: t.is_active,
                          });
                          setTableModal(t);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-blue-600 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit Table
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ADD/EDIT TABLE MODAL */}
      {tableModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveTable} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">{tableModal.id ? 'Edit Table' : 'Add New Table'}</h2>
              <button type="button" onClick={() => setTableModal(null)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <input required placeholder="Table Number (e.g. T-09)" value={tableForm.table_number} onChange={(e) => setTableForm({ ...tableForm, table_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input required type="number" min={1} placeholder="Seating Capacity" value={tableForm.capacity} onChange={(e) => setTableForm({ ...tableForm, capacity: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input required placeholder="Section (e.g. Main Hall)" value={tableForm.section} onChange={(e) => setTableForm({ ...tableForm, section: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <label className="flex items-center gap-2 text-xs font-medium text-stone-700 pt-1">
              <input
                type="checkbox"
                checked={Boolean(tableForm.allow_seat_sharing)}
                onChange={(e) => setTableForm({ ...tableForm, allow_seat_sharing: e.target.checked })}
              />
              Allow Seat Sharing (Multiple independent bills on this table)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTableModal(null)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Save Table</button>
            </div>
          </form>
        </div>
      )}

      {/* ADD ITEM TO TABLE RIGHT DRAWER */}
      {addItemModal && selectedTable && (
        <div className="fixed inset-0 z-50 bg-black/55 flex justify-end">
          <form onSubmit={handleAddOrder} className="bg-[#FFF8F0] w-full max-w-lg h-full flex flex-col justify-between shadow-2xl overflow-hidden">
            {/* Gradient Drawer Header */}
            <div className="bg-gradient-to-r from-[#EA580C] to-[#DC2626] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-orange-100 font-semibold">Dine-In KOT</p>
                <h2 className="text-lg font-extrabold">Add Order · Table {selectedTable.table_number}</h2>
              </div>
              <button
                type="button"
                onClick={() => setAddItemModal(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Guest & Customer Info Card */}
              <div className="bg-white rounded-2xl border border-orange-200/80 p-3 shadow-2xs grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Guests</label>
                  <input type="number" min={1} value={guestsCount} onChange={(e) => setGuestsCount(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50/50 text-xs font-semibold" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Customer Name</label>
                  <input type="text" placeholder="Optional" value={dineCustomerName} onChange={(e) => setDineCustomerName(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50/50 text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">WhatsApp Number</label>
                  <input type="text" placeholder="Optional" value={dineCustomerPhone} onChange={(e) => setDineCustomerPhone(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50/50 text-xs" />
                </div>
              </div>

              {/* Colorful Structured Menu Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {products.map((p) => {
                  const variants = (p.variants || []).filter((v) => v.is_enabled !== false);
                  const foodBadge =
                    p.food_type === 'VEG'
                      ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                      : p.food_type === 'EGG'
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-red-100 text-red-700 border-red-200';
                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl border border-orange-100 p-3 shadow-2xs hover:border-orange-300 transition flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        {p.image_url ? (
                          <img src={p.image_url} alt={p.name} className="w-12 h-12 rounded-xl object-cover border border-orange-100 shrink-0" />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-orange-100 to-amber-50 flex items-center justify-center shrink-0">
                            <UtensilsCrossed className="w-5 h-5 text-[#EA580C]" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${foodBadge}`}>
                              {(p.food_type || 'NON_VEG').replace('_', '-')}
                            </span>
                            {(p.discount_percent || 0) > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
                                {p.discount_percent}% OFF
                              </span>
                            )}
                            {p.in_stock === false && (
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[9px] font-bold">
                                Out of Stock
                              </span>
                            )}
                          </div>
                          <p className="font-bold text-xs text-[#1E1410] truncate mt-0.5">{p.name}</p>
                        </div>
                      </div>

                      {variants.length > 1 ? (
                        <div className="grid grid-cols-2 gap-1.5">
                          {variants.map((v) => {
                            const pct = (v.discount_percent || 0) > 0 ? v.discount_percent : (p.discount_percent || 0);
                            const finalP = pct > 0 ? Math.round((v.price_paise * (100 - pct)) / 100) : v.price_paise;
                            return (
                              <button
                                type="button"
                                key={v.id}
                                disabled={p.in_stock === false}
                                onClick={() => addProductToModalCart(p, { ...v, price_paise: finalP })}
                                className="px-2 py-1.5 rounded-xl bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200 hover:from-[#EA580C] hover:to-[#DC2626] hover:text-white hover:border-[#EA580C] text-[11px] font-bold text-[#EA580C] transition cursor-pointer text-center disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                {v.variant_name} · {formatINR(finalP)}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        (() => {
                          const rawP = variants[0]?.price_paise ?? p.price_paise;
                          const pct = p.discount_percent || 0;
                          const finalP = pct > 0 ? Math.round((rawP * (100 - pct)) / 100) : rawP;
                          return (
                            <button
                              type="button"
                              disabled={p.in_stock === false}
                              onClick={() => addProductToModalCart(p, variants[0] ? { ...variants[0], price_paise: finalP } : null)}
                              className="w-full py-1.5 px-3 rounded-xl bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200 hover:from-[#EA580C] hover:to-[#DC2626] hover:text-white hover:border-[#EA580C] text-xs font-bold text-[#EA580C] transition cursor-pointer flex items-center justify-between disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <span>{formatINR(finalP)}</span>
                              <span className="inline-flex items-center gap-0.5">{p.in_stock === false ? 'Out of Stock' : '+ Add'}</span>
                            </button>
                          );
                        })()
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white p-4 border-t border-orange-200 space-y-3 shrink-0">
              {cartItems.length > 0 && (
                <div className="bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200 rounded-xl p-3 space-y-1.5 text-xs max-h-36 overflow-y-auto">
                  {cartItems.map((i) => (
                    <div key={i.key} className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1E1410] truncate">{i.quantity} × {i.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setCartItems((prev) => prev.map((x) => (x.key === i.key ? { ...x, quantity: x.quantity - 1 } : x)).filter((x) => x.quantity > 0))}
                          className="w-6 h-6 rounded-lg border border-orange-300 bg-white text-[#EA580C] font-bold cursor-pointer flex items-center justify-center"
                        >
                          -
                        </button>
                        <strong className="text-[#1E1410]">{formatINR(i.price_paise * i.quantity)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-600">
                  Total: <strong className="text-base text-[#EA580C]">{formatINR(cartItems.reduce((s, x) => s + x.price_paise * x.quantity, 0))}</strong>
                </span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setAddItemModal(false)} className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-bold text-stone-700 cursor-pointer">Cancel</button>
                  <button type="submit" disabled={cartItems.length === 0} className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#DC2626] text-white text-xs font-bold shadow-sm disabled:opacity-40 cursor-pointer">Send KOT</button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* GENERATE BILL MODAL */}
      {billModal && selectedTable && session && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleGenerateBill} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">Bill — Table {selectedTable.table_number}</h2>
              <button type="button" onClick={() => setBillModal(false)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <p className="text-sm">Subtotal: <strong>{formatINR(session.subtotal_paise)}</strong></p>
            <div>
              <label className="block text-xs font-semibold mb-1">Payment Method</label>
              <select value={billForm.payment_method} onChange={(e) => setBillForm({ ...billForm, payment_method: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm">
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBillModal(false)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">Settle &amp; Generate Bill</button>
            </div>
          </form>
        </div>
      )}

      {/* PRINT KOT MODAL */}
      {kotModal && selectedTable && session && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-orange-100">
            <div className="flex items-center justify-between border-b border-dashed border-stone-300 pb-3">
              <div className="flex items-center gap-3">
                <img
                  src={storeInfo?.logo_url || '/uploads/branding/logo_6ba9ba1d.png'}
                  alt="Logo"
                  className="w-12 h-12 rounded-full object-cover border border-orange-200 shrink-0"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                />
                <div>
                  <h3 className="font-extrabold text-base text-[#B91C1C]">{storeInfo?.restaurant_name || "Mamta's Fastfood"}</h3>
                  <p className="text-[11px] text-stone-500">{latestKot?.kot_number} · {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-extrabold">
                KOT · {selectedTable.table_number}
              </span>
            </div>

            <div className="rounded-xl overflow-hidden border border-orange-100">
              <table className="w-full text-xs">
                <thead className="bg-orange-50 text-[#1E1410] font-bold">
                  <tr>
                    <th className="text-left px-3 py-2">#</th>
                    <th className="text-left px-3 py-2">Item</th>
                    <th className="text-right px-3 py-2">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {allItems.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 text-stone-500">{idx + 1}</td>
                      <td className="px-3 py-2 font-semibold text-[#1E1410]">
                        {it.product_name}
                        {it.variant_name ? <span className="text-stone-500 font-normal"> ({it.variant_name})</span> : null}
                      </td>
                      <td className="px-3 py-2 text-right font-extrabold text-[#EA580C]">{it.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 print:hidden">
              <button onClick={() => setKotModal(false)} className="py-2.5 rounded-xl border border-stone-300 text-xs font-bold text-[#1E1410] cursor-pointer">Close</button>
              <button onClick={() => window.print()} className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-gradient-to-r from-[#F97316] to-[#EA580C] text-white text-xs font-bold shadow cursor-pointer">
                <Printer className="w-4 h-4" /> Print KOT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMER BILL RECEIPT MODAL */}
      {receiptData && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div id="customer-bill-print" className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 space-y-4 shadow-2xl border border-orange-100 max-h-[92vh] overflow-y-auto">
            {/* Top Header */}
            <div className="flex flex-col items-center text-center sm:flex-row sm:items-start sm:text-left sm:justify-between gap-3">
              <div className="flex flex-col items-center sm:flex-row sm:items-center gap-2.5 sm:gap-3 min-w-0">
                <img
                  src={storeInfo?.logo_url || '/uploads/branding/logo_6ba9ba1d.png'}
                  alt="Logo"
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-orange-200 shrink-0"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                />
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#B91C1C] leading-tight">
                    {storeInfo?.restaurant_name || "Mamta's Fastfood"}
                  </h2>
                  <p className="text-xs italic text-[#1E1410]">{storeInfo?.tagline || 'Har Bite Mein Swad!'}</p>
                  <p className="text-[11px] text-stone-500 mt-0.5">{storeInfo?.address || 'Main Road'}</p>
                  <p className="text-[11px] text-stone-600 font-medium">{storeInfo?.phone_number || ''}</p>
                  {(receiptData.gst_number || storeInfo?.gst_number) && (
                    <p className="text-[11px] font-bold text-[#1E1410] uppercase tracking-wide mt-0.5">
                      GSTIN: {(receiptData.gst_number || storeInfo?.gst_number).toUpperCase()}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-center justify-center gap-1.5 shrink-0 bg-orange-50/60 sm:bg-transparent px-4 py-2.5 sm:p-0 rounded-2xl border border-orange-100 sm:border-0">
                <span className="inline-block px-3 py-0.5 rounded-lg bg-orange-100 text-[#B91C1C] text-[11px] font-bold">
                  Customer Bill
                </span>
                {!receiptData.paid && upiQrUrl && (
                  <div className="flex flex-col items-center gap-1">
                    <img src={upiQrUrl} alt="UPI QR" className="w-28 h-28 sm:w-20 sm:h-20 mx-auto border border-stone-200 rounded-lg bg-white p-1" />
                    <p className="text-[10px] text-stone-600 font-semibold">Scan &amp; Pay via UPI</p>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-dashed border-stone-300 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-y-1 text-xs">
              <p><span className="text-stone-500">Bill No :</span> <strong>{receiptData.bill_no}</strong></p>
              <p><span className="text-stone-500">Order Type :</span> <strong>Dine-in</strong></p>
              <p><span className="text-stone-500">Date :</span> {receiptData.date}</p>
              <p><span className="text-stone-500">Table :</span> <strong>{receiptData.table_number}</strong> · Guests : <strong>{receiptData.guests_count}</strong></p>
            </div>

            {/* Items Table */}
            <div className="rounded-xl overflow-hidden border border-orange-100">
              <table className="w-full text-xs">
                <thead className="bg-orange-50 text-[#1E1410] font-bold">
                  <tr>
                    <th className="text-left px-3 py-2">#</th>
                    <th className="text-left px-3 py-2">Item</th>
                    <th className="text-center px-3 py-2">Qty</th>
                    <th className="text-right px-3 py-2">Rate</th>
                    <th className="text-right px-3 py-2">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {receiptData.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 text-stone-500">{idx + 1}</td>
                      <td className="px-3 py-2 font-semibold text-[#1E1410]">{it.product_name}</td>
                      <td className="px-3 py-2 text-center">{it.quantity}</td>
                      <td className="px-3 py-2 text-right">{formatINR(it.unit_price_paise)}</td>
                      <td className="px-3 py-2 text-right font-bold">{formatINR(it.total_price_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Box */}
            <div className="bg-orange-50/50 rounded-2xl p-4 space-y-1.5 text-xs border border-orange-100">
              <div className="flex justify-between"><span>Sub Total</span><span className="font-semibold">{formatINR(receiptData.subtotal_paise)}</span></div>
              {(receiptData.gst_paise || 0) > 0 && (
                <div className="flex justify-between text-stone-700">
                  <span>GST ({receiptData.gst_rate_percent}%{receiptData.tax_inclusive ? ' Incl.' : ''})</span>
                  <span className="font-semibold">{formatINR(receiptData.gst_paise)}</span>
                </div>
              )}
              <div className="flex justify-between text-emerald-700"><span>Discount</span><span>- ₹0</span></div>
              <div className="flex justify-between"><span>Other Charges</span><span>{formatINR(receiptData.other_charges_paise)}</span></div>
              <div className="flex justify-between items-center bg-orange-100/80 px-3 py-2 rounded-xl text-base font-extrabold text-[#B91C1C] mt-1">
                <span>Grand Total</span>
                <span>{formatINR(receiptData.grand_total_paise)}</span>
              </div>
            </div>

            <div className="border-t border-dashed border-stone-300 pt-3 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="text-stone-500">Payment Mode :</span>
                <span className="px-3 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 font-bold">{receiptData.payment_method}</span>
              </div>
              <span className={`inline-flex items-center gap-1 px-3 py-0.5 rounded-full border text-xs font-bold ${receiptData.paid ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-amber-50 text-amber-700 border-amber-300'}`}>
                <CheckCircle2 className="w-3.5 h-3.5" /> {receiptData.paid ? 'Paid' : 'Pending'}
              </span>
            </div>

            <p className="text-center text-xs font-bold italic text-[#B91C1C]">—— Thank You! Visit Again! ——</p>

            {confirmSettleModal && !receiptData.paid && (
              <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 print:hidden">
                <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl border border-orange-100 text-center">
                  <div className="w-12 h-12 rounded-full bg-orange-100 text-[#EA580C] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-[#1E1410]">Confirm Settle Bill</h3>
                    <p className="text-xs text-stone-600">
                      Settle bill for <strong>Table {receiptData.table_number}</strong> of{' '}
                      <strong className="text-[#B91C1C]">{formatINR(receiptData.grand_total_paise)}</strong> via{' '}
                      <strong className="text-emerald-700">{billForm.payment_method === 'UPI' ? 'UPI' : 'Cash'}</strong>?
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setConfirmSettleModal(false)}
                      className="py-2 rounded-xl border border-stone-300 text-xs font-bold text-stone-700 cursor-pointer hover:bg-stone-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmSettleModal(false);
                        generateOrSettleBill(true, billForm.payment_method);
                      }}
                      className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Confirm &amp; Settle
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!receiptData.paid && (
              <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-2.5 print:hidden">
                <p className="text-xs font-bold text-emerald-900">Settle Bill (Select Payment Method)</p>
                <div className="grid grid-cols-3 gap-2">
                  {['CASH', 'UPI'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBillForm((prev) => ({ ...prev, payment_method: m }))}
                      className={`py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                        billForm.payment_method === m
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {m === 'CASH' ? 'Cash' : 'UPI'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setConfirmSettleModal(true)}
                    className="py-2 rounded-xl bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-bold cursor-pointer shadow-sm"
                  >
                    Settle Bill
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-1 print:hidden">
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="py-2.5 rounded-xl border border-stone-300 text-xs font-bold text-[#1E1410] hover:bg-stone-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-gradient-to-r from-[#F97316] to-[#EA580C] text-white text-xs font-bold shadow cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print Bill
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `*${storeInfo?.restaurant_name || "Mamta's Fastfood"}*\nBill: ${receiptData.bill_no}\nTable: ${receiptData.table_number}\n` +
                    receiptData.items.map((it) => `• ${it.quantity}x ${it.product_name} = ${formatINR(it.total_price_paise)}`).join('\n') +
                    `\n*Grand Total: ${formatINR(receiptData.grand_total_paise)}*\nStatus: ${receiptData.paid ? `Paid (${receiptData.payment_method})` : 'Payment Pending'}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-800"
              >
                Send Bill
              </a>
            </div>
          </div>
        </div>
      )}

      {/* NEW RESERVATION MODAL */}
      {resvModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateReservation} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">New Table Reservation</h2>
              <button type="button" onClick={() => setResvModal(false)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <select required value={resvForm.table_id} onChange={(e) => setResvForm({ ...resvForm, table_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm">
              {tables.map((t) => <option key={t.id} value={t.id}>Table {t.table_number} ({t.capacity} Seats)</option>)}
            </select>
            <input required placeholder="Customer Name" value={resvForm.customer_name} onChange={(e) => setResvForm({ ...resvForm, customer_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input required placeholder="Mobile Number" value={resvForm.customer_phone} onChange={(e) => setResvForm({ ...resvForm, customer_phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <input required placeholder="Time (e.g. Today 8:30 PM)" value={resvForm.reserved_for} onChange={(e) => setResvForm({ ...resvForm, reserved_for: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResvModal(false)} className="px-4 py-2 rounded-lg border border-stone-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-sm font-semibold">Reserve</button>
            </div>
          </form>
        </div>
      )}

      {/* TABLE QR CODE POSTER MODAL */}
      {qrTable && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[#FFF8F0] rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl border border-orange-200">
            <div className="bg-gradient-to-r from-[#EA580C] to-[#DC2626] p-5 text-white text-center relative">
              <button
                type="button"
                onClick={() => setQrTable(null)}
                className="absolute top-3 right-3 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={storeInfo?.logo_url || '/uploads/branding/logo_6ba9ba1d.png'}
                alt="Logo"
                className="w-16 h-16 rounded-full object-cover bg-white ring-4 ring-amber-300/60 mx-auto mb-2"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
              <h3 className="text-lg font-extrabold">{storeInfo?.restaurant_name || "Mamta's Fastfood"}</h3>
              <p className="text-[11px] text-orange-100">{storeInfo?.tagline || 'Har Bite Mein Swad!'}</p>
            </div>

            <div className="p-6 text-center space-y-4">
              <div>
                <span className="inline-block px-4 py-1 rounded-full bg-[#1E1410] text-white text-sm font-extrabold">
                  TABLE {qrTable.table_number}
                </span>
                <p className="text-xs text-stone-500 mt-1">{qrTable.section} · {qrTable.capacity} Seats</p>
              </div>

              <div className="bg-white p-4 rounded-2xl border-2 border-orange-200 inline-block shadow-sm">
                <img src={qrDataUrl} alt={`QR Table ${qrTable.table_number}`} className="w-48 h-48 mx-auto" />
              </div>

              <div>
                <p className="text-sm font-bold text-[#EA580C]">Scan QR to View Menu &amp; Order</p>
                <p className="text-[11px] text-stone-500">Order directly from your table — no waiting!</p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={downloadQrPoster}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Download PNG
                </button>
                <button
                  type="button"
                  onClick={printQrPoster}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-bold text-[#1E1410] cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Print QR
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
