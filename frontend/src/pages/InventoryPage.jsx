import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Boxes } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import InventoryDashboardTab from './inventory/InventoryDashboardTab';
import InventoryItemsTab from './inventory/InventoryItemsTab';
import { InventoryCategoriesTab, InventoryUnitsTab } from './inventory/InventorySetupTabs';
import { InventoryPurchasesTab, InventorySuppliersTab } from './inventory/InventoryPurchasesSuppliersTabs';
import InventoryRecipesTab from './inventory/InventoryRecipesTab';
import {
  InventoryAdjustmentsTab,
  InventoryAuditsTab,
  InventoryMovementsTab,
  InventoryWastageTab,
} from './inventory/InventoryOperationsTabs';
import { InventoryReportsTab, InventorySettingsTab } from './inventory/InventoryReportsSettingsTabs';

const SECTION_META = {
  dashboard: { title: 'Inventory Dashboard', desc: 'Real-time stock valuation, alerts, purchases & ingredient consumption.' },
  items: { title: 'Inventory Items', desc: 'Manage raw materials, units, reorder levels, bulk import & Excel export.' },
  categories: { title: 'Inventory Categories', desc: 'Organize ingredients, packaging, spices and consumables.' },
  units: { title: 'Units Management', desc: 'Manage weight, volume, quantity units and conversion rules.' },
  purchases: { title: 'Purchase Management', desc: 'Record supplier invoices, receive stock, partial payments & returns.' },
  suppliers: { title: 'Supplier Management', desc: 'Manage vendors, GSTIN, ledgers and outstanding payments.' },
  recipes: { title: 'Recipe Management', desc: 'Map menu items to raw ingredients with automatic food cost & margin calculation.' },
  movements: { title: 'Stock Movement Ledger', desc: 'Complete audit trail of all stock in, out, consumption & adjustments.' },
  wastage: { title: 'Wastage Management', desc: 'Track expired, spoiled, or burnt stock with automatic deduction.' },
  adjustments: { title: 'Stock Adjustment', desc: 'Increase, decrease, or correct stock levels with reason tracking.' },
  audits: { title: 'Stock Audit', desc: 'Verify physical stock against system stock and apply approved adjustments.' },
  reports: { title: 'Inventory Reports', desc: '11 comprehensive inventory, valuation, food cost & supplier reports.' },
  settings: { title: 'Inventory Settings', desc: 'Configure auto stock deduction stage, negative stock, approvals & costing.' },
};

export default function InventoryPage() {
  const { token } = useAuth();
  const location = useLocation();
  const [toast, setToast] = useState(null);

  const segment = location.pathname.replace(/^\/inventory\/?/, '').split('/')[0] || 'dashboard';
  const activeKey = SECTION_META[segment] ? segment : 'dashboard';
  const meta = SECTION_META[activeKey];

  function notify(type, message) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  }

  return (
    <div className="space-y-4">
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold ${toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'}`}>
          {toast.message}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#DC2626] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Boxes className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#1E1410] leading-tight">{meta.title}</h1>
            <p className="text-xs text-stone-500">{meta.desc}</p>
          </div>
        </div>
      </div>

      {activeKey === 'dashboard' && <InventoryDashboardTab token={token} notify={notify} />}
      {activeKey === 'items' && <InventoryItemsTab token={token} notify={notify} />}
      {activeKey === 'categories' && <InventoryCategoriesTab token={token} notify={notify} />}
      {activeKey === 'units' && <InventoryUnitsTab token={token} notify={notify} />}
      {activeKey === 'purchases' && <InventoryPurchasesTab token={token} notify={notify} />}
      {activeKey === 'suppliers' && <InventorySuppliersTab token={token} notify={notify} />}
      {activeKey === 'recipes' && <InventoryRecipesTab token={token} notify={notify} />}
      {activeKey === 'movements' && <InventoryMovementsTab token={token} notify={notify} />}
      {activeKey === 'wastage' && <InventoryWastageTab token={token} notify={notify} />}
      {activeKey === 'adjustments' && <InventoryAdjustmentsTab token={token} notify={notify} />}
      {activeKey === 'audits' && <InventoryAuditsTab token={token} notify={notify} />}
      {activeKey === 'reports' && <InventoryReportsTab token={token} notify={notify} />}
      {activeKey === 'settings' && <InventorySettingsTab token={token} notify={notify} />}
    </div>
  );
}
