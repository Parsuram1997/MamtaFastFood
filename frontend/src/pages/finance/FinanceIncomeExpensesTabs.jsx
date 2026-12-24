import { useEffect, useState } from 'react';
import {
  Building2,
  ChefHat,
  CreditCard,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Landmark,
  Megaphone,
  Plus,
  Search,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { exportRowsToCsv, formatINR, invFetch } from '../inventory/invHelpers';

export function FinanceIncomeTab({ token, notify, perms = {} }) {
  const [rows, setRows] = useState([]);
  const [cats, setCats] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('ALL');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ title: '', category_id: '', source: 'OTHER_INCOME', amount_rs: '', payment_method: 'CASH', account_id: '', received_from: '', reference_number: '', description: '' });

  async function load() {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (source !== 'ALL') qs.set('source', source);
      const [iRes, cRes, aRes] = await Promise.all([
        invFetch(`/api/finance/incomes?${qs}`, token),
        invFetch('/api/finance/income-categories', token),
        invFetch('/api/finance/accounts', token),
      ]);
      setRows(iRes); setCats(cRes); setAccounts(aRes);
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, [source]);

  async function saveIncome(e) {
    e.preventDefault();
    try {
      await invFetch('/api/finance/incomes', token, {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          category_id: form.category_id ? Number(form.category_id) : null,
          source: form.source,
          amount_paise: Math.round(Number(form.amount_rs) * 100),
          payment_method: form.payment_method,
          account_id: form.account_id ? Number(form.account_id) : null,
          received_from: form.received_from,
          reference_number: form.reference_number,
          description: form.description,
        }),
      });
      notify('success', 'Income recorded');
      setModal(false);
      load();
    } catch (err) { notify('error', err.message); }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="Search title, party, ref..." className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-stone-200 text-xs" />
          </div>
          <select value={source} onChange={(e) => setSource(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs">
            <option value="ALL">All Sources</option>
            <option value="DINE_IN">Dine-In</option>
            <option value="TAKEAWAY">Takeaway</option>
            <option value="WHATSAPP">WhatsApp Orders</option>
            <option value="ONLINE_DELIVERY">Online Delivery</option>
            <option value="CATERING">Catering</option>
            <option value="OTHER_INCOME">Other Income</option>
          </select>
        </div>
        <div className="flex gap-2">
          {perms.exp && <button onClick={() => exportRowsToCsv('income_report.csv', ['Date', 'Title', 'Source', 'Method', 'Account', 'Amount'], rows.map((r) => [r.income_date, r.title, r.source, r.payment_method, r.account_name, r.amount_paise / 100]))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer"><Download className="w-3.5 h-3.5" /> Export</button>}
          {perms.create && <button onClick={() => setModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"><Plus className="w-3.5 h-3.5" /> Add Income</button>}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr><th className="text-left px-3 py-2">Date</th><th className="text-left px-3 py-2">Title</th><th className="text-left px-3 py-2">Source</th><th className="text-left px-3 py-2">Received From</th><th className="text-left px-3 py-2">Account</th><th className="text-right px-3 py-2">Amount</th><th className="text-right px-3 py-2">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2">{r.income_date ? new Date(r.income_date).toLocaleDateString() : '-'}</td>
                <td className="px-3 py-2 font-bold">{r.title} {r.is_auto_synced && <span className="ml-1 text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">AUTO</span>}</td>
                <td className="px-3 py-2">{r.category_name}</td>
                <td className="px-3 py-2">{r.received_from || '-'}</td>
                <td className="px-3 py-2">{r.account_name} ({r.payment_method})</td>
                <td className="px-3 py-2 text-right font-bold text-emerald-700">{formatINR(r.amount_paise)}</td>
                <td className="px-3 py-2 text-right">
                  {!r.is_auto_synced && perms.del && (
                    <button onClick={async () => { await invFetch(`/api/finance/incomes/${r.id}`, token, { method: 'DELETE' }); load(); }} className="text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5 inline" /></button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <form onSubmit={saveIncome} className="bg-white rounded-l-2xl max-w-lg w-full h-full p-6 space-y-3 text-xs overflow-y-auto shadow-2xl">
            <div className="flex justify-between items-center border-b border-stone-100 pb-2"><h3 className="text-sm font-bold">Add Manual Income</h3><button type="button" onClick={() => setModal(false)}><X className="w-4 h-4" /></button></div>
            <input required placeholder="Income Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <div className="grid grid-cols-2 gap-2">
              <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200">
                <option value="CATERING">Catering</option>
                <option value="OTHER_SALES">Other Sales</option>
                <option value="OTHER_INCOME">Other Income</option>
              </select>
              <input type="number" step="0.01" required placeholder="Amount ₹ *" value={form.amount_rs} onChange={(e) => setForm({ ...form, amount_rs: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200"><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK">Bank</option></select>
              <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200"><option value="">Default Account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            </div>
            <input placeholder="Received From" value={form.received_from} onChange={(e) => setForm({ ...form, received_from: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <input placeholder="Reference Number" value={form.reference_number} onChange={(e) => setForm({ ...form, reference_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <textarea rows={2} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-lg border border-stone-200">Cancel</button><button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white font-semibold">Save Income</button></div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FinanceExpensesTab({ token, notify, perms = {} }) {
  const [rows, setRows] = useState([]);
  const [cats, setCats] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modal, setModal] = useState(false);
  const [payModal, setPayModal] = useState(null);
  const [payAmt, setPayAmt] = useState('');
  const [form, setForm] = useState({ title: '', category_id: '', amount_rs: '', paid_rs: '', payment_status: 'PAID', payment_method: 'CASH', vendor_name: '', account_id: '', reference_number: '', gst_rs: 0, description: '' });

  async function load() {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'ALL') qs.set('payment_status', statusFilter);
      const [eRes, cRes, aRes] = await Promise.all([
        invFetch(`/api/finance/expenses?${qs}`, token),
        invFetch('/api/finance/expense-categories', token),
        invFetch('/api/finance/accounts', token),
      ]);
      setRows(eRes); setCats(cRes); setAccounts(aRes);
      if (cRes[0] && !form.category_id) setForm((f) => ({ ...f, category_id: cRes[0].id }));
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, [statusFilter]);

  async function saveExpense(e) {
    e.preventDefault();
    try {
      await invFetch('/api/finance/expenses', token, {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          category_id: form.category_id ? Number(form.category_id) : null,
          amount_paise: Math.round(Number(form.amount_rs) * 100),
          paid_amount_paise: form.payment_status === 'PARTIAL' ? Math.round(Number(form.paid_rs || 0) * 100) : null,
          payment_status: form.payment_status,
          payment_method: form.payment_method,
          vendor_name: form.vendor_name,
          account_id: form.account_id ? Number(form.account_id) : null,
          reference_number: form.reference_number,
          gst_paise: Math.round(Number(form.gst_rs || 0) * 100),
          description: form.description,
        }),
      });
      notify('success', 'Expense recorded');
      setModal(false);
      load();
    } catch (err) { notify('error', err.message); }
  }

  async function submitPartialPay(e) {
    e.preventDefault();
    try {
      await invFetch(`/api/finance/expenses/${payModal.id}/payments`, token, {
        method: 'POST',
        body: JSON.stringify({ amount_paise: Math.round(Number(payAmt) * 100), payment_method: 'CASH' }),
      });
      notify('success', 'Expense payment recorded');
      setPayModal(null);
      setPayAmt('');
      load();
    } catch (err) { notify('error', err.message); }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="Search expense, vendor..." className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-stone-200 text-xs" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs">
            <option value="ALL">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partially Paid</option>
            <option value="OVERDUE">Overdue</option>
          </select>
        </div>
        {perms.create && <button onClick={() => setModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"><Plus className="w-3.5 h-3.5" /> Add Expense</button>}
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr><th className="text-left px-3 py-2">Date</th><th className="text-left px-3 py-2">Expense</th><th className="text-left px-3 py-2">Category</th><th className="text-left px-3 py-2">Vendor</th><th className="text-right px-3 py-2">Amount</th><th className="text-right px-3 py-2">Paid / Bal</th><th className="text-center px-3 py-2">Status</th><th className="text-right px-3 py-2">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2">{r.expense_date ? new Date(r.expense_date).toLocaleDateString() : '-'}</td>
                <td className="px-3 py-2 font-bold">{r.title}</td>
                <td className="px-3 py-2">{r.category_name}</td>
                <td className="px-3 py-2">{r.vendor_name || '-'}</td>
                <td className="px-3 py-2 text-right font-bold">{formatINR(r.amount_paise)}</td>
                <td className="px-3 py-2 text-right">{formatINR(r.paid_amount_paise)} / <span className="text-red-600">{formatINR(r.balance_paise)}</span></td>
                <td className="px-3 py-2 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${r.payment_status === 'PAID' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{r.payment_status}</span></td>
                <td className="px-3 py-2 text-right space-x-1">
                  {r.balance_paise > 0 && perms.edit && (
                    <button onClick={() => { setPayModal(r); setPayAmt(String(r.balance_paise / 100)); }} className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"><CreditCard className="w-3 h-3 inline mr-0.5" />Pay</button>
                  )}
                  {perms.del && <button onClick={async () => { await invFetch(`/api/finance/expenses/${r.id}`, token, { method: 'DELETE' }); load(); }} className="text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5 inline" /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <form onSubmit={saveExpense} className="bg-white rounded-l-2xl max-w-lg w-full h-full p-6 space-y-3 text-xs overflow-y-auto shadow-2xl">
            <div className="flex justify-between items-center border-b border-stone-100 pb-2"><h3 className="text-sm font-bold">Add Expense</h3><button type="button" onClick={() => setModal(false)}><X className="w-4 h-4" /></button></div>
            <input required placeholder="Expense Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
              {cats.map((c) => <option key={c.id} value={c.id}>{c.group_name} — {c.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" step="0.01" required placeholder="Amount ₹ *" value={form.amount_rs} onChange={(e) => setForm({ ...form, amount_rs: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              <select value={form.payment_status} onChange={(e) => setForm({ ...form, payment_status: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200"><option value="PAID">Paid</option><option value="UNPAID">Unpaid</option><option value="PARTIAL">Partially Paid</option><option value="OVERDUE">Overdue</option></select>
              {form.payment_status === 'PARTIAL' && <input type="number" step="0.01" placeholder="Paid Now ₹" value={form.paid_rs} onChange={(e) => setForm({ ...form, paid_rs: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />}
              <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200"><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK">Bank</option></select>
              <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200"><option value="">Default Account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            </div>
            <input placeholder="Paid To / Vendor Name" value={form.vendor_name} onChange={(e) => setForm({ ...form, vendor_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <input placeholder="Reference Number" value={form.reference_number} onChange={(e) => setForm({ ...form, reference_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <textarea rows={2} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-lg border border-stone-200">Cancel</button><button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white font-semibold">Save Expense</button></div>
          </form>
        </div>
      )}

      {payModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitPartialPay} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Pay Expense — {payModal.title}</h3>
            <p className="text-stone-500">Outstanding: {formatINR(payModal.balance_paise)}</p>
            <input type="number" step="0.01" required value={payAmt} onChange={(e) => setPayAmt(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setPayModal(null)} className="px-3 py-1.5 rounded-lg border border-stone-200">Cancel</button><button type="submit" className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Record Payment</button></div>
          </form>
        </div>
      )}
    </div>
  );
}

const EXPENSE_GROUPS = [
  { key: 'SHOP', label: 'Shop Expenses', icon: Building2, color: 'bg-orange-50 text-[#EA580C] border-orange-200', badge: 'bg-orange-100 text-[#EA580C]' },
  { key: 'STAFF', label: 'Staff Expenses', icon: Users, color: 'bg-blue-50 text-blue-700 border-blue-200', badge: 'bg-blue-100 text-blue-700' },
  { key: 'KITCHEN', label: 'Kitchen Expenses', icon: ChefHat, color: 'bg-amber-50 text-amber-700 border-amber-200', badge: 'bg-amber-100 text-amber-800' },
  { key: 'MARKETING', label: 'Marketing Expenses', icon: Megaphone, color: 'bg-pink-50 text-pink-700 border-pink-200', badge: 'bg-pink-100 text-pink-700' },
  { key: 'DELIVERY', label: 'Delivery Expenses', icon: Truck, color: 'bg-indigo-50 text-indigo-700 border-indigo-200', badge: 'bg-indigo-100 text-indigo-700' },
  { key: 'ADMINISTRATIVE', label: 'Administrative', icon: FileSpreadsheet, color: 'bg-teal-50 text-teal-700 border-teal-200', badge: 'bg-teal-100 text-teal-700' },
  { key: 'FINANCIAL', label: 'Financial Expenses', icon: Landmark, color: 'bg-purple-50 text-purple-700 border-purple-200', badge: 'bg-purple-100 text-purple-700' },
  { key: 'OTHER', label: 'Other Expenses', icon: FolderKanban, color: 'bg-stone-100 text-stone-700 border-stone-200', badge: 'bg-stone-200 text-stone-700' },
];

export function FinanceExpenseCategoriesTab({ token, notify, perms = {} }) {
  const [cats, setCats] = useState([]);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ group_name: 'SHOP', name: '', description: '' });

  async function load() {
    try { setCats(await invFetch('/api/finance/expense-categories?include_inactive=true', token)); } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, []);

  async function addCat(e) {
    e.preventDefault();
    try {
      await invFetch('/api/finance/expense-categories', token, { method: 'POST', body: JSON.stringify(form) });
      setForm({ group_name: 'SHOP', name: '', description: '' });
      setModal(false);
      notify('success', 'Expense category added');
      load();
    } catch (err) { notify('error', err.message); }
  }

  async function toggleCat(id) {
    try {
      await invFetch(`/api/finance/expense-categories/${id}/toggle`, token, { method: 'PATCH' });
      load();
    } catch (err) { notify('error', err.message); }
  }

  const filteredCats = cats.filter((c) => {
    if (groupFilter !== 'ALL' && c.group_name !== groupFilter) return false;
    if (search.trim() && !c.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const visibleGroups = EXPENSE_GROUPS.filter((g) => groupFilter === 'ALL' || g.key === groupFilter);

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search category..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-stone-200 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setGroupFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${groupFilter === 'ALL' ? 'bg-[#1E1410] text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
            >
              All ({cats.length})
            </button>
            {EXPENSE_GROUPS.map((g) => (
              <button
                key={g.key}
                onClick={() => setGroupFilter(g.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${groupFilter === g.key ? 'bg-[#EA580C] text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
              >
                {g.key.charAt(0) + g.key.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
        {perms.create && (
          <button
            onClick={() => { setForm({ group_name: groupFilter !== 'ALL' ? groupFilter : 'SHOP', name: '', description: '' }); setModal(true); }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" /> Add Category
          </button>
        )}
      </div>

      {/* 8 Grouped Category Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {visibleGroups.map((grp) => {
          const Icon = grp.icon;
          const items = filteredCats.filter((c) => c.group_name === grp.key);
          const activeCount = items.filter((c) => c.is_active).length;
          return (
            <div key={grp.key} className="bg-white rounded-2xl border border-stone-200 overflow-hidden flex flex-col shadow-2xs">
              <div className={`px-4 py-3 border-b flex items-center justify-between ${grp.color}`}>
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-xs font-extrabold truncate">{grp.label}</h3>
                    <p className="text-[10px] opacity-80">{activeCount}/{items.length} Active</p>
                  </div>
                </div>
                {perms.create && (
                  <button
                    onClick={() => { setForm({ group_name: grp.key, name: '', description: '' }); setModal(true); }}
                    className="p-1 rounded-lg bg-white/80 hover:bg-white text-[#1E1410] cursor-pointer"
                    title={`Add to ${grp.label}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="p-3 space-y-1.5 flex-1">
                {items.length === 0 ? (
                  <p className="text-[11px] text-stone-400 text-center py-4">No matching categories</p>
                ) : (
                  items.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-stone-50/80 hover:bg-orange-50/40 border border-stone-100 text-xs">
                      <span className={`font-semibold truncate ${c.is_active ? 'text-[#1E1410]' : 'text-stone-400 line-through'}`}>
                        {c.name}
                      </span>
                      <button
                        disabled={!perms.edit}
                        onClick={() => toggleCat(c.id)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 transition ${
                          perms.edit ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
                        } ${
                          c.is_active ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-stone-200 text-stone-600 hover:bg-stone-300'
                        }`}
                      >
                        {c.is_active ? 'Active' : 'Off'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Right Slide-over Add Category Drawer */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <form onSubmit={addCat} className="bg-white rounded-l-2xl max-w-md w-full h-full p-6 space-y-4 text-xs shadow-2xl flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex justify-between items-center border-b border-stone-100 pb-3">
                <h3 className="text-sm font-bold text-[#1E1410]">Add Custom Expense Category</h3>
                <button type="button" onClick={() => setModal(false)}><X className="w-4 h-4 text-stone-400" /></button>
              </div>
              <div>
                <label className="font-semibold block mb-1">Expense Group *</label>
                <select value={form.group_name} onChange={(e) => setForm({ ...form, group_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-200">
                  {EXPENSE_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Category Name *</label>
                <input required placeholder="e.g. Packaging Tape" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-200" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Description (Optional)</label>
                <textarea rows={2} placeholder="Notes..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-stone-200" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
              <button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-xl border border-stone-200 font-semibold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#EA580C] text-white font-semibold cursor-pointer">Save Category</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
