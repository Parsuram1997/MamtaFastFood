import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import FinanceDashboardTab from './finance/FinanceDashboardTab';
import {
  FinanceExpenseCategoriesTab,
  FinanceExpensesTab,
  FinanceIncomeTab,
} from './finance/FinanceIncomeExpensesTabs';
import {
  FinanceAccountsTab,
  FinanceRecurringTab,
  FinanceTransactionsTab,
} from './finance/FinanceAccountsTransactionsTabs';
import {
  FinancePnlTab,
  FinanceReportsTab,
  FinanceSettingsTab,
} from './finance/FinancePnlReportsSettingsTabs';

const SECTION_META = {
  dashboard: { title: 'Finance Dashboard', desc: 'Real-time income, expenses, net profit, cash balance & financial analytics.' },
  income: { title: 'Income Management', desc: 'Auto-synced restaurant sales & manual income tracking.' },
  expenses: { title: 'Expense Management', desc: 'Track shop, staff, kitchen, marketing & delivery expenses with partial payments.' },
  categories: { title: 'Expense Categories', desc: 'Manage 8 expense groups and custom expense categories.' },
  transactions: { title: 'Transaction Ledger', desc: 'Centralized ledger of all cash, UPI, bank, refund & transfer transactions.' },
  accounts: { title: 'Cash & Bank Accounts', desc: 'Manage Cash in Hand, Bank & UPI balances and internal transfers.' },
  recurring: { title: 'Recurring Expenses', desc: 'Automate rent, salaries, electricity & subscription bills.' },
  pnl: { title: 'Profit & Loss Statement', desc: 'Accurate P&L using realized sales, COGS (ingredient consumption) & expenses.' },
  reports: { title: 'Financial Reports', desc: '13 comprehensive financial reports with Excel/CSV & Print/PDF export.' },
  settings: { title: 'Finance Settings', desc: 'Configure accounting recognition policy, default accounts & approvals.' },
};

export default function FinancePage() {
  const { token, hasPermission } = useAuth();
  const perms = {
    create: hasPermission('finance', 'create'),
    edit: hasPermission('finance', 'edit'),
    del: hasPermission('finance', 'delete'),
    exp: hasPermission('finance', 'export'),
    manage: hasPermission('finance', 'manage'),
  };
  const location = useLocation();
  const [toast, setToast] = useState(null);

  const segment = location.pathname.replace(/^\/finance\/?/, '').split('/')[0] || 'dashboard';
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
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#1E1410] leading-tight">{meta.title}</h1>
            <p className="text-xs text-stone-500">{meta.desc}</p>
          </div>
        </div>
      </div>

      {activeKey === 'dashboard' && <FinanceDashboardTab token={token} notify={notify} />}
      {activeKey === 'income' && <FinanceIncomeTab token={token} notify={notify} perms={perms} />}
      {activeKey === 'expenses' && <FinanceExpensesTab token={token} notify={notify} perms={perms} />}
      {activeKey === 'categories' && <FinanceExpenseCategoriesTab token={token} notify={notify} perms={perms} />}
      {activeKey === 'transactions' && <FinanceTransactionsTab token={token} notify={notify} perms={perms} />}
      {activeKey === 'accounts' && <FinanceAccountsTab token={token} notify={notify} perms={perms} />}
      {activeKey === 'recurring' && <FinanceRecurringTab token={token} notify={notify} perms={perms} />}
      {activeKey === 'pnl' && <FinancePnlTab token={token} notify={notify} perms={perms} />}
      {activeKey === 'reports' && <FinanceReportsTab token={token} notify={notify} perms={perms} />}
      {activeKey === 'settings' && (
        perms.manage ? <FinanceSettingsTab token={token} notify={notify} /> : (
          <div className="bg-white rounded-2xl border border-red-200 p-6 text-xs font-semibold text-red-700">
            Permission denied: finance:manage is required to access Finance Settings.
          </div>
        )
      )}
    </div>
  );
}
