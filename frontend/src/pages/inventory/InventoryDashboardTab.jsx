import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  Flame,
  IndianRupee,
  PackageCheck,
  PackageX,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { formatINR, formatQty, invFetch } from './invHelpers';

export default function InventoryDashboardTab({ token, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    invFetch('/api/inventory/dashboard', token)
      .then(setData)
      .catch((e) => notify('error', e.message))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) return <div className="p-8 text-center text-sm text-stone-500">Loading Inventory Dashboard...</div>;
  if (!data) return null;

  const { kpis } = data;
  const cards = [
    { label: 'Total Inventory Items', value: kpis.total_items, icon: Boxes, cls: 'bg-orange-50 text-[#EA580C]' },
    { label: 'Total Stock Value', value: formatINR(kpis.total_stock_value_paise), icon: IndianRupee, cls: 'bg-emerald-50 text-emerald-600' },
    { label: 'Available Stock', value: kpis.available_stock_count, icon: PackageCheck, cls: 'bg-blue-50 text-blue-600' },
    { label: 'Low Stock Items', value: kpis.low_stock_count, icon: AlertTriangle, cls: 'bg-amber-50 text-amber-600' },
    { label: 'Out of Stock Items', value: kpis.out_of_stock_count, icon: PackageX, cls: 'bg-red-50 text-red-600' },
    { label: "Today's Purchases", value: formatINR(kpis.today_purchases_paise), icon: ShoppingBag, cls: 'bg-purple-50 text-purple-600' },
    { label: "Today's Consumption", value: formatINR(kpis.today_consumption_paise), icon: Flame, cls: 'bg-indigo-50 text-indigo-600' },
    { label: "Today's Wastage", value: formatINR(kpis.today_wastage_paise), icon: Trash2, cls: 'bg-rose-50 text-rose-600' },
  ];

  const maxCons = Math.max(1, ...(data.consumption_chart || []).map((c) => c.cost_paise));
  const maxVal = Math.max(1, ...(data.valuation_chart || []).map((c) => c.value_paise));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white rounded-xl border border-stone-200 p-4 flex items-center gap-3 shadow-2xs">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${c.cls}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-stone-500 truncate">{c.label}</p>
                <p className="text-lg font-extrabold text-[#1E1410]">{c.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Consumption Chart */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs">
          <h3 className="text-sm font-bold text-[#1E1410] mb-3">Inventory Consumption Chart (Last 7 Days)</h3>
          <div className="flex items-end gap-2 h-40 pt-4">
            {(data.consumption_chart || []).map((d) => {
              const pct = Math.max(4, Math.round((d.cost_paise / maxCons) * 100));
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-semibold text-stone-500">{formatINR(d.cost_paise)}</span>
                  <div className="w-full bg-orange-500/85 rounded-t-md transition-all" style={{ height: `${pct}%` }} />
                  <span className="text-[10px] text-stone-500">{d.date}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Valuation Chart */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs">
          <h3 className="text-sm font-bold text-[#1E1410] mb-3">Stock Valuation by Category</h3>
          <div className="space-y-2.5 max-h-40 overflow-y-auto pr-1">
            {(data.valuation_chart || []).length === 0 && <p className="text-xs text-stone-400">No valuation data yet.</p>}
            {(data.valuation_chart || []).map((v) => (
              <div key={v.category} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-[#1E1410]">{v.category}</span>
                  <span className="font-bold text-[#EA580C]">{formatINR(v.value_paise)}</span>
                </div>
                <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
                  <div className="h-full bg-[#EA580C] rounded-full" style={{ width: `${Math.max(3, Math.round((v.value_paise / maxVal) * 100))}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Low Stock Alerts */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs">
          <h3 className="text-sm font-bold text-[#1E1410] mb-3">Low Stock &amp; Out of Stock Alerts</h3>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {[...(data.out_of_stock_items || []), ...(data.low_stock_alerts || [])].length === 0 ? (
              <p className="text-xs text-stone-400">All items are sufficiently stocked.</p>
            ) : (
              [...(data.out_of_stock_items || []), ...(data.low_stock_alerts || [])].map((it) => (
                <div key={it.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50 border border-stone-100 text-xs">
                  <div>
                    <p className="font-bold text-[#1E1410]">{it.name}</p>
                    <p className="text-[11px] text-stone-500">Min: {formatQty(it.min_stock)} {it.base_unit_name}</p>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${it.stock_state === 'OUT_OF_STOCK' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                    {formatQty(it.current_stock)} {it.base_unit_name}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Most Consumed Ingredients */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs">
          <h3 className="text-sm font-bold text-[#1E1410] mb-3">Most Consumed Ingredients (7 Days)</h3>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {(data.most_consumed || []).length === 0 ? (
              <p className="text-xs text-stone-400">No consumption recorded yet.</p>
            ) : (
              data.most_consumed.map((m) => (
                <div key={m.item_id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50 border border-stone-100 text-xs">
                  <span className="font-bold text-[#1E1410]">{m.name}</span>
                  <div className="text-right">
                    <p className="font-bold text-[#EA580C]">{formatQty(m.qty)} {m.unit}</p>
                    <p className="text-[10px] text-stone-500">{formatINR(m.cost_paise)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Purchases */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs">
          <h3 className="text-sm font-bold text-[#1E1410] mb-3">Recent Purchases</h3>
          <div className="space-y-2">
            {(data.recent_purchases || []).length === 0 ? (
              <p className="text-xs text-stone-400">No purchases yet.</p>
            ) : (
              data.recent_purchases.map((p) => (
                <div key={p.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50 text-xs">
                  <div>
                    <p className="font-bold text-[#1E1410]">{p.invoice_number} · {p.supplier_name}</p>
                    <p className="text-[11px] text-stone-500">{p.purchase_date ? new Date(p.purchase_date).toLocaleDateString() : ''}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{formatINR(p.grand_total_paise)}</p>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">{p.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Stock Movements */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs">
          <h3 className="text-sm font-bold text-[#1E1410] mb-3">Recent Stock Movements</h3>
          <div className="space-y-2">
            {(data.recent_movements || []).length === 0 ? (
              <p className="text-xs text-stone-400">No stock movements yet.</p>
            ) : (
              data.recent_movements.map((m) => (
                <div key={m.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50 text-xs">
                  <div className="flex items-center gap-2">
                    {m.stock_in > 0 ? <ArrowUpRight className="w-4 h-4 text-emerald-600" /> : <ArrowDownRight className="w-4 h-4 text-red-600" />}
                    <div>
                      <p className="font-bold text-[#1E1410]">{m.item_name}</p>
                      <p className="text-[10px] text-stone-500">{m.transaction_type}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`font-bold ${m.stock_in > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {m.stock_in > 0 ? `+${formatQty(m.stock_in)}` : `-${formatQty(m.stock_out)}`} {m.unit}
                    </p>
                    <p className="text-[10px] text-stone-500">Bal: {formatQty(m.new_balance)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
