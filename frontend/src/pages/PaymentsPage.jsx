import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toFixed(2).replace(/\.00$/, '')}`;
}

export default function PaymentsPage() {
  const { token } = useAuth();
  const [tab, setTab] = useState('payments');
  const [range, setRange] = useState('today');
  const [dash, setDash] = useState(null);
  const [payments, setPayments] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [reports, setReports] = useState(null);
  const [recon, setRecon] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [detailItem, setDetailItem] = useState(null);
  const [cashModal, setCashModal] = useState(null);
  const [cashNotes, setCashNotes] = useState('');
  const [upiModal, setUpiModal] = useState(null);
  const [upiRef, setUpiRef] = useState('');
  const [refundModal, setRefundModal] = useState(null);
  const [refundAmt, setRefundAmt] = useState('');
  const [refundReason, setRefundReason] = useState('');

  async function loadAll() {
    const headers = { Authorization: `Bearer ${token}` };
    const pQs = new URLSearchParams();
    pQs.set('range', range);
    if (statusFilter !== 'ALL') pQs.set('status', statusFilter);
    if (search.trim()) pQs.set('search', search.trim());

    const [dRes, pRes, rRes, repRes, recRes] = await Promise.all([
      fetch(`/api/payments/dashboard?range=${range}`, { headers }),
      fetch(`/api/payments?${pQs.toString()}`, { headers }),
      fetch('/api/payments/refunds/list', { headers }),
      fetch('/api/payments/reports/summary', { headers }),
      fetch('/api/payments/reconciliation', { headers }),
    ]);
    if (dRes.ok) setDash(await dRes.json());
    if (pRes.ok) setPayments(await pRes.json());
    if (rRes.ok) setRefunds(await rRes.json());
    if (repRes.ok) setReports(await repRes.json());
    if (recRes.ok) setRecon(await recRes.json());
  }

  useEffect(() => {
    loadAll();
  }, [token, range, statusFilter]);

  async function openDetails(id) {
    const res = await fetch(`/api/payments/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) setDetailItem(await res.json());
  }

  async function confirmCashPaid(e) {
    e.preventDefault();
    const res = await fetch(`/api/payments/${cashModal.id}/mark-cash-paid`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ notes: cashNotes || null }),
    });
    if (res.ok) {
      setCashModal(null);
      setCashNotes('');
      loadAll();
    }
  }

  async function submitUpiVerify(verified) {
    if (!upiRef.trim()) {
      alert('Enter UPI Transaction Reference');
      return;
    }
    const res = await fetch(`/api/payments/${upiModal.id}/verify-upi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ transaction_reference: upiRef.trim(), verified }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Verification failed');
      return;
    }
    setUpiModal(null);
    setUpiRef('');
    loadAll();
  }

  async function submitRefund(e) {
    e.preventDefault();
    const res = await fetch(`/api/payments/${refundModal.id}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        refund_amount_paise: Math.round(Number(refundAmt) * 100),
        reason: refundReason,
        method: refundModal.method,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Refund failed');
      return;
    }
    setRefundModal(null);
    setRefundAmt('');
    setRefundReason('');
    loadAll();
  }

  async function updateRefund(id, status) {
    const res = await fetch(`/api/payments/refunds/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status }),
    });
    if (res.ok) loadAll();
  }

  async function downloadCsv() {
    const res = await fetch('/api/payments/reports/csv', { headers: { Authorization: `Bearer ${token}` } });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mamta_payments_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E1410]">Payment Management</h1>
          <p className="text-xs text-stone-500">Cash, UPI verification, refunds &amp; reconciliation</p>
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
            { label: 'Total Collection', val: formatINR(dash.total_collection_paise) },
            { label: 'Cash Collection', val: formatINR(dash.cash_collection_paise) },
            { label: 'UPI Collection', val: formatINR(dash.upi_collection_paise) },
            { label: 'Pending Payments', val: dash.pending_payments },
            { label: 'Failed Payments', val: dash.failed_payments },
            { label: 'Total Refunds', val: formatINR(dash.total_refunds_paise) },
          ].map((c) => (
            <div key={c.label} className="bg-white rounded-xl border border-orange-100 p-4 shadow-sm">
              <p className="text-[11px] text-stone-500">{c.label}</p>
              <p className="text-xl font-bold text-[#1E1410] mt-1">{c.val}</p>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-orange-100 pb-2">
        {[
          { k: 'payments', l: `Payments (${payments.length})` },
          { k: 'refunds', l: `Refunds (${refunds.length})` },
          { k: 'reports', l: 'Reports' },
          { k: 'recon', l: 'Reconciliation' },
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

      {/* TAB 1: PAYMENTS */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'PENDING', 'PAID', 'FAILED', 'REFUNDED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                    statusFilter === st ? 'bg-[#EA580C] text-white' : 'bg-white border border-orange-200 text-stone-700'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadAll();
              }}
              className="relative"
            >
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Order ID, customer, ref..."
                className="pl-9 pr-4 py-1.5 rounded-lg border border-orange-200 bg-white text-sm"
              />
            </form>
          </div>

          <div className="bg-white rounded-xl border border-orange-100 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-orange-50/70 text-[11px] uppercase text-stone-500">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Order</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Reference</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Received By</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {payments.map((p, idx) => (
                  <tr key={p.id} className="hover:bg-orange-50/40">
                    <td className="px-3 py-2 text-stone-500 font-medium">{idx + 1}</td>
                    <td className="px-3 py-2 font-mono font-semibold">{p.order_number || `#${p.order_id}`}</td>
                    <td className="px-3 py-2">{p.customer_name}</td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5 text-[#EA580C]" /> {p.method}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-semibold">{formatINR(p.amount_paise)}</td>
                    <td className="px-3 py-2 text-stone-500">{p.transaction_reference || '-'}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${p.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-stone-500">{p.received_by_name || '-'}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button onClick={() => openDetails(p.id)} className="p-1 rounded text-stone-600 hover:bg-orange-50 cursor-pointer" title="View Details">
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {p.status === 'PENDING' && p.method === 'CASH' && (
                          <button onClick={() => setCashModal(p)} className="w-20 text-center px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer">
                            Mark Paid
                          </button>
                        )}
                        {p.status === 'PENDING' && p.method === 'UPI' && (
                          <button onClick={() => { setUpiModal(p); setUpiRef(p.transaction_reference || ''); }} className="w-20 text-center px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-semibold cursor-pointer">
                            Verify UPI
                          </button>
                        )}
                        {p.status === 'PAID' && (
                          <button onClick={() => { setRefundModal(p); setRefundAmt((p.amount_paise / 100).toString()); }} className="w-20 text-center px-2 py-1 rounded bg-stone-100 text-stone-700 text-[11px] font-semibold cursor-pointer">
                            Refund
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: REFUNDS */}
      {tab === 'refunds' && (
        <div className="bg-white rounded-xl border border-orange-100 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-orange-50/70 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Refund Amount</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {refunds.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-semibold">{r.order_number}</td>
                  <td className="px-4 py-3">{r.customer_name}</td>
                  <td className="px-4 py-3 font-semibold">{formatINR(r.refund_amount_paise)}</td>
                  <td className="px-4 py-3 text-xs text-stone-600">{r.reason}</td>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-orange-100 text-[#EA580C] text-xs font-bold">{r.status}</span></td>
                  <td className="px-4 py-3 text-right space-x-1">
                    {r.status === 'REQUESTED' && (
                      <button onClick={() => updateRefund(r.id, 'REFUNDED')} className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold cursor-pointer">
                        Confirm Refunded
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {refunds.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-stone-500">No refunds recorded.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: REPORTS */}
      {tab === 'reports' && reports && (
        <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-base font-bold">Collection Summary</h2>
            <button onClick={downloadCsv} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1410] text-white text-xs font-semibold cursor-pointer">
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div className="p-3 rounded-lg bg-orange-50/60"><p className="text-xs text-stone-500">Cash Total</p><p className="font-bold text-lg">{formatINR(reports.cash_total_paise)}</p></div>
            <div className="p-3 rounded-lg bg-orange-50/60"><p className="text-xs text-stone-500">UPI Total</p><p className="font-bold text-lg">{formatINR(reports.upi_total_paise)}</p></div>
            <div className="p-3 rounded-lg bg-orange-50/60"><p className="text-xs text-stone-500">Pending</p><p className="font-bold text-lg">{reports.pending_count}</p></div>
            <div className="p-3 rounded-lg bg-orange-50/60"><p className="text-xs text-stone-500">Failed</p><p className="font-bold text-lg">{reports.failed_count}</p></div>
          </div>
        </div>
      )}

      {/* TAB 4: RECONCILIATION */}
      {tab === 'recon' && recon && (
        <div className="bg-white rounded-xl border border-orange-100 p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div className="p-4 rounded-lg bg-emerald-50"><p className="text-xs text-stone-500">Matched</p><p className="font-bold text-xl">{recon.matched_transactions}</p></div>
          <div className="p-4 rounded-lg bg-amber-50"><p className="text-xs text-stone-500">Pending Verification</p><p className="font-bold text-xl">{recon.pending_verification}</p></div>
          <div className="p-4 rounded-lg bg-red-50"><p className="text-xs text-stone-500">Unmatched</p><p className="font-bold text-xl">{recon.unmatched_transactions}</p></div>
          <div className="p-4 rounded-lg bg-stone-50"><p className="text-xs text-stone-500">Duplicate Refs</p><p className="font-bold text-xl">{recon.duplicate_references.length}</p></div>
        </div>
      )}

      {/* Details Modal */}
      {detailItem && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center"><h2 className="text-lg font-bold">{detailItem.order_number}</h2><button onClick={() => setDetailItem(null)}><X className="w-5 h-5" /></button></div>
            <p className="text-xs text-stone-500">{detailItem.customer_name} • {detailItem.method} • {detailItem.status}</p>
            <div className="space-y-1 text-xs">
              {detailItem.items?.map((i, idx) => (
                <div key={idx} className="flex justify-between"><span>{i.quantity}x {i.product_name}</span><span>{formatINR(i.total_price_paise)}</span></div>
              ))}
            </div>
            <div className="space-y-1 text-xs border-t pt-2">
              <p className="font-bold uppercase text-stone-500">Audit Logs</p>
              {detailItem.audit_logs?.map((l) => (
                <div key={l.id} className="flex justify-between py-1 border-b border-stone-100">
                  <span>{l.action} ({l.new_status})</span>
                  <span className="text-stone-400">{new Date(l.created_at).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Cash Modal */}
      {cashModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={confirmCashPaid} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Confirm Cash Payment</h2>
            <p className="text-xs text-stone-500">Order {cashModal.order_number} — {formatINR(cashModal.amount_paise)}</p>
            <input type="text" placeholder="Optional note" value={cashNotes} onChange={(e) => setCashNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCashModal(null)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs bg-emerald-600 text-white rounded-lg font-semibold">Confirm Paid</button>
            </div>
          </form>
        </div>
      )}

      {/* UPI Modal */}
      {upiModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Verify UPI Payment</h2>
            <input type="text" placeholder="UPI Transaction Reference" value={upiRef} onChange={(e) => setUpiRef(e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setUpiModal(null)} className="px-3 py-2 text-xs border rounded-lg">Cancel</button>
              <button onClick={() => submitUpiVerify(false)} className="px-3 py-2 text-xs bg-red-600 text-white rounded-lg font-semibold">Mark Failed</button>
              <button onClick={() => submitUpiVerify(true)} className="px-3 py-2 text-xs bg-emerald-600 text-white rounded-lg font-semibold">Verify Paid</button>
            </div>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={submitRefund} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-3">
            <h2 className="text-lg font-bold">Initiate Refund</h2>
            <input type="number" required step="0.01" placeholder="Refund Amount (₹)" value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <input type="text" required placeholder="Refund Reason" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRefundModal(null)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs bg-[#EA580C] text-white rounded-lg font-semibold">Submit</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
