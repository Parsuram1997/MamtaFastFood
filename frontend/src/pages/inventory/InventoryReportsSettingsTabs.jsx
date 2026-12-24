import { useEffect, useState } from 'react';
import { Download, Printer, Save } from 'lucide-react';
import { exportRowsToCsv, invFetch } from './invHelpers';

const REPORT_TYPES = [
  { id: 'current-stock', label: 'Current Stock Report' },
  { id: 'valuation', label: 'Stock Valuation' },
  { id: 'purchases', label: 'Purchase Report' },
  { id: 'supplier-ledger', label: 'Supplier Ledger' },
  { id: 'ingredient-consumption', label: 'Ingredient Consumption' },
  { id: 'menu-consumption', label: 'Menu-wise Consumption' },
  { id: 'wastage', label: 'Wastage Report' },
  { id: 'low-stock', label: 'Low Stock Report' },
  { id: 'adjustments', label: 'Stock Adjustment Report' },
  { id: 'movements', label: 'Stock Movement Report' },
  { id: 'food-cost', label: 'Food Cost Report' },
];

export function InventoryReportsTab({ token, notify }) {
  const [reportType, setReportType] = useState('current-stock');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rows, setRows] = useState([]);

  async function load() {
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('start_date', startDate);
      if (endDate) qs.set('end_date', endDate);
      const res = await invFetch(`/api/inventory/reports/${reportType}?${qs}`, token);
      setRows(res.rows || []);
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, [reportType]);

  const cols = rows.length > 0 ? Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== 'object' || rows[0][k] === null) : [];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-bold">
            {REPORT_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs" />
          <button onClick={load} className="px-3 py-1.5 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">Apply</button>
        </div>
        <div className="flex gap-2">
          <button onClick={() => exportRowsToCsv(`${reportType}.csv`, cols, rows.map((r) => cols.map((c) => r[c])))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer"><Download className="w-3.5 h-3.5" /> Excel / CSV</button>
          <button onClick={() => window.print()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer"><Printer className="w-3.5 h-3.5" /> Print / PDF</button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr>{cols.map((c) => <th key={c} className="text-left px-3 py-2">{c.replace(/_/g, ' ')}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && <tr><td colSpan={Math.max(1, cols.length)} className="text-center py-8 text-stone-400">No records for this report.</td></tr>}
            {rows.map((r, idx) => (
              <tr key={idx}>{cols.map((c) => <td key={c} className="px-3 py-2">{c.endsWith('_paise') ? `₹${(Number(r[c] || 0) / 100).toFixed(2)}` : String(r[c] ?? '-')}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InventorySettingsTab({ token, notify }) {
  const [form, setForm] = useState(null);

  useEffect(() => {
    invFetch('/api/inventory/settings', token).then(setForm).catch((e) => notify('error', e.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/settings', token, { method: 'PUT', body: JSON.stringify(form) });
      notify('success', 'Inventory settings saved');
    } catch (err) { notify('error', err.message); }
  }

  if (!form) return <div className="p-6 text-xs text-stone-500">Loading settings...</div>;

  return (
    <form onSubmit={save} className="bg-white rounded-2xl border border-stone-200 p-6 max-w-2xl space-y-4 text-xs">
      <h3 className="text-sm font-bold text-[#1E1410]">Inventory Automation &amp; Control Settings</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          ['auto_deduction_enabled', 'Automatic Stock Deduction'],
          ['allow_negative_stock', 'Allow Negative Stock'],
          ['stock_reservation_enabled', 'Stock Reservation for Active Orders'],
          ['low_stock_alerts_enabled', 'Low Stock Alerts'],
          ['purchase_approval_required', 'Purchase Approval Required'],
          ['adjustment_approval_required', 'Adjustment Approval Required'],
          ['wastage_approval_required', 'Wastage Approval Required'],
          ['expiry_tracking_enabled', 'Expiry Tracking Enabled'],
        ].map(([key, label]) => (
          <label key={key} className="flex items-center justify-between p-3 rounded-xl border border-stone-200 cursor-pointer">
            <span className="font-semibold">{label}</span>
            <input type="checkbox" checked={Boolean(form[key])} onChange={(e) => setForm({ ...form, [key]: e.target.checked })} />
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="font-semibold block mb-1">Stock Deduction Stage</label>
          <select value={form.deduction_stage} onChange={(e) => setForm({ ...form, deduction_stage: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
            <option value="CONFIRMED">Order Confirmed / Accepted</option>
            <option value="PREPARING">Kitchen Preparing</option>
            <option value="READY_FOR_PICKUP">Order Ready</option>
            <option value="DELIVERED">Order Delivered</option>
          </select>
        </div>
        <div>
          <label className="font-semibold block mb-1">Default Costing Method</label>
          <select value={form.default_costing_method} onChange={(e) => setForm({ ...form, default_costing_method: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
            <option value="AVERAGE">Weighted Average Cost</option>
            <option value="FIFO">FIFO (Batch Order)</option>
            <option value="LATEST">Latest Purchase Price</option>
          </select>
        </div>
      </div>

      <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#EA580C] text-white font-semibold cursor-pointer">
        <Save className="w-4 h-4" /> Save Inventory Settings
      </button>
    </form>
  );
}
