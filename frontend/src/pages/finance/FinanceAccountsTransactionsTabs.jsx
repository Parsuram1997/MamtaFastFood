import { useEffect, useState } from 'react';
import { ArrowLeftRight, Download, Plus, RefreshCw } from 'lucide-react';
import { exportRowsToCsv, formatINR, invFetch } from '../inventory/invHelpers';

export function FinanceAccountsTab({ token, notify, perms = {} }) {
  const [accounts, setAccounts] = useState([]);
  const [accForm, setAccForm] = useState({ name: '', account_type: 'BANK', bank_name: '', account_number: '', upi_id: '', opening_balance_rs: 0 });
  const [trForm, setTrForm] = useState({ from_account_id: '', to_account_id: '', transfer_type: 'TRANSFER', amount_rs: '', notes: '' });

  async function load() {
    try {
      const res = await invFetch('/api/finance/accounts', token);
      setAccounts(res);
      if (res.length >= 2 && !trForm.from_account_id) {
        setTrForm((f) => ({ ...f, from_account_id: res[0].id, to_account_id: res[1].id }));
      }
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, []);

  async function createAcc(e) {
    e.preventDefault();
    try {
      await invFetch('/api/finance/accounts', token, {
        method: 'POST',
        body: JSON.stringify({ ...accForm, opening_balance_paise: Math.round(Number(accForm.opening_balance_rs || 0) * 100) }),
      });
      setAccForm({ name: '', account_type: 'BANK', bank_name: '', account_number: '', upi_id: '', opening_balance_rs: 0 });
      notify('success', 'Account created');
      load();
    } catch (err) { notify('error', err.message); }
  }

  async function doTransfer(e) {
    e.preventDefault();
    try {
      await invFetch('/api/finance/accounts/transfer', token, {
        method: 'POST',
        body: JSON.stringify({
          from_account_id: Number(trForm.from_account_id),
          to_account_id: Number(trForm.to_account_id),
          transfer_type: trForm.transfer_type,
          amount_paise: Math.round(Number(trForm.amount_rs) * 100),
          notes: trForm.notes,
        }),
      });
      setTrForm((f) => ({ ...f, amount_rs: '', notes: '' }));
      notify('success', 'Transfer completed');
      load();
    } catch (err) { notify('error', err.message); }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {accounts.map((a) => (
          <div key={a.id} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-1 shadow-2xs">
            <div className="flex justify-between items-center"><span className="text-xs font-bold text-[#1E1410]">{a.name}</span><span className="text-[10px] px-2 py-0.5 rounded bg-orange-100 text-[#EA580C] font-bold">{a.account_type}</span></div>
            <p className="text-xl font-extrabold text-emerald-700">{formatINR(a.current_balance_paise)}</p>
            <p className="text-[11px] text-stone-400">Opening: {formatINR(a.opening_balance_paise)}</p>
          </div>
        ))}
      </div>

      {(perms.create || perms.edit) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {perms.create && (
            <form onSubmit={createAcc} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-[#EA580C]" /> Create Cash / Bank / UPI Account</h3>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Account Name *" value={accForm.name} onChange={(e) => setAccForm({ ...accForm, name: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
                <select value={accForm.account_type} onChange={(e) => setAccForm({ ...accForm, account_type: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200"><option value="CASH">Cash in Hand</option><option value="BANK">Bank Account</option><option value="UPI">UPI Account</option><option value="OTHER">Other</option></select>
                <input type="number" step="0.01" placeholder="Opening Balance ₹" value={accForm.opening_balance_rs} onChange={(e) => setAccForm({ ...accForm, opening_balance_rs: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
                <input placeholder="Bank / UPI ID" value={accForm.bank_name} onChange={(e) => setAccForm({ ...accForm, bank_name: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#EA580C] text-white font-semibold cursor-pointer">Add Account</button>
            </form>
          )}

          {perms.edit && (
            <form onSubmit={doTransfer} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold flex items-center gap-1.5"><ArrowLeftRight className="w-4 h-4 text-[#EA580C]" /> Account Transfer / Deposit / Withdrawal</h3>
              <div className="grid grid-cols-2 gap-2">
                <select value={trForm.from_account_id} onChange={(e) => setTrForm({ ...trForm, from_account_id: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200">{accounts.map((a) => <option key={a.id} value={a.id}>From: {a.name}</option>)}</select>
                <select value={trForm.to_account_id} onChange={(e) => setTrForm({ ...trForm, to_account_id: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200">{accounts.map((a) => <option key={a.id} value={a.id}>To: {a.name}</option>)}</select>
                <select value={trForm.transfer_type} onChange={(e) => setTrForm({ ...trForm, transfer_type: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200"><option value="TRANSFER">Account Transfer</option><option value="CASH_DEPOSIT">Cash Deposit</option><option value="CASH_WITHDRAWAL">Cash Withdrawal</option></select>
                <input type="number" step="0.01" required placeholder="Amount ₹ *" value={trForm.amount_rs} onChange={(e) => setTrForm({ ...trForm, amount_rs: e.target.value })} className="px-3 py-2 rounded-lg border border-stone-200" />
              </div>
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer">Transfer Now</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

export function FinanceTransactionsTab({ token, notify, perms = {} }) {
  const [rows, setRows] = useState([]);
  const [txType, setTxType] = useState('ALL');

  async function load() {
    try {
      const qs = new URLSearchParams();
      if (txType !== 'ALL') qs.set('transaction_type', txType);
      setRows(await invFetch(`/api/finance/transactions?${qs}`, token));
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, [txType]);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap justify-between items-center gap-2">
        <select value={txType} onChange={(e) => setTxType(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold">
          <option value="ALL">All Transaction Types</option>
          <option value="INCOME">Income</option>
          <option value="EXPENSE">Expense</option>
          <option value="ACCOUNT_TRANSFER">Account Transfer</option>
          <option value="CUSTOMER_REFUND">Customer Refund</option>
          <option value="SUPPLIER_PAYMENT">Supplier Payment</option>
          <option value="OTHER_ADJUSTMENT">Other Adjustment</option>
        </select>
        {perms.exp && <button onClick={() => exportRowsToCsv('finance_transactions.csv', ['ID', 'Date', 'Description', 'Category', 'Type', 'Method', 'Amount', 'Account'], rows.map((r) => [r.id, r.transaction_date, r.description, r.category_name, r.transaction_type, r.payment_method, r.amount_paise / 100, r.account_name]))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer"><Download className="w-3.5 h-3.5" /> Export CSV</button>}
      </div>
      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr><th className="text-left px-3 py-2">Date</th><th className="text-left px-3 py-2">Description</th><th className="text-left px-3 py-2">Type</th><th className="text-left px-3 py-2">Account</th><th className="text-right px-3 py-2">Amount</th><th className="text-right px-3 py-2">Balance</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((t) => (
              <tr key={t.id}>
                <td className="px-3 py-2">{t.transaction_date ? new Date(t.transaction_date).toLocaleString() : '-'}</td>
                <td className="px-3 py-2 font-semibold">{t.description}</td>
                <td className="px-3 py-2"><span className="px-2 py-0.5 rounded bg-stone-100 text-[10px] font-bold">{t.transaction_type}</span></td>
                <td className="px-3 py-2">{t.account_name} ({t.payment_method})</td>
                <td className={`px-3 py-2 text-right font-bold ${t.direction === 'CREDIT' ? 'text-emerald-700' : 'text-red-600'}`}>{t.direction === 'CREDIT' ? '+' : '-'}{formatINR(t.amount_paise)}</td>
                <td className="px-3 py-2 text-right font-semibold">{formatINR(t.balance_after_paise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FinanceRecurringTab({ token, notify, perms = {} }) {
  const [rows, setRows] = useState([]);
  const [cats, setCats] = useState([]);
  const [form, setForm] = useState({ title: '', category_id: '', amount_rs: '', frequency: 'MONTHLY', next_due_date: new Date().toISOString().slice(0, 10), vendor_name: '' });

  async function load() {
    try {
      const [rRes, cRes] = await Promise.all([invFetch('/api/finance/recurring-expenses', token), invFetch('/api/finance/expense-categories', token)]);
      setRows(rRes); setCats(cRes);
      if (cRes[0] && !form.category_id) setForm((f) => ({ ...f, category_id: cRes[0].id }));
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, []);

  async function addRec(e) {
    e.preventDefault();
    try {
      await invFetch('/api/finance/recurring-expenses', token, {
        method: 'POST',
        body: JSON.stringify({ ...form, category_id: Number(form.category_id), amount_paise: Math.round(Number(form.amount_rs) * 100) }),
      });
      setForm((f) => ({ ...f, title: '', amount_rs: '' }));
      notify('success', 'Recurring rule added');
      load();
    } catch (err) { notify('error', err.message); }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {perms.create && (
        <form onSubmit={addRec} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 h-fit text-xs">
          <h3 className="text-sm font-bold">Add Recurring Expense</h3>
          <input required placeholder="Title (e.g. Monthly Shop Rent)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
          <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <input type="number" step="0.01" required placeholder="Amount ₹" value={form.amount_rs} onChange={(e) => setForm({ ...form, amount_rs: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
          <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200"><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option><option value="YEARLY">Yearly</option></select>
          <input type="date" value={form.next_due_date} onChange={(e) => setForm({ ...form, next_due_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200" />
          <button type="submit" className="w-full py-2 rounded-lg bg-[#EA580C] text-white font-semibold cursor-pointer">Save Recurring Rule</button>
        </form>
      )}

      <div className={`${perms.create ? 'lg:col-span-2' : 'lg:col-span-3'} bg-white rounded-2xl border border-stone-200 p-4 space-y-3`}>
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-bold">Recurring Expense Rules</h3>
          {perms.edit && <button onClick={async () => { const r = await invFetch('/api/finance/recurring-expenses/generate-due', token, { method: 'POST' }); notify('success', `Generated ${r.generated} due expenses`); load(); }} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /> Generate Due Now</button>}
        </div>
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 text-[11px]"><tr><th className="text-left px-3 py-2">Title</th><th className="text-left px-3 py-2">Frequency</th><th className="text-left px-3 py-2">Next Due</th><th className="text-right px-3 py-2">Amount</th><th className="text-right px-3 py-2">Status</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2 font-bold">{r.title}</td>
                <td className="px-3 py-2">{r.frequency}</td>
                <td className="px-3 py-2">{r.next_due_date ? new Date(r.next_due_date).toLocaleDateString() : '-'}</td>
                <td className="px-3 py-2 text-right font-bold">{formatINR(r.amount_paise)}</td>
                <td className="px-3 py-2 text-right"><button onClick={async () => { await invFetch(`/api/finance/recurring-expenses/${r.id}/toggle`, token, { method: 'PATCH' }); load(); }} className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${r.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-200 text-stone-600'}`}>{r.is_active ? 'Active' : 'Paused'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
