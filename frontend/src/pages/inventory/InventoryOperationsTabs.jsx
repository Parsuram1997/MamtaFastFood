import { useEffect, useState } from 'react';
import { Check, Download, Plus } from 'lucide-react';
import { exportRowsToCsv, formatINR, formatQty, invFetch } from './invHelpers';

export function InventoryMovementsTab({ token, notify }) {
  const [rows, setRows] = useState([]);
  const [txType, setTxType] = useState('ALL');

  async function load() {
    try {
      const qs = new URLSearchParams();
      if (txType !== 'ALL') qs.set('transaction_type', txType);
      setRows(await invFetch(`/api/inventory/movements?${qs}`, token));
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, [txType]);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-2">
        <select value={txType} onChange={(e) => setTxType(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold">
          <option value="ALL">All Transaction Types</option>
          <option value="OPENING_STOCK">Opening Stock</option>
          <option value="PURCHASE_IN">Purchase In</option>
          <option value="PURCHASE_RETURN">Purchase Return</option>
          <option value="ORDER_CONSUMPTION">Order Consumption</option>
          <option value="WASTAGE">Wastage</option>
          <option value="MANUAL_ADJUSTMENT">Manual Adjustment</option>
          <option value="RESERVATION">Reservation</option>
          <option value="RESERVATION_RELEASE">Reservation Release</option>
        </select>
        <button onClick={() => exportRowsToCsv('stock_movements.csv', ['Date', 'Item', 'Type', 'In', 'Out', 'Prev Bal', 'New Bal', 'Cost', 'Ref', 'By'], rows.map((r) => [r.created_at, r.item_name, r.transaction_type, r.stock_in, r.stock_out, r.previous_balance, r.new_balance, r.cost_paise / 100, `${r.reference_type || ''} ${r.reference_id || ''}`, r.performed_by]))} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer">
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>
      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr><th className="text-left px-3 py-2">Date</th><th className="text-left px-3 py-2">Item</th><th className="text-left px-3 py-2">Type</th><th className="text-right px-3 py-2">In</th><th className="text-right px-3 py-2">Out</th><th className="text-right px-3 py-2">Prev → New</th><th className="text-right px-3 py-2">Cost</th><th className="text-left px-3 py-2">By / Notes</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2">{r.created_at ? new Date(r.created_at).toLocaleString() : '-'}</td>
                <td className="px-3 py-2 font-bold">{r.item_name}</td>
                <td className="px-3 py-2"><span className="px-2 py-0.5 rounded bg-stone-100 text-[10px] font-bold">{r.transaction_type}</span></td>
                <td className="px-3 py-2 text-right text-emerald-700 font-bold">{r.stock_in > 0 ? `+${formatQty(r.stock_in)}` : '-'}</td>
                <td className="px-3 py-2 text-right text-red-600 font-bold">{r.stock_out > 0 ? `-${formatQty(r.stock_out)}` : '-'}</td>
                <td className="px-3 py-2 text-right">{formatQty(r.previous_balance)} → <strong>{formatQty(r.new_balance)}</strong> {r.unit}</td>
                <td className="px-3 py-2 text-right">{formatINR(r.cost_paise)}</td>
                <td className="px-3 py-2 text-stone-500">{r.performed_by} · {r.notes || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InventoryWastageTab({ token, notify }) {
  const [rows, setRows] = useState([]);
  const [items, setItems] = useState([]);
  const [units, setUnits] = useState([]);
  const [form, setForm] = useState({ item_id: '', quantity: '', unit_id: '', reason: 'SPOILED', notes: '' });

  async function load() {
    try {
      const [wRes, iRes, uRes] = await Promise.all([
        invFetch('/api/inventory/wastage', token),
        invFetch('/api/inventory/items?status=ACTIVE', token),
        invFetch('/api/inventory/units', token),
      ]);
      setRows(wRes); setItems(iRes); setUnits(uRes.units || []);
      if (iRes[0] && !form.item_id) setForm((f) => ({ ...f, item_id: iRes[0].id, unit_id: iRes[0].base_unit_id || '' }));
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, []);

  async function submitWastage(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/wastage', token, {
        method: 'POST',
        body: JSON.stringify({ item_id: Number(form.item_id), quantity: Number(form.quantity), unit_id: form.unit_id ? Number(form.unit_id) : null, reason: form.reason, notes: form.notes }),
      });
      setForm((f) => ({ ...f, quantity: '', notes: '' }));
      notify('success', 'Wastage recorded');
      load();
    } catch (err) { notify('error', err.message); }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <form onSubmit={submitWastage} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 h-fit text-xs">
        <h3 className="text-sm font-bold">Record Wastage</h3>
        <select value={form.item_id} onChange={(e) => setForm({ ...form, item_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
          {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({formatQty(i.current_stock)} {i.base_unit_name})</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input type="number" step="0.01" required placeholder="Quantity" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
          <select value={form.unit_id} onChange={(e) => setForm({ ...form, unit_id: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200">
            {units.map((u) => <option key={u.id} value={u.id}>{u.short_name}</option>)}
          </select>
        </div>
        <select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
          <option value="EXPIRED">Expired</option>
          <option value="SPOILED">Spoiled</option>
          <option value="KITCHEN_PREP">Kitchen Preparation</option>
          <option value="BURNT">Burnt Food</option>
          <option value="DAMAGED">Damaged</option>
          <option value="QUALITY_REJECTION">Quality Rejection</option>
          <option value="OTHER">Other</option>
        </select>
        <textarea rows={2} placeholder="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
        <button type="submit" className="w-full py-2 rounded-lg bg-[#EA580C] text-white font-semibold cursor-pointer">Confirm Wastage</button>
      </form>

      <div className="lg:col-span-2 bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr><th className="text-left px-3 py-2">Date</th><th className="text-left px-3 py-2">Item</th><th className="text-right px-3 py-2">Qty</th><th className="text-left px-3 py-2">Reason</th><th className="text-right px-3 py-2">Cost</th><th className="text-center px-3 py-2">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((w) => (
              <tr key={w.id}>
                <td className="px-3 py-2">{w.wastage_date ? new Date(w.wastage_date).toLocaleDateString() : '-'}</td>
                <td className="px-3 py-2 font-bold">{w.item_name}</td>
                <td className="px-3 py-2 text-right">{formatQty(w.quantity)} {w.unit_name}</td>
                <td className="px-3 py-2">{w.reason}</td>
                <td className="px-3 py-2 text-right text-red-600 font-bold">{formatINR(w.cost_paise)}</td>
                <td className="px-3 py-2 text-center">
                  {w.status === 'PENDING' ? (
                    <button onClick={async () => { await invFetch(`/api/inventory/wastage/${w.id}/approve`, token, { method: 'POST' }); load(); }} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">Approve</button>
                  ) : <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">{w.status}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InventoryAdjustmentsTab({ token, notify }) {
  const [rows, setRows] = useState([]);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ item_id: '', adjustment_type: 'INCREASE', quantity: '', reason: '', notes: '' });

  async function load() {
    try {
      const [aRes, iRes] = await Promise.all([invFetch('/api/inventory/adjustments', token), invFetch('/api/inventory/items?status=ACTIVE', token)]);
      setRows(aRes); setItems(iRes);
      if (iRes[0] && !form.item_id) setForm((f) => ({ ...f, item_id: iRes[0].id }));
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, []);

  async function submitAdj(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/adjustments', token, {
        method: 'POST',
        body: JSON.stringify({ item_id: Number(form.item_id), adjustment_type: form.adjustment_type, quantity: Number(form.quantity), reason: form.reason, notes: form.notes }),
      });
      setForm((f) => ({ ...f, quantity: '', reason: '', notes: '' }));
      notify('success', 'Stock adjustment saved');
      load();
    } catch (err) { notify('error', err.message); }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <form onSubmit={submitAdj} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 h-fit text-xs">
        <h3 className="text-sm font-bold">Stock Adjustment</h3>
        <select value={form.item_id} onChange={(e) => setForm({ ...form, item_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
          {items.map((i) => <option key={i.id} value={i.id}>{i.name} (Cur: {formatQty(i.current_stock)} {i.base_unit_name})</option>)}
        </select>
        <select value={form.adjustment_type} onChange={(e) => setForm({ ...form, adjustment_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
          <option value="INCREASE">Increase Stock</option>
          <option value="DECREASE">Decrease Stock</option>
          <option value="CORRECT">Correct Stock (Set Exact New Stock)</option>
          <option value="OPENING">Add Opening Stock</option>
        </select>
        <input type="number" step="0.01" required placeholder="Quantity" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
        <input required placeholder="Reason *" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
        <button type="submit" className="w-full py-2 rounded-lg bg-[#EA580C] text-white font-semibold cursor-pointer">Apply Adjustment</button>
      </form>

      <div className="lg:col-span-2 bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr><th className="text-left px-3 py-2">Date</th><th className="text-left px-3 py-2">Item</th><th className="text-left px-3 py-2">Type</th><th className="text-right px-3 py-2">Prev → New (Diff)</th><th className="text-left px-3 py-2">Reason</th><th className="text-center px-3 py-2">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2">{a.adjustment_date ? new Date(a.adjustment_date).toLocaleDateString() : '-'}</td>
                <td className="px-3 py-2 font-bold">{a.item_name}</td>
                <td className="px-3 py-2">{a.adjustment_type}</td>
                <td className="px-3 py-2 text-right">{formatQty(a.previous_stock)} → {formatQty(a.new_stock)} ({a.difference >= 0 ? `+${formatQty(a.difference)}` : formatQty(a.difference)})</td>
                <td className="px-3 py-2">{a.reason}</td>
                <td className="px-3 py-2 text-center">
                  {a.status === 'PENDING' ? (
                    <button onClick={async () => { await invFetch(`/api/inventory/adjustments/${a.id}/approve`, token, { method: 'POST' }); load(); }} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">Approve</button>
                  ) : <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">{a.status}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InventoryAuditsTab({ token, notify }) {
  const [audits, setAudits] = useState([]);
  const [active, setActive] = useState(null);

  async function load() {
    try {
      const res = await invFetch('/api/inventory/audits', token);
      setAudits(res);
      if (active) setActive(res.find((a) => a.id === active.id) || res[0] || null);
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, []);

  async function startAudit() {
    try {
      await invFetch('/api/inventory/audits', token, { method: 'POST', body: JSON.stringify({}) });
      notify('success', 'Stock audit started');
      load();
    } catch (e) { notify('error', e.message); }
  }

  async function saveCounts() {
    try {
      await invFetch(`/api/inventory/audits/${active.id}`, token, {
        method: 'PUT',
        body: JSON.stringify({ notes: active.notes, items: active.items.map((i) => ({ item_id: i.item_id, physical_stock: Number(i.physical_stock), notes: i.notes })) }),
      });
      notify('success', 'Physical counts saved');
      load();
    } catch (e) { notify('error', e.message); }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center bg-white rounded-2xl border border-stone-200 p-4">
        <p className="text-xs text-stone-500">Verify physical stock against system stock and apply approved adjustments.</p>
        <button onClick={startAudit} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">
          <Plus className="w-4 h-4" /> Start Stock Audit
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-3 space-y-2 h-fit">
          {audits.map((a) => (
            <button key={a.id} onClick={() => setActive(a)} className={`w-full text-left p-3 rounded-xl border text-xs cursor-pointer ${active?.id === a.id ? 'border-[#EA580C] bg-orange-50' : 'border-stone-200'}`}>
              <div className="flex justify-between font-bold"><span>{a.audit_number}</span><span>{a.status}</span></div>
              <p className="text-[10px] text-stone-500">{a.audit_date ? new Date(a.audit_date).toLocaleString() : ''}</p>
            </button>
          ))}
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-stone-200 p-4">
          {!active ? <p className="text-xs text-stone-400 text-center py-8">Select an audit or click "Start Stock Audit".</p> : (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="text-sm font-bold">{active.audit_number} ({active.status})</h3>
                <div className="flex gap-2">
                  {active.status !== 'APPROVED' && (
                    <>
                      <button onClick={saveCounts} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer">Save Counts</button>
                      <button onClick={async () => { await saveCounts(); await invFetch(`/api/inventory/audits/${active.id}/approve`, token, { method: 'POST' }); notify('success', 'Audit approved & stock adjusted'); load(); }} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"><Check className="w-3.5 h-3.5 inline mr-1" />Approve &amp; Apply</button>
                    </>
                  )}
                </div>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-stone-50 text-stone-500 text-[11px]">
                  <tr><th className="text-left px-3 py-2">Item</th><th className="text-right px-3 py-2">System</th><th className="text-right px-3 py-2">Physical</th><th className="text-right px-3 py-2">Diff</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {active.items.map((ai, idx) => (
                    <tr key={ai.id}>
                      <td className="px-3 py-2 font-bold">{ai.item_name} ({ai.unit})</td>
                      <td className="px-3 py-2 text-right">{formatQty(ai.system_stock)}</td>
                      <td className="px-3 py-2 text-right">
                        <input disabled={active.status === 'APPROVED'} type="number" step="0.01" value={ai.physical_stock} onChange={(e) => {
                          const itemsCopy = [...active.items];
                          itemsCopy[idx] = { ...itemsCopy[idx], physical_stock: e.target.value, difference: Number(e.target.value) - ai.system_stock };
                          setActive({ ...active, items: itemsCopy });
                        }} className="w-24 px-2 py-1 rounded border border-stone-200 text-right" />
                      </td>
                      <td className={`px-3 py-2 text-right font-bold ${ai.difference < 0 ? 'text-red-600' : ai.difference > 0 ? 'text-emerald-700' : ''}`}>
                        {ai.difference > 0 ? `+${formatQty(ai.difference)}` : formatQty(ai.difference)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
