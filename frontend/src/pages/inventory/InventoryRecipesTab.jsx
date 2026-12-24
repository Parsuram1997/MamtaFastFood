import { useEffect, useState } from 'react';
import { Edit2, Plus, Trash2, X } from 'lucide-react';
import { formatINR, formatQty, invFetch } from './invHelpers';

export default function InventoryRecipesTab({ token, notify }) {
  const [recipes, setRecipes] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [invItems, setInvItems] = useState([]);
  const [units, setUnits] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({
    product_id: '',
    variant_id: '',
    yield_qty: 1,
    expected_wastage_percent: 0,
    notes: '',
    ingredients: [],
  });

  async function load() {
    try {
      const [rRes, mRes, iRes, uRes] = await Promise.all([
        invFetch('/api/inventory/recipes', token),
        invFetch('/api/inventory/recipes/menu-items', token),
        invFetch('/api/inventory/items?status=ACTIVE', token),
        invFetch('/api/inventory/units', token),
      ]);
      setRecipes(rRes);
      setMenuItems(mRes);
      setInvItems(iRes);
      setUnits(uRes.units || []);
    } catch (e) {
      notify('error', e.message);
    }
  }

  useEffect(() => { load(); }, []);

  function openNew() {
    setForm({
      product_id: menuItems[0]?.id || '',
      variant_id: '',
      yield_qty: 1,
      expected_wastage_percent: 0,
      notes: '',
      ingredients: invItems[0] ? [{ item_id: invItems[0].id, quantity: 100, unit_id: invItems[0].base_unit_id || '' }] : [],
    });
    setModal(true);
  }

  function openEdit(r) {
    setForm({
      product_id: r.product_id,
      variant_id: r.variant_id || '',
      yield_qty: r.yield_qty,
      expected_wastage_percent: r.expected_wastage_percent,
      notes: r.notes || '',
      ingredients: r.ingredients.map((i) => ({ item_id: i.item_id, quantity: i.quantity, unit_id: i.unit_id || '' })),
    });
    setModal(true);
  }

  async function saveRecipe(e) {
    e.preventDefault();
    try {
      await invFetch('/api/inventory/recipes', token, {
        method: 'POST',
        body: JSON.stringify({
          product_id: Number(form.product_id),
          variant_id: form.variant_id ? Number(form.variant_id) : null,
          yield_qty: Number(form.yield_qty || 1),
          expected_wastage_percent: Number(form.expected_wastage_percent || 0),
          notes: form.notes,
          ingredients: form.ingredients.map((i) => ({
            item_id: Number(i.item_id),
            quantity: Number(i.quantity),
            unit_id: i.unit_id ? Number(i.unit_id) : null,
          })),
        }),
      });
      notify('success', 'Recipe saved');
      setModal(false);
      load();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function deleteRecipe(id) {
    try {
      await invFetch(`/api/inventory/recipes/${id}`, token, { method: 'DELETE' });
      notify('success', 'Recipe deleted');
      load();
    } catch (err) { notify('error', err.message); }
  }

  const selectedProd = menuItems.find((m) => m.id === Number(form.product_id));

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center bg-white rounded-2xl border border-stone-200 p-4">
        <p className="text-xs text-stone-500">Map existing Menu Items with raw ingredients for auto stock deduction &amp; food cost calculation.</p>
        <button onClick={openNew} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">
          <Plus className="w-4 h-4" /> Add / Edit Recipe
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {recipes.length === 0 && (
          <div className="col-span-full bg-white rounded-2xl border border-stone-200 p-8 text-center text-xs text-stone-400">
            No recipes configured yet. Click "Add / Edit Recipe" to map a menu item.
          </div>
        )}
        {recipes.map((r) => (
          <div key={r.id} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 shadow-2xs">
            <div className="flex justify-between items-start border-b border-stone-100 pb-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#1E1410]">
                  {r.product_name} {r.variant_name ? `(${r.variant_name})` : ''}
                </h3>
                <p className="text-[11px] text-stone-500">Yield: {r.yield_qty} · Wastage: {r.expected_wastage_percent}%</p>
              </div>
              <div className="flex gap-1">
                <button onClick={() => openEdit(r)} className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 cursor-pointer"><Edit2 className="w-3.5 h-3.5" /></button>
                <button onClick={() => deleteRecipe(r.id)} className="p-1.5 rounded-lg border border-stone-200 text-red-600 hover:bg-red-50 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>

            <div className="space-y-1 text-xs">
              {r.ingredients.map((ing) => (
                <div key={ing.id} className="flex justify-between bg-stone-50 px-2.5 py-1.5 rounded-lg">
                  <span className="font-semibold">{ing.item_name}</span>
                  <span>{formatQty(ing.quantity)} {ing.unit_name} ({formatINR(ing.cost_paise)})</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-stone-100 text-[11px]">
              <div><p className="text-stone-400">Cost / Serving</p><p className="font-bold text-[#1E1410]">{formatINR(r.cost_per_serving_paise)}</p></div>
              <div><p className="text-stone-400">Selling Price</p><p className="font-bold text-[#1E1410]">{formatINR(r.selling_price_paise)}</p></div>
              <div><p className="text-stone-400">Food Cost %</p><p className="font-bold text-[#EA580C]">{r.food_cost_percent}%</p></div>
              <div><p className="text-stone-400">Profit Margin</p><p className="font-bold text-emerald-700">{formatINR(r.profit_margin_paise)}</p></div>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <form onSubmit={saveRecipe} className="bg-white rounded-l-2xl max-w-2xl w-full h-full p-6 space-y-4 overflow-y-auto text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b border-stone-100 pb-2"><h3 className="text-sm font-bold">Configure Recipe</h3><button type="button" onClick={() => setModal(false)}><X className="w-4 h-4" /></button></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Menu Item *</label>
                <select required value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value, variant_id: '' })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
                  {menuItems.map((m) => <option key={m.id} value={m.id}>{m.name} ({formatINR(m.price_paise)})</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Variant (Optional)</label>
                <select value={form.variant_id} onChange={(e) => setForm({ ...form, variant_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
                  <option value="">All / Base Product</option>
                  {(selectedProd?.variants || []).map((v) => <option key={v.id} value={v.id}>{v.variant_name} ({formatINR(v.price_paise)})</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Preparation Yield (Servings)</label>
                <input type="number" step="0.1" min="0.1" value={form.yield_qty} onChange={(e) => setForm({ ...form, yield_qty: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Expected Wastage (%)</label>
                <input type="number" step="0.5" min="0" max="90" value={form.expected_wastage_percent} onChange={(e) => setForm({ ...form, expected_wastage_percent: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold">Ingredients</span>
                <button type="button" onClick={() => setForm({ ...form, ingredients: [...form.ingredients, { item_id: invItems[0]?.id || '', quantity: 10, unit_id: invItems[0]?.base_unit_id || '' }] })} className="text-[#EA580C] font-bold cursor-pointer">+ Add Ingredient</button>
              </div>
              {form.ingredients.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-stone-50 p-2 rounded-xl">
                  <select value={row.item_id} onChange={(e) => {
                    const c = [...form.ingredients];
                    const it = invItems.find((x) => x.id === Number(e.target.value));
                    c[idx] = { ...c[idx], item_id: e.target.value, unit_id: it?.base_unit_id || '' };
                    setForm({ ...form, ingredients: c });
                  }} className="col-span-5 px-2 py-1.5 rounded-lg border border-stone-200 bg-white">
                    {invItems.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                  </select>
                  <input type="number" step="0.01" value={row.quantity} onChange={(e) => { const c = [...form.ingredients]; c[idx].quantity = e.target.value; setForm({ ...form, ingredients: c }); }} className="col-span-3 px-2 py-1.5 rounded-lg border border-stone-200 bg-white" />
                  <select value={row.unit_id} onChange={(e) => { const c = [...form.ingredients]; c[idx].unit_id = e.target.value; setForm({ ...form, ingredients: c }); }} className="col-span-3 px-2 py-1.5 rounded-lg border border-stone-200 bg-white">
                    {units.map((u) => <option key={u.id} value={u.id}>{u.short_name}</option>)}
                  </select>
                  <button type="button" onClick={() => setForm({ ...form, ingredients: form.ingredients.filter((_, i) => i !== idx) })} className="col-span-1 text-red-500 font-bold">×</button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-lg border border-stone-200">Cancel</button><button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white font-semibold">Save Recipe</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
