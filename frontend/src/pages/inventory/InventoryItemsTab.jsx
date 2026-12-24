import { useEffect, useState } from 'react';
import { Archive, Download, Edit2, Plus, Search, Upload, X } from 'lucide-react';
import { formatINR, formatQty, invFetch } from './invHelpers';

export default function InventoryItemsTab({ token, notify }) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [sortBy, setSortBy] = useState('name');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});

  async function load() {
    try {
      const qs = new URLSearchParams({ status: statusFilter, sort_by: sortBy });
      if (search.trim()) qs.set('search', search.trim());
      if (catFilter) qs.set('category_id', catFilter);
      const [itRes, catRes, uRes, supRes] = await Promise.all([
        invFetch(`/api/inventory/items?${qs}`, token),
        invFetch('/api/inventory/categories', token),
        invFetch('/api/inventory/units', token),
        invFetch('/api/inventory/suppliers', token),
      ]);
      setItems(itRes);
      setCategories(catRes);
      setUnits(uRes.units || []);
      setSuppliers(supRes);
    } catch (e) {
      notify('error', e.message);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter, catFilter, sortBy]);

  function openNew() {
    setForm({
      name: '',
      item_code: '',
      category_id: categories[0]?.id || '',
      description: '',
      base_unit_id: units[0]?.id || '',
      purchase_unit_id: units[0]?.id || '',
      conversion_factor: 1,
      purchase_price_rs: 0,
      opening_stock: 0,
      min_stock: 0,
      max_stock: 0,
      reorder_level: 0,
      preferred_supplier_id: '',
      expiry_tracking: false,
    });
    setModal('new');
  }

  function openEdit(it) {
    setForm({
      id: it.id,
      name: it.name,
      item_code: it.item_code || '',
      category_id: it.category_id || '',
      description: it.description || '',
      base_unit_id: it.base_unit_id || '',
      purchase_unit_id: it.purchase_unit_id || '',
      conversion_factor: it.conversion_factor || 1,
      purchase_price_rs: (it.purchase_price_paise || 0) / 100,
      opening_stock: it.opening_stock || 0,
      min_stock: it.min_stock || 0,
      max_stock: it.max_stock || 0,
      reorder_level: it.reorder_level || 0,
      preferred_supplier_id: it.preferred_supplier_id || '',
      expiry_tracking: Boolean(it.expiry_tracking),
    });
    setModal('edit');
  }

  async function saveItem(e) {
    e.preventDefault();
    try {
      const payload = {
        name: form.name,
        item_code: form.item_code || null,
        category_id: form.category_id ? Number(form.category_id) : null,
        description: form.description || null,
        base_unit_id: form.base_unit_id ? Number(form.base_unit_id) : null,
        purchase_unit_id: form.purchase_unit_id ? Number(form.purchase_unit_id) : null,
        conversion_factor: Number(form.conversion_factor || 1),
        purchase_price_paise: Math.round(Number(form.purchase_price_rs || 0) * 100),
        opening_stock: Number(form.opening_stock || 0),
        min_stock: Number(form.min_stock || 0),
        max_stock: Number(form.max_stock || 0),
        reorder_level: Number(form.reorder_level || 0),
        preferred_supplier_id: form.preferred_supplier_id ? Number(form.preferred_supplier_id) : null,
        expiry_tracking: Boolean(form.expiry_tracking),
      };
      if (modal === 'edit') {
        await invFetch(`/api/inventory/items/${form.id}`, token, { method: 'PUT', body: JSON.stringify(payload) });
        notify('success', 'Inventory item updated');
      } else {
        await invFetch('/api/inventory/items', token, { method: 'POST', body: JSON.stringify(payload) });
        notify('success', 'Inventory item added');
      }
      setModal(null);
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function toggleArchive(it) {
    try {
      await invFetch(`/api/inventory/items/${it.id}/archive`, token, { method: 'PATCH' });
      notify('success', it.status === 'ACTIVE' ? 'Item archived' : 'Item restored');
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function handleBulkImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await invFetch('/api/inventory/items/import', token, { method: 'POST', body: fd });
      notify('success', `Imported ${res.imported} items`);
      load();
    } catch (err) {
      notify('error', err.message);
    }
    e.target.value = '';
  }

  async function handleExport() {
    const res = await fetch('/api/inventory/items/export', { headers: { Authorization: `Bearer ${token}` } });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inventory_items.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="Search name or code..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-stone-200 text-xs"
            />
          </div>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs">
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs">
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
            <option value="ALL">All</option>
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs">
            <option value="name">Sort: Name</option>
            <option value="stock_asc">Stock: Low to High</option>
            <option value="stock_desc">Stock: High to Low</option>
            <option value="value_desc">Value: High to Low</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-semibold cursor-pointer hover:bg-stone-50">
            <Upload className="w-3.5 h-3.5" /> Import CSV
            <input type="file" accept=".csv" onChange={handleBulkImport} className="hidden" />
          </label>
          <button onClick={handleExport} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-semibold cursor-pointer hover:bg-stone-50">
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button onClick={openNew} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer hover:bg-orange-700">
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto shadow-2xs">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr>
              <th className="text-left px-3 py-2.5">Code / Item</th>
              <th className="text-left px-3 py-2.5">Category</th>
              <th className="text-left px-3 py-2.5">Units (Base/Pur)</th>
              <th className="text-right px-3 py-2.5">Current Stock</th>
              <th className="text-right px-3 py-2.5">Min Stock</th>
              <th className="text-right px-3 py-2.5">Avg Cost</th>
              <th className="text-right px-3 py-2.5">Stock Value</th>
              <th className="text-center px-3 py-2.5">Status</th>
              <th className="text-right px-3 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {items.length === 0 && (
              <tr><td colSpan={9} className="text-center py-8 text-stone-400">No inventory items found. Click "Add Item" to get started.</td></tr>
            )}
            {items.map((it) => (
              <tr key={it.id} className="hover:bg-orange-50/30">
                <td className="px-3 py-2.5">
                  <p className="font-bold text-[#1E1410]">{it.name}</p>
                  <p className="text-[10px] text-stone-400">{it.item_code}</p>
                </td>
                <td className="px-3 py-2.5">{it.category_name}</td>
                <td className="px-3 py-2.5">{it.base_unit_name} / {it.purchase_unit_name}</td>
                <td className="px-3 py-2.5 text-right font-bold">{formatQty(it.current_stock)} {it.base_unit_name}</td>
                <td className="px-3 py-2.5 text-right">{formatQty(it.min_stock)} {it.base_unit_name}</td>
                <td className="px-3 py-2.5 text-right">{formatINR(it.average_cost_paise)}</td>
                <td className="px-3 py-2.5 text-right font-bold">{formatINR(it.stock_value_paise)}</td>
                <td className="px-3 py-2.5 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    it.stock_state === 'OUT_OF_STOCK' ? 'bg-red-100 text-red-700'
                      : it.stock_state === 'LOW_STOCK' ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {it.stock_state.replace('_', ' ')}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right space-x-1">
                  <button onClick={() => openEdit(it)} className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 cursor-pointer" title="Edit"><Edit2 className="w-3.5 h-3.5" /></button>
                  <button onClick={() => toggleArchive(it)} className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 cursor-pointer" title="Archive/Restore"><Archive className="w-3.5 h-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <form onSubmit={saveItem} className="bg-white rounded-l-2xl max-w-2xl w-full h-full p-6 space-y-4 overflow-y-auto shadow-2xl">
            <div className="flex justify-between items-center border-b border-stone-100 pb-3">
              <h3 className="text-base font-bold">{modal === 'edit' ? 'Edit Inventory Item' : 'Add Inventory Item'}</h3>
              <button type="button" onClick={() => setModal(null)}><X className="w-5 h-5 text-stone-400" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-semibold block mb-1">Item Name *</label>
                <input required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Item Code</label>
                <input value={form.item_code || ''} onChange={(e) => setForm({ ...form, item_code: e.target.value })} placeholder="Auto-generated if empty" className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Category</label>
                <select value={form.category_id || ''} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
                  <option value="">Select Category</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Preferred Supplier</label>
                <select value={form.preferred_supplier_id || ''} onChange={(e) => setForm({ ...form, preferred_supplier_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
                  <option value="">None</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Base Unit (Recipe Unit)</label>
                <select value={form.base_unit_id || ''} onChange={(e) => setForm({ ...form, base_unit_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
                  {units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.short_name})</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Purchase Unit</label>
                <select value={form.purchase_unit_id || ''} onChange={(e) => setForm({ ...form, purchase_unit_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
                  {units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.short_name})</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Conversion Factor (1 Purchase = X Base)</label>
                <input type="number" step="0.001" value={form.conversion_factor ?? 1} onChange={(e) => setForm({ ...form, conversion_factor: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Purchase Price (₹ per Purchase Unit)</label>
                <input type="number" step="0.01" value={form.purchase_price_rs ?? 0} onChange={(e) => setForm({ ...form, purchase_price_rs: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              {modal === 'new' && (
                <div>
                  <label className="font-semibold block mb-1">Opening Stock (Base Unit)</label>
                  <input type="number" step="0.01" value={form.opening_stock ?? 0} onChange={(e) => setForm({ ...form, opening_stock: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
                </div>
              )}
              <div>
                <label className="font-semibold block mb-1">Minimum Stock Alert</label>
                <input type="number" step="0.01" value={form.min_stock ?? 0} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Maximum Stock</label>
                <input type="number" step="0.01" value={form.max_stock ?? 0} onChange={(e) => setForm({ ...form, max_stock: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Reorder Level</label>
                <input type="number" step="0.01" value={form.reorder_level ?? 0} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Description</label>
                <textarea rows={2} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={Boolean(form.expiry_tracking)} onChange={(e) => setForm({ ...form, expiry_tracking: e.target.checked })} />
                Enable Expiry Tracking
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 rounded-lg border border-stone-200 text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold">Save Item</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
