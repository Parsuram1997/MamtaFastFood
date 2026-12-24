import { useEffect, useState } from 'react';
import { CheckCircle2, FileText, Plus, RotateCcw, X, XCircle } from 'lucide-react';
import { formatINR, formatQty, invFetch } from './invHelpers';

export function InventoryPurchasesTab({ token, notify }) {
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [items, setItems] = useState([]);
  const [units, setUnits] = useState([]);
  const [modal, setModal] = useState(false);
  const [returnModal, setReturnModal] = useState(null);
  const [retQty, setRetQty] = useState('');
  const [form, setForm] = useState({
    supplier_id: '',
    invoice_number: '',
    purchase_date: new Date().toISOString().slice(0, 10),
    discount_rs: 0,
    gst_rs: 0,
    additional_charges_rs: 0,
    paid_amount_rs: 0,
    payment_method: 'CASH',
    mark_received: true,
    notes: '',
    items: [],
  });

  async function load() {
    try {
      const [pRes, sRes, iRes, uRes] = await Promise.all([
        invFetch('/api/inventory/purchases', token),
        invFetch('/api/inventory/suppliers', token),
        invFetch('/api/inventory/items?status=ACTIVE', token),
        invFetch('/api/inventory/units', token),
      ]);
      setPurchases(pRes);
      setSuppliers(sRes);
      setItems(iRes);
      setUnits(uRes.units || []);
    } catch (e) {
      notify('error', e.message);
    }
  }

  useEffect(() => { load(); }, []);

  function openNew() {
    setForm({
      supplier_id: suppliers[0]?.id || '',
      invoice_number: `INV-${Date.now().toString().slice(-6)}`,
      purchase_date: new Date().toISOString().slice(0, 10),
      discount_rs: 0,
      gst_rs: 0,
      additional_charges_rs: 0,
      paid_amount_rs: 0,
      payment_method: 'CASH',
      mark_received: true,
      notes: '',
      items: items[0] ? [{ item_id: items[0].id, quantity: 1, unit_id: items[0].purchase_unit_id || items[0].base_unit_id || '', rate_rs: (items[0].purchase_price_paise || 0) / 100 }] : [],
    });
    setModal(true);
  }

  const subtotalRs = form.items.reduce((s, r) => s + Number(r.quantity || 0) * Number(r.rate_rs || 0), 0);
  const grandTotalRs = Math.max(0, subtotalRs - Number(form.discount_rs || 0) + Number(form.gst_rs || 0) + Number(form.additional_charges_rs || 0));

  async function savePurchase(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/purchases', token, {
        method: 'POST',
        body: JSON.stringify({
          supplier_id: Number(form.supplier_id),
          invoice_number: form.invoice_number,
          purchase_date: form.purchase_date,
          discount_paise: Math.round(Number(form.discount_rs || 0) * 100),
          gst_paise: Math.round(Number(form.gst_rs || 0) * 100),
          additional_charges_paise: Math.round(Number(form.additional_charges_rs || 0) * 100),
          paid_amount_paise: Math.round(Number(form.paid_amount_rs || 0) * 100),
          payment_method: form.payment_method,
          mark_received: form.mark_received,
          notes: form.notes,
          items: form.items.map((r) => ({
            item_id: Number(r.item_id),
            quantity: Number(r.quantity),
            unit_id: r.unit_id ? Number(r.unit_id) : null,
            rate_paise: Math.round(Number(r.rate_rs || 0) * 100),
          })),
        }),
      });
      notify('success', 'Purchase saved');
      setModal(false);
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function receivePurchase(id) {
    try {
      await invFetch(`/api/inventory/purchases/${id}/receive`, token, { method: 'POST' });
      notify('success', 'Stock received and inventory updated');
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function cancelPurchase(id) {
    try {
      await invFetch(`/api/inventory/purchases/${id}/cancel`, token, { method: 'POST' });
      notify('success', 'Purchase cancelled and stock reversed');
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function submitReturn(e) {
    e.preventDefault();
    try {
      await invFetch(`/api/inventory/purchases/${returnModal.purchaseId}/return`, token, {
        method: 'POST',
        body: JSON.stringify({ item_id: returnModal.item.item_id, return_quantity: Number(retQty) }),
      });
      notify('success', 'Purchase return recorded');
      setReturnModal(null);
      setRetQty('');
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center bg-white rounded-2xl border border-stone-200 p-4">
        <p className="text-xs text-stone-500">Create purchase invoices, receive stock, and manage supplier balances.</p>
        <button onClick={openNew} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">
          <Plus className="w-4 h-4" /> New Purchase
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr>
              <th className="text-left px-3 py-2.5">Invoice #</th>
              <th className="text-left px-3 py-2.5">Supplier</th>
              <th className="text-left px-3 py-2.5">Date</th>
              <th className="text-left px-3 py-2.5">Items</th>
              <th className="text-right px-3 py-2.5">Grand Total</th>
              <th className="text-right px-3 py-2.5">Paid / Balance</th>
              <th className="text-center px-3 py-2.5">Status</th>
              <th className="text-right px-3 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {purchases.length === 0 && <tr><td colSpan={8} className="text-center py-8 text-stone-400">No purchases recorded yet.</td></tr>}
            {purchases.map((p) => (
              <tr key={p.id}>
                <td className="px-3 py-2.5 font-bold">{p.invoice_number}</td>
                <td className="px-3 py-2.5">{p.supplier_name}</td>
                <td className="px-3 py-2.5">{p.purchase_date ? new Date(p.purchase_date).toLocaleDateString() : '-'}</td>
                <td className="px-3 py-2.5">
                  {p.items.map((it) => (
                    <div key={it.id} className="flex items-center gap-1.5">
                      <span>{it.item_name}: {formatQty(it.quantity)} {it.unit_name}</span>
                      {p.stock_received && p.status !== 'CANCELLED' && (
                        <button onClick={() => { setReturnModal({ purchaseId: p.id, item: it }); setRetQty('1'); }} className="text-[10px] text-orange-600 hover:underline cursor-pointer" title="Return item">
                          <RotateCcw className="w-3 h-3 inline" />
                        </button>
                      )}
                    </div>
                  ))}
                </td>
                <td className="px-3 py-2.5 text-right font-bold">{formatINR(p.grand_total_paise)}</td>
                <td className="px-3 py-2.5 text-right">
                  <span className="text-emerald-700 font-semibold">{formatINR(p.paid_amount_paise)}</span> / <span className="text-red-600 font-semibold">{formatINR(p.balance_paise)}</span>
                </td>
                <td className="px-3 py-2.5 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${p.status === 'RECEIVED' ? 'bg-emerald-100 text-emerald-700' : p.status === 'CANCELLED' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                    {p.status}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right space-x-1">
                  {!p.stock_received && p.status !== 'CANCELLED' && (
                    <button onClick={() => receivePurchase(p.id)} className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"><CheckCircle2 className="w-3 h-3 inline mr-0.5" />Receive</button>
                  )}
                  {p.status !== 'CANCELLED' && (
                    <button onClick={() => cancelPurchase(p.id)} className="px-2 py-1 rounded bg-red-50 text-red-600 text-[10px] font-bold cursor-pointer"><XCircle className="w-3 h-3 inline mr-0.5" />Cancel</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <form onSubmit={savePurchase} className="bg-white rounded-l-2xl max-w-3xl w-full h-full p-6 space-y-4 overflow-y-auto shadow-2xl">
            <div className="flex justify-between items-center border-b border-stone-100 pb-3">
              <h3 className="text-base font-bold">New Purchase Entry</h3>
              <button type="button" onClick={() => setModal(false)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="font-semibold block mb-1">Supplier *</label>
                <select required value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
                  <option value="">Select Supplier</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Invoice Number *</label>
                <input required value={form.invoice_number} onChange={(e) => setForm({ ...form, invoice_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Purchase Date</label>
                <input type="date" value={form.purchase_date} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold">Purchase Items</span>
                <button type="button" onClick={() => setForm({ ...form, items: [...form.items, { item_id: items[0]?.id || '', quantity: 1, unit_id: items[0]?.purchase_unit_id || '', rate_rs: 0 }] })} className="text-xs text-[#EA580C] font-bold cursor-pointer">+ Add Row</button>
              </div>
              {form.items.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs bg-stone-50 p-2 rounded-xl">
                  <select value={row.item_id} onChange={(e) => {
                    const copy = [...form.items];
                    const found = items.find((i) => i.id === Number(e.target.value));
                    copy[idx] = { ...copy[idx], item_id: e.target.value, unit_id: found?.purchase_unit_id || found?.base_unit_id || '', rate_rs: (found?.purchase_price_paise || 0) / 100 };
                    setForm({ ...form, items: copy });
                  }} className="col-span-4 px-2 py-1.5 rounded-lg border border-stone-200 bg-white">
                    {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                  </select>
                  <input type="number" step="0.01" placeholder="Qty" value={row.quantity} onChange={(e) => { const c = [...form.items]; c[idx].quantity = e.target.value; setForm({ ...form, items: c }); }} className="col-span-2 px-2 py-1.5 rounded-lg border border-stone-200 bg-white" />
                  <select value={row.unit_id} onChange={(e) => { const c = [...form.items]; c[idx].unit_id = e.target.value; setForm({ ...form, items: c }); }} className="col-span-2 px-2 py-1.5 rounded-lg border border-stone-200 bg-white">
                    {units.map((u) => <option key={u.id} value={u.id}>{u.short_name}</option>)}
                  </select>
                  <input type="number" step="0.01" placeholder="Rate ₹" value={row.rate_rs} onChange={(e) => { const c = [...form.items]; c[idx].rate_rs = e.target.value; setForm({ ...form, items: c }); }} className="col-span-3 px-2 py-1.5 rounded-lg border border-stone-200 bg-white" />
                  <button type="button" onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })} className="col-span-1 text-red-500 font-bold">×</button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <div><label className="font-semibold block mb-1">Discount (₹)</label><input type="number" step="0.01" value={form.discount_rs} onChange={(e) => setForm({ ...form, discount_rs: e.target.value })} className="w-full px-2 py-1.5 rounded-lg border border-stone-200" /></div>
              <div><label className="font-semibold block mb-1">GST (₹)</label><input type="number" step="0.01" value={form.gst_rs} onChange={(e) => setForm({ ...form, gst_rs: e.target.value })} className="w-full px-2 py-1.5 rounded-lg border border-stone-200" /></div>
              <div><label className="font-semibold block mb-1">Other Charges (₹)</label><input type="number" step="0.01" value={form.additional_charges_rs} onChange={(e) => setForm({ ...form, additional_charges_rs: e.target.value })} className="w-full px-2 py-1.5 rounded-lg border border-stone-200" /></div>
              <div><label className="font-semibold block mb-1">Paid Amount (₹)</label><input type="number" step="0.01" value={form.paid_amount_rs} onChange={(e) => setForm({ ...form, paid_amount_rs: e.target.value })} className="w-full px-2 py-1.5 rounded-lg border border-stone-200" /></div>
              <div><label className="font-semibold block mb-1">Method</label><select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className="w-full px-2 py-1.5 rounded-lg border border-stone-200"><option value="CASH">Cash</option><option value="UPI">UPI</option></select></div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-orange-50 px-4 py-2.5 rounded-xl text-xs">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={form.mark_received} onChange={(e) => setForm({ ...form, mark_received: e.target.checked })} />
                Mark as Received (Add Stock Now)
              </label>
              <span className="text-sm font-extrabold text-[#B91C1C]">Grand Total: ₹{grandTotalRs.toFixed(2)}</span>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-lg border border-stone-200 text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold">Save Purchase</button>
            </div>
          </form>
        </div>
      )}

      {returnModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitReturn} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Return {returnModal.item.item_name}</h3>
            <input type="number" step="0.01" required value={retQty} onChange={(e) => setRetQty(e.target.value)} placeholder="Return quantity" className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReturnModal(null)} className="px-3 py-1.5 rounded-lg border border-stone-200">Cancel</button>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#EA580C] text-white font-semibold">Confirm Return</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function InventorySuppliersTab({ token, notify }) {
  const [suppliers, setSuppliers] = useState([]);
  const [modal, setModal] = useState(false);
  const [ledger, setLedger] = useState(null);
  const [payAmt, setPayAmt] = useState('');
  const [form, setForm] = useState({ name: '', business_name: '', mobile_number: '', whatsapp_number: '', address: '', gstin: '', opening_balance_rs: 0, notes: '' });

  async function load() {
    try { setSuppliers(await invFetch('/api/inventory/suppliers', token)); } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, []);

  async function saveSupplier(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/suppliers', token, {
        method: 'POST',
        body: JSON.stringify({ ...form, opening_balance_paise: Math.round(Number(form.opening_balance_rs || 0) * 100) }),
      });
      notify('success', 'Supplier saved');
      setModal(false);
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function openLedger(supId) {
    try {
      setLedger(await invFetch(`/api/inventory/suppliers/${supId}/ledger`, token));
    } catch (e) { notify('error', e.message); }
  }

  async function paySupplier(e) {
    e.preventDefault();
    try {
      await invFetch(`/api/inventory/suppliers/${ledger.supplier.id}/payments`, token, {
        method: 'POST',
        body: JSON.stringify({ amount_paise: Math.round(Number(payAmt) * 100), payment_method: 'CASH' }),
      });
      setPayAmt('');
      notify('success', 'Payment recorded');
      openLedger(ledger.supplier.id);
      load();
    } catch (e) { notify('error', e.message); }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center bg-white rounded-2xl border border-stone-200 p-4">
        <p className="text-xs text-stone-500">Manage suppliers, GSTIN, purchase history &amp; outstanding balances.</p>
        <button onClick={() => setModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">
          <Plus className="w-4 h-4" /> Add Supplier
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr>
              <th className="text-left px-3 py-2.5">Supplier / Business</th>
              <th className="text-left px-3 py-2.5">Mobile / WhatsApp</th>
              <th className="text-left px-3 py-2.5">GSTIN</th>
              <th className="text-right px-3 py-2.5">Purchases</th>
              <th className="text-right px-3 py-2.5">Paid</th>
              <th className="text-right px-3 py-2.5">Outstanding</th>
              <th className="text-right px-3 py-2.5">Ledger</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {suppliers.map((s) => (
              <tr key={s.id}>
                <td className="px-3 py-2.5"><p className="font-bold">{s.name}</p><p className="text-[10px] text-stone-400">{s.business_name}</p></td>
                <td className="px-3 py-2.5">{s.mobile_number}</td>
                <td className="px-3 py-2.5 font-mono">{s.gstin || '-'}</td>
                <td className="px-3 py-2.5 text-right">{formatINR(s.total_purchases_paise)}</td>
                <td className="px-3 py-2.5 text-right text-emerald-700 font-semibold">{formatINR(s.total_paid_paise)}</td>
                <td className="px-3 py-2.5 text-right text-red-600 font-bold">{formatINR(s.outstanding_paise)}</td>
                <td className="px-3 py-2.5 text-right">
                  <button onClick={() => openLedger(s.id)} className="px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-50 font-semibold cursor-pointer"><FileText className="w-3 h-3 inline mr-1" />Ledger</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <form onSubmit={saveSupplier} className="bg-white rounded-l-2xl max-w-lg w-full h-full p-6 space-y-3 text-xs overflow-y-auto shadow-2xl">
            <div className="flex justify-between items-center border-b border-stone-100 pb-2"><h3 className="text-sm font-bold">Add Supplier</h3><button type="button" onClick={() => setModal(false)}><X className="w-4 h-4" /></button></div>
            <div className="grid grid-cols-2 gap-2.5">
              <input required placeholder="Supplier Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              <input placeholder="Business Name" value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              <input required placeholder="Mobile Number *" value={form.mobile_number} onChange={(e) => setForm({ ...form, mobile_number: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              <input placeholder="WhatsApp Number" value={form.whatsapp_number} onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              <input placeholder="GSTIN" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-lg border border-stone-200 font-mono" />
              <input type="number" step="0.01" placeholder="Opening Balance ₹" value={form.opening_balance_rs} onChange={(e) => setForm({ ...form, opening_balance_rs: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="col-span-2 px-3 py-2 rounded-lg border border-stone-200" />
            </div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-lg border border-stone-200">Cancel</button><button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white font-semibold">Save</button></div>
          </form>
        </div>
      )}

      {ledger && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto text-xs">
            <div className="flex justify-between items-center border-b border-stone-100 pb-2"><h3 className="text-sm font-bold">Ledger — {ledger.supplier.name}</h3><button onClick={() => setLedger(null)}><X className="w-4 h-4" /></button></div>
            <form onSubmit={paySupplier} className="flex gap-2">
              <input type="number" step="0.01" required value={payAmt} onChange={(e) => setPayAmt(e.target.value)} placeholder="Record payment ₹" className="flex-1 px-3 py-1.5 rounded-lg border border-stone-200" />
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Pay</button>
            </form>
            <div>
              <h4 className="font-bold mb-1">Invoices</h4>
              {ledger.purchases.map((p) => (
                <div key={p.id} className="flex justify-between py-1 border-b border-stone-100"><span>{p.invoice_number} ({p.status})</span><span>Total: {formatINR(p.grand_total_paise)} · Bal: {formatINR(p.balance_paise)}</span></div>
              ))}
            </div>
            <div>
              <h4 className="font-bold mb-1">Payments</h4>
              {ledger.payments.map((pm) => (
                <div key={pm.id} className="flex justify-between py-1 border-b border-stone-100"><span>{pm.payment_method} {pm.reference_no || ''}</span><span className="text-emerald-700 font-bold">{formatINR(pm.amount_paise)}</span></div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
