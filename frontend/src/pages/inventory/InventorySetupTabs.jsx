import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { invFetch } from './invHelpers';

export function InventoryCategoriesTab({ token, notify }) {
  const [cats, setCats] = useState([]);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  async function load() {
    try {
      setCats(await invFetch('/api/inventory/categories', token));
    } catch (e) {
      notify('error', e.message);
    }
  }

  useEffect(() => { load(); }, []);

  async function addCat(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/categories', token, { method: 'POST', body: JSON.stringify({ name, description: desc }) });
      setName('');
      setDesc('');
      notify('success', 'Category added');
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function removeCat(id) {
    try {
      await invFetch(`/api/inventory/categories/${id}`, token, { method: 'DELETE' });
      notify('success', 'Category deleted');
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <form onSubmit={addCat} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 h-fit">
        <h3 className="text-sm font-bold">Add Inventory Category</h3>
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Category Name" className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs" />
        <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Description (optional)" className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs" />
        <button type="submit" className="w-full py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" /> Add Category
        </button>
      </form>

      <div className="lg:col-span-2 bg-white rounded-2xl border border-stone-200 overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr>
              <th className="text-left px-4 py-2.5">Category Name</th>
              <th className="text-left px-4 py-2.5">Description</th>
              <th className="text-center px-4 py-2.5">Items</th>
              <th className="text-right px-4 py-2.5">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {cats.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2.5 font-bold">{c.name}</td>
                <td className="px-4 py-2.5 text-stone-500">{c.description || '-'}</td>
                <td className="px-4 py-2.5 text-center font-semibold">{c.items_count}</td>
                <td className="px-4 py-2.5 text-right">
                  <button onClick={() => removeCat(c.id)} className="p-1.5 rounded-lg border border-stone-200 text-red-600 hover:bg-red-50 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InventoryUnitsTab({ token, notify }) {
  const [data, setData] = useState({ units: [], conversions: [] });
  const [uForm, setUForm] = useState({ name: '', short_name: '', unit_type: 'QUANTITY', is_base: false });
  const [cForm, setCForm] = useState({ from_unit_id: '', to_unit_id: '', factor: 1 });

  async function load() {
    try {
      const res = await invFetch('/api/inventory/units', token);
      setData(res);
      if (res.units?.length >= 2 && !cForm.from_unit_id) {
        setCForm({ from_unit_id: res.units[0].id, to_unit_id: res.units[1].id, factor: 1 });
      }
    } catch (e) {
      notify('error', e.message);
    }
  }

  useEffect(() => { load(); }, []);

  async function addUnit(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/units', token, { method: 'POST', body: JSON.stringify(uForm) });
      setUForm({ name: '', short_name: '', unit_type: 'QUANTITY', is_base: false });
      notify('success', 'Unit added');
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function addConversion(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/conversions', token, {
        method: 'POST',
        body: JSON.stringify({
          from_unit_id: Number(cForm.from_unit_id),
          to_unit_id: Number(cForm.to_unit_id),
          factor: Number(cForm.factor),
        }),
      });
      notify('success', 'Conversion saved');
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4">
        <h3 className="text-sm font-bold">Units (Weight, Volume, Quantity)</h3>
        <form onSubmit={addUnit} className="grid grid-cols-2 gap-2 text-xs">
          <input required value={uForm.name} onChange={(e) => setUForm({ ...uForm, name: e.target.value })} placeholder="Unit Name (e.g. Kilogram)" className="px-3 py-1.5 rounded-lg border border-stone-200" />
          <input required value={uForm.short_name} onChange={(e) => setUForm({ ...uForm, short_name: e.target.value })} placeholder="Short (e.g. KG)" className="px-3 py-1.5 rounded-lg border border-stone-200" />
          <select value={uForm.unit_type} onChange={(e) => setUForm({ ...uForm, unit_type: e.target.value })} className="px-3 py-1.5 rounded-lg border border-stone-200">
            <option value="WEIGHT">Weight</option>
            <option value="VOLUME">Volume</option>
            <option value="QUANTITY">Quantity</option>
          </select>
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#EA580C] text-white font-semibold cursor-pointer">Add Unit</button>
        </form>
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 text-[11px]">
            <tr><th className="text-left px-3 py-2">Name</th><th className="text-left px-3 py-2">Short</th><th className="text-left px-3 py-2">Type</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {data.units.map((u) => (
              <tr key={u.id}><td className="px-3 py-2 font-semibold">{u.name}</td><td className="px-3 py-2">{u.short_name}</td><td className="px-3 py-2">{u.unit_type}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4">
        <h3 className="text-sm font-bold">Unit Conversions</h3>
        <form onSubmit={addConversion} className="grid grid-cols-3 gap-2 text-xs">
          <select value={cForm.from_unit_id} onChange={(e) => setCForm({ ...cForm, from_unit_id: e.target.value })} className="px-2 py-1.5 rounded-lg border border-stone-200">
            {data.units.map((u) => <option key={u.id} value={u.id}>1 {u.short_name}</option>)}
          </select>
          <input type="number" step="0.001" required value={cForm.factor} onChange={(e) => setCForm({ ...cForm, factor: e.target.value })} placeholder="Factor" className="px-2 py-1.5 rounded-lg border border-stone-200" />
          <select value={cForm.to_unit_id} onChange={(e) => setCForm({ ...cForm, to_unit_id: e.target.value })} className="px-2 py-1.5 rounded-lg border border-stone-200">
            {data.units.map((u) => <option key={u.id} value={u.id}>{u.short_name}</option>)}
          </select>
          <button type="submit" className="col-span-3 py-1.5 rounded-lg bg-[#EA580C] text-white font-semibold cursor-pointer">Save Conversion</button>
        </form>
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 text-[11px]">
            <tr><th className="text-left px-3 py-2">Conversion Rule</th><th className="text-right px-3 py-2">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {data.conversions.map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2 font-semibold">1 {c.from_unit_name} = {c.factor} {c.to_unit_name}</td>
                <td className="px-3 py-2 text-right">
                  <button onClick={async () => { await invFetch(`/api/inventory/conversions/${c.id}`, token, { method: 'DELETE' }); load(); }} className="text-red-600 hover:underline cursor-pointer">Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
