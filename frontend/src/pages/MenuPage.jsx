import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toFixed(2).replace(/\.00$/, '')}`;
}

const FOOD_TYPE_BADGE = {
  VEG: 'bg-emerald-100 text-emerald-800',
  NON_VEG: 'bg-red-100 text-red-800',
  EGG: 'bg-amber-100 text-amber-800',
};

export default function MenuPage() {
  const { token } = useAuth();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedCat, setSelectedCat] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Product modal state
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProd, setEditingProd] = useState(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    category_id: '',
    food_type: 'NON_VEG',
    serving_type: 'SINGLE',
    preparation_time: 15,
    short_description: '',
    detailed_description: '',
    price_inr: '',
    discount_percent: '0',
    is_available: true,
    in_stock: true,
    variants: [{ variant_name: 'Half Plate', price_inr: '', discount_percent: '0', is_enabled: true }],
  });

  // Category modal state
  const [showCatModal, setShowCatModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [catRes, prodRes] = await Promise.all([
        fetch('/api/menu/categories', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/menu/products', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (!catRes.ok || !prodRes.ok) throw new Error('Failed to load menu data');
      const [cats, prods] = await Promise.all([catRes.json(), prodRes.json()]);
      setCategories(cats);
      setProducts(prods);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [token]);

  function openNewProduct() {
    setEditingProd(null);
    setProdForm({
      name: '',
      category_id: categories[0]?.id || '',
      food_type: 'NON_VEG',
      serving_type: 'SINGLE',
      preparation_time: 15,
      short_description: '',
      detailed_description: '',
      price_inr: '',
      discount_percent: '0',
      is_available: true,
      in_stock: true,
      variants: [
        { variant_name: 'Half Plate', price_inr: '', discount_percent: '0', is_enabled: true },
        { variant_name: 'Full Plate', price_inr: '', discount_percent: '0', is_enabled: true },
      ],
    });
    setShowProdModal(true);
  }

  function openEditProduct(p) {
    setEditingProd(p);
    const mappedVariants =
      p.variants && p.variants.length > 0
        ? p.variants.map((v) => ({
            variant_name: v.variant_name,
            price_inr: (v.price_paise / 100).toString(),
            discount_percent: String(v.discount_percent || 0),
            is_enabled: v.is_enabled,
          }))
        : [{ variant_name: 'Regular', price_inr: (p.price_paise / 100).toString(), discount_percent: String(p.discount_percent || 0), is_enabled: true }];

    setProdForm({
      name: p.name,
      category_id: p.category_id,
      food_type: p.food_type || 'NON_VEG',
      serving_type: p.serving_type || 'SINGLE',
      preparation_time: p.preparation_time || 15,
      short_description: p.short_description || p.description || '',
      detailed_description: p.detailed_description || '',
      price_inr: (p.price_paise / 100).toString(),
      discount_percent: String(p.discount_percent || 0),
      is_available: p.is_available,
      in_stock: p.in_stock,
      variants: mappedVariants,
    });
    setShowProdModal(true);
  }

  function handleServingTypeChange(newType) {
    let nextVariants = prodForm.variants;
    if (newType === 'HALF_FULL') {
      nextVariants = [
        { variant_name: 'Half Plate', price_inr: prodForm.variants[0]?.price_inr || '', is_enabled: true },
        { variant_name: 'Full Plate', price_inr: prodForm.variants[1]?.price_inr || '', is_enabled: true },
      ];
    } else if (newType === 'CUSTOM' && prodForm.variants.length === 0) {
      nextVariants = [{ variant_name: 'Regular', price_inr: prodForm.price_inr || '', is_enabled: true }];
    }
    setProdForm({ ...prodForm, serving_type: newType, variants: nextVariants });
  }

  function updateVariant(idx, field, val) {
    const next = prodForm.variants.map((v, i) => (i === idx ? { ...v, [field]: val } : v));
    setProdForm({ ...prodForm, variants: next });
  }

  function addCustomVariant() {
    setProdForm({
      ...prodForm,
      variants: [...prodForm.variants, { variant_name: '', price_inr: '', discount_percent: '0', is_enabled: true }],
    });
  }

  function removeVariant(idx) {
    setProdForm({
      ...prodForm,
      variants: prodForm.variants.filter((_, i) => i !== idx),
    });
  }

  async function saveProduct(e) {
    e.preventDefault();
    let variantsPayload;
    let basePricePaise = Math.round(parseFloat(prodForm.price_inr || '0') * 100);

    if (prodForm.serving_type === 'SINGLE') {
      variantsPayload = [{ variant_name: 'Regular', price_paise: basePricePaise, discount_percent: 0, is_enabled: true, sort_order: 0 }];
    } else {
      variantsPayload = prodForm.variants.map((v, idx) => ({
        variant_name: v.variant_name.trim(),
        price_paise: Math.round(parseFloat(v.price_inr || '0') * 100),
        discount_percent: Math.min(90, Math.max(0, parseInt(v.discount_percent || '0', 10) || 0)),
        is_enabled: v.is_enabled,
        sort_order: idx,
      }));
      const enabled = variantsPayload.filter((v) => v.is_enabled);
      if (enabled.length === 0) {
        alert('At least one enabled variant is required');
        return;
      }
      basePricePaise = Math.min(...enabled.map((v) => v.price_paise));
    }

    const payload = {
      name: prodForm.name.trim(),
      category_id: Number(prodForm.category_id),
      food_type: prodForm.food_type,
      serving_type: prodForm.serving_type,
      preparation_time: Number(prodForm.preparation_time) || 15,
      short_description: prodForm.short_description.trim() || null,
      detailed_description: prodForm.detailed_description.trim() || null,
      description: prodForm.short_description.trim() || null,
      price_paise: basePricePaise,
      discount_percent: Math.min(90, Math.max(0, parseInt(prodForm.discount_percent || '0', 10) || 0)),
      is_available: prodForm.is_available,
      in_stock: prodForm.in_stock,
      variants: variantsPayload,
    };

    const url = editingProd ? `/api/menu/products/${editingProd.id}` : '/api/menu/products';
    const method = editingProd ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Failed to save product');
      return;
    }
    setShowProdModal(false);
    loadData();
  }

  async function toggleField(p, field) {
    const res = await fetch(`/api/menu/products/${p.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ [field]: !p[field] }),
    });
    if (res.ok) loadData();
  }

  async function deleteProduct(id) {
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await fetch(`/api/menu/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setDeleteTarget(null);
        loadData();
      } else {
        const data = await res.json().catch(() => ({}));
        setDeleteError(data.detail || 'Could not delete product.');
      }
    } catch {
      setDeleteError('Network error while deleting product.');
    } finally {
      setDeleting(false);
    }
  }

  async function disableProductInstead(product) {
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await fetch(`/api/menu/products/${product.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ is_available: false }),
      });
      if (res.ok) {
        setDeleteTarget(null);
        loadData();
      } else {
        const data = await res.json().catch(() => ({}));
        setDeleteError(data.detail || 'Could not disable product.');
      }
    } catch {
      setDeleteError('Network error while disabling product.');
    } finally {
      setDeleting(false);
    }
  }

  async function uploadImage(productId, file) {
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`/api/menu/products/${productId}/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    if (res.ok) loadData();
    else alert('Image upload failed');
  }

  async function saveCategory(e) {
    e.preventDefault();
    const res = await fetch('/api/menu/categories', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: catName.trim(), description: catDesc.trim() || null }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.detail || 'Failed to create category');
      return;
    }
    setCatName('');
    setCatDesc('');
    setShowCatModal(false);
    loadData();
  }

  const filteredProducts =
    selectedCat === 'ALL'
      ? products
      : products.filter((p) => String(p.category_id) === String(selectedCat));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E1410]">Menu Management</h1>
          <p className="text-xs text-stone-500">
            Master catalog synced with AiSensy WhatsApp Ordering Flow
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCatModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-orange-200 text-xs font-semibold text-stone-700 hover:bg-orange-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Category
          </button>
          <button
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#EA580C] to-[#DC2626] text-white text-xs font-semibold shadow-sm hover:opacity-95 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">
          {error}
        </div>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setSelectedCat('ALL')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
            selectedCat === 'ALL'
              ? 'bg-[#1E1410] text-white'
              : 'bg-white border border-orange-200 text-stone-700 hover:bg-orange-50'
          }`}
        >
          All ({products.length})
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setSelectedCat(c.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              String(selectedCat) === String(c.id)
                ? 'bg-[#EA580C] text-white'
                : 'bg-white border border-orange-200 text-stone-700 hover:bg-orange-50'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="text-sm text-stone-500">Loading menu...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProducts.map((p) => {
            const enabledVariants = (p.variants || []).filter((v) => v.is_enabled);
            const prices = enabledVariants.map((v) => v.price_paise);
            const minP = prices.length ? Math.min(...prices) : p.price_paise;
            const maxP = prices.length ? Math.max(...prices) : p.price_paise;

            return (
              <div
                key={p.id}
                className={`bg-white rounded-xl border p-4 shadow-sm flex flex-col justify-between gap-3 ${
                  !p.is_available ? 'opacity-60 border-stone-200' : 'border-orange-100'
                }`}
              >
                <div className="flex gap-3.5">
                  <div className="w-20 h-20 rounded-lg bg-orange-50 border border-orange-100 overflow-hidden shrink-0 flex items-center justify-center relative group">
                    {p.image_url ? (
                      <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                    ) : (
                      <UtensilsCrossed className="w-7 h-7 text-orange-300" />
                    )}
                    <label
                      title="Upload Product Image"
                      className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center cursor-pointer transition"
                    >
                      <ImagePlus className="w-5 h-5 text-white" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => uploadImage(p.id, e.target.files?.[0])}
                      />
                    </label>
                    <span className="absolute bottom-1 right-1 p-1 rounded-md bg-white/90 text-[#EA580C] shadow-xs pointer-events-none">
                      <ImagePlus className="w-3 h-3" />
                    </span>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#EA580C]">
                        {p.category_name}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          FOOD_TYPE_BADGE[p.food_type] || 'bg-stone-100 text-stone-700'
                        }`}
                      >
                        {p.food_type?.replace('_', '-')}
                      </span>
                      {(p.discount_percent || 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-600 text-white">
                          {p.discount_percent}% OFF
                        </span>
                      )}
                    </div>
                    <div className="flex items-start justify-between gap-2 mt-0.5">
                      <h3 className="font-bold text-[#1E1410] truncate">{p.name}</h3>
                      <div className="text-right shrink-0">
                        {(p.discount_percent || 0) > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs text-stone-400 line-through">
                              {minP === maxP ? formatINR(minP) : `${formatINR(minP)}–${formatINR(maxP)}`}
                            </span>
                            <span className="font-bold text-sm text-emerald-700">
                              {minP === maxP
                                ? formatINR(Math.round((minP * (100 - p.discount_percent)) / 100))
                                : `${formatINR(Math.round((minP * (100 - p.discount_percent)) / 100))}–${formatINR(Math.round((maxP * (100 - p.discount_percent)) / 100))}`}
                            </span>
                          </div>
                        ) : (
                          <span className="font-bold text-sm text-[#1E1410]">
                            {minP === maxP ? formatINR(minP) : `${formatINR(minP)} – ${formatINR(maxP)}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-stone-500 mt-1 line-clamp-2">
                      {p.short_description || p.description || 'No description'}
                    </p>
                  </div>
                </div>

                {/* Variants list */}
                {enabledVariants.length > 0 && (
                  <div className="bg-orange-50/50 rounded-lg px-3 py-2 space-y-1 text-xs">
                    {enabledVariants.map((v) => (
                      <div key={v.id || v.variant_name} className="flex justify-between text-stone-700">
                        <span>
                          {v.variant_name}
                          {(v.discount_percent || 0) > 0 && (
                            <span className="ml-1.5 text-[10px] font-bold text-emerald-700">({v.discount_percent}% OFF)</span>
                          )}
                        </span>
                        <span className="font-semibold">{formatINR(v.price_paise)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => toggleField(p, 'is_available')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        p.is_available
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {p.is_available ? 'Enabled' : 'Disabled'}
                    </button>
                    <button
                      onClick={() => toggleField(p, 'in_stock')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        p.in_stock ? 'bg-blue-100 text-blue-800' : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {p.in_stock ? 'In Stock' : 'Out of Stock'}
                    </button>
                    <span className="inline-flex items-center gap-1 text-[11px] text-stone-400 ml-1">
                      <Clock className="w-3 h-3" /> {p.preparation_time || 15}m
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditProduct(p)}
                      className="p-1.5 rounded-lg text-stone-500 hover:bg-orange-50 hover:text-[#EA580C] cursor-pointer"
                      title="Edit"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => { setDeleteError(''); setDeleteTarget(p); }}
                      className="p-1.5 rounded-lg text-stone-500 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4-Section Add/Edit Product Modal */}
      {showProdModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-lg font-bold text-[#1E1410]">
                {editingProd ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button onClick={() => setShowProdModal(false)} className="text-stone-400 hover:text-stone-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={saveProduct} className="space-y-5">
              {/* SECTION 1 */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">
                  Section 1 – Basic Information
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Product Name *</label>
                    <input
                      type="text"
                      required
                      value={prodForm.name}
                      onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Category *</label>
                    <select
                      required
                      value={prodForm.category_id}
                      onChange={(e) => setProdForm({ ...prodForm, category_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Food Type</label>
                    <select
                      value={prodForm.food_type}
                      onChange={(e) => setProdForm({ ...prodForm, food_type: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                    >
                      <option value="VEG">Veg</option>
                      <option value="NON_VEG">Non-Veg</option>
                      <option value="EGG">Egg</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Preparation Time (mins)</label>
                    <input
                      type="number"
                      min="1"
                      value={prodForm.preparation_time}
                      onChange={(e) => setProdForm({ ...prodForm, preparation_time: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 2 */}
              <div className="space-y-3 border-t border-stone-100 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">
                  Section 2 – Product Description
                </h3>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Short Description</label>
                  <input
                    type="text"
                    value={prodForm.short_description}
                    onChange={(e) => setProdForm({ ...prodForm, short_description: e.target.value })}
                    placeholder="Shown on menu cards"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Detailed Description</label>
                  <textarea
                    rows={2}
                    value={prodForm.detailed_description}
                    onChange={(e) => setProdForm({ ...prodForm, detailed_description: e.target.value })}
                    placeholder="Full details about ingredients & serving"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                  />
                </div>
              </div>

              {/* SECTION 3 */}
              <div className="space-y-3 border-t border-stone-100 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">
                  Section 3 – Pricing &amp; Variants
                </h3>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Serving Type</label>
                  <select
                    value={prodForm.serving_type}
                    onChange={(e) => handleServingTypeChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                  >
                    <option value="SINGLE">Single Price</option>
                    <option value="HALF_FULL">Half Plate / Full Plate</option>
                    <option value="CUSTOM">Custom Variants</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Discount (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="90"
                    placeholder="0"
                    value={prodForm.discount_percent}
                    onChange={(e) => setProdForm({ ...prodForm, discount_percent: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                  />
                </div>

                {prodForm.serving_type === 'SINGLE' ? (
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Price (₹) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={prodForm.price_inr}
                      onChange={(e) => setProdForm({ ...prodForm, price_inr: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    {prodForm.variants.map((v, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          required
                          placeholder="Variant (e.g. Half Plate)"
                          value={v.variant_name}
                          onChange={(e) => updateVariant(idx, 'variant_name', e.target.value)}
                          className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-sm"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          placeholder="₹ Price"
                          value={v.price_inr}
                          onChange={(e) => updateVariant(idx, 'price_inr', e.target.value)}
                          className="w-24 px-3 py-2 rounded-lg border border-stone-300 text-sm"
                        />
                        <input
                          type="number"
                          min="0"
                          max="90"
                          placeholder="% Off"
                          title="Variant Discount %"
                          value={v.discount_percent ?? '0'}
                          onChange={(e) => updateVariant(idx, 'discount_percent', e.target.value)}
                          className="w-20 px-2.5 py-2 rounded-lg border border-stone-300 text-sm"
                        />
                        <label className="inline-flex items-center gap-1 text-xs">
                          <input
                            type="checkbox"
                            checked={v.is_enabled}
                            onChange={(e) => updateVariant(idx, 'is_enabled', e.target.checked)}
                          />
                          On
                        </label>
                        {prodForm.variants.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeVariant(idx)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addCustomVariant}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#EA580C] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Custom Variant
                    </button>
                  </div>
                )}
              </div>

              {/* SECTION 4 */}
              <div className="space-y-2 border-t border-stone-100 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">
                  Section 4 – Availability
                </h3>
                <div className="flex items-center gap-6">
                  <label className="inline-flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={prodForm.is_available}
                      onChange={(e) => setProdForm({ ...prodForm, is_available: e.target.checked })}
                    />
                    Enabled
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={prodForm.in_stock}
                      onChange={(e) => setProdForm({ ...prodForm, in_stock: e.target.checked })}
                    />
                    In Stock
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setShowProdModal(false)}
                  className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
                >
                  <Check className="w-4 h-4" /> Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {showCatModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#1E1410]">Add Category</h2>
              <button onClick={() => setShowCatModal(false)} className="text-stone-400 hover:text-stone-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveCategory} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Description</label>
                <input
                  type="text"
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCatModal(false)}
                  className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1E1410]">Delete Product?</h3>
                <p className="text-xs text-stone-500">
                  Are you sure you want to delete <strong>{deleteTarget.name}</strong>? This action cannot be undone.
                </p>
              </div>
            </div>
            {deleteError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {deleteError}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => { setDeleteError(''); setDeleteTarget(null); }}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              {deleteError && deleteTarget.is_available && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => disableProductInstead(deleteTarget)}
                  className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {deleting ? 'Disabling...' : 'Disable Instead'}
                </button>
              )}
              <button
                type="button"
                disabled={deleting}
                onClick={() => deleteProduct(deleteTarget.id)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
