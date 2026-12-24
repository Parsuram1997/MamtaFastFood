import { useEffect, useState } from 'react';
import { Download, Printer, Save } from 'lucide-react';
import { exportRowsToCsv, formatINR, invFetch } from '../inventory/invHelpers';

export function FinancePnlTab({ token, notify, perms = {} }) {
  const [rangeKey, setRangeKey] = useState('this_month');
  const [pnl, setPnl] = useState(null);

  useEffect(() => {
    invFetch(`/api/finance/profit-loss?range_key=${rangeKey}`, token).then(setPnl).catch((e) => notify('error', e.message));
  }, [rangeKey]);

  if (!pnl) return <div className="p-6 text-xs text-stone-500">Loading Profit &amp; Loss...</div>;

  const lines = [
    { label: 'Gross Sales (Orders + Other Income)', val: formatINR(pnl.gross_sales_paise), bold: true },
    { label: '(-) Discounts', val: `- ${formatINR(pnl.discounts_paise)}` },
    { label: '(-) Sales Returns / Refunds', val: `- ${formatINR(pnl.refunds_paise)}` },
    { label: '= Net Sales', val: formatINR(pnl.net_sales_paise), highlight: 'bg-orange-50 text-[#1E1410] font-bold' },
    { label: '(-) Cost of Goods Sold (Actual Ingredient Consumption)', val: `- ${formatINR(pnl.cogs_paise)}` },
    { label: '= Gross Profit', val: formatINR(pnl.gross_profit_paise), highlight: 'bg-emerald-50 text-emerald-800 font-bold' },
    { label: '(-) Operating Expenses', val: `- ${formatINR(pnl.operating_expenses_paise)}` },
    { label: '= Operating Profit', val: formatINR(pnl.operating_profit_paise), bold: true },
    { label: '(-) Financial Expenses', val: `- ${formatINR(pnl.financial_expenses_paise)}` },
    { label: '= Net Profit Before Tax', val: formatINR(pnl.net_profit_paise), highlight: 'bg-orange-100 text-[#B91C1C] font-extrabold text-sm' },
  ];

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {[['today', 'Today'], ['this_week', 'This Week'], ['this_month', 'This Month'], ['last_month', 'Last Month'], ['this_year', 'This Year']].map(([k, l]) => (
            <button key={k} onClick={() => setRangeKey(k)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${rangeKey === k ? 'bg-[#EA580C] text-white' : 'bg-stone-100 text-stone-700'}`}>{l}</button>
          ))}
        </div>
        {perms.exp && <button onClick={() => window.print()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer"><Printer className="w-3.5 h-3.5" /> Print / PDF</button>}
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 p-6 space-y-2">
        <div className="flex justify-between items-center pb-3 border-b border-stone-100">
          <h3 className="text-base font-extrabold text-[#1E1410]">Profit &amp; Loss Statement</h3>
          <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">Margin: {pnl.profit_margin_percent}%</span>
        </div>
        {lines.map((l) => (
          <div key={l.label} className={`flex justify-between px-3 py-2 rounded-xl text-xs ${l.highlight || (l.bold ? 'font-bold' : '')}`}>
            <span>{l.label}</span>
            <span>{l.val}</span>
          </div>
        ))}
        <p className="text-[11px] text-stone-400 pt-2">Note: COGS is calculated from actual inventory consumption (recipes), not raw purchase cashflows.</p>
      </div>
    </div>
  );
}

const FIN_REPORTS = [
  ['daily-income', 'Daily Income Report'],
  ['monthly-income', 'Monthly Income Report'],
  ['daily-expense', 'Daily Expense Report'],
  ['monthly-expense', 'Monthly Expense Report'],
  ['category-expense', 'Category-wise Expense Report'],
  ['profit-loss', 'Profit & Loss Statement'],
  ['cash-flow', 'Cash Flow Report'],
  ['cash-bank-ledger', 'Cash & Bank Ledger'],
  ['outstanding-expense', 'Outstanding Expense Report'],
  ['vendor-payment', 'Vendor Payment Report'],
  ['recurring-expense', 'Recurring Expense Report'],
  ['payment-method', 'Payment Method Report'],
  ['monthly-comparison', 'Monthly Financial Comparison'],
];

export function FinanceReportsTab({ token, notify, perms = {} }) {
  const [reportType, setReportType] = useState('profit-loss');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rows, setRows] = useState([]);

  async function load() {
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('start_date', startDate);
      if (endDate) qs.set('end_date', endDate);
      const res = await invFetch(`/api/finance/reports/${reportType}?${qs}`, token);
      setRows(res.rows || []);
    } catch (e) { notify('error', e.message); }
  }
  useEffect(() => { load(); }, [reportType]);

  const cols = rows.length > 0 ? Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== 'object' || rows[0][k] === null) : [];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-bold">
            {FIN_REPORTS.map(([id, lbl]) => <option key={id} value={id}>{lbl}</option>)}
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs" />
          <button onClick={load} className="px-3 py-1.5 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">Apply</button>
        </div>
        {perms.exp && (
          <div className="flex gap-2">
            <button onClick={() => exportRowsToCsv(`${reportType}.csv`, cols, rows.map((r) => cols.map((c) => r[c])))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer"><Download className="w-3.5 h-3.5" /> Excel / CSV</button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold cursor-pointer"><Printer className="w-3.5 h-3.5" /> Print / PDF</button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
            <tr>{cols.map((c) => <th key={c} className="text-left px-3 py-2">{c.replace(/_/g, ' ')}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && <tr><td colSpan={Math.max(1, cols.length)} className="text-center py-8 text-stone-400">No records found.</td></tr>}
            {rows.map((r, idx) => (
              <tr key={idx}>{cols.map((c) => <td key={c} className="px-3 py-2">{c.endsWith('_paise') ? `₹${(Number(r[c] || 0) / 100).toFixed(2)}` : String(r[c] ?? '-')}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FinanceSettingsTab({ token, notify }) {
  const [form, setForm] = useState(null);
  const [accounts, setAccounts] = useState([]);

  useEffect(() => {
    Promise.all([invFetch('/api/finance/settings', token), invFetch('/api/finance/accounts', token)])
      .then(([s, a]) => { setForm(s); setAccounts(a); })
      .catch((e) => notify('error', e.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    try {
      await invFetch('/api/finance/settings', token, { method: 'PUT', body: JSON.stringify(form) });
      notify('success', 'Finance settings saved');
    } catch (err) { notify('error', err.message); }
  }

  if (!form) return <div className="p-6 text-xs text-stone-500">Loading settings...</div>;

  return (
    <form onSubmit={save} className="bg-white rounded-2xl border border-stone-200 p-6 max-w-2xl space-y-4 text-xs">
      <h3 className="text-sm font-bold text-[#1E1410]">Financial Configuration &amp; Accounting Policy</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="font-semibold block mb-1">Accounting Recognition Method</label>
          <select value={form.accounting_recognition_method} onChange={(e) => setForm({ ...form, accounting_recognition_method: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
            <option value="CASH">Cash Basis (Only Paid Orders as Realized Income)</option>
            <option value="ACCRUAL">Accrual Basis (All Confirmed Sales)</option>
          </select>
        </div>
        <div>
          <label className="font-semibold block mb-1">Financial Year Start Month</label>
          <select value={form.financial_year_start_month} onChange={(e) => setForm({ ...form, financial_year_start_month: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-stone-200">
            <option value={4}>April (India FY)</option>
            <option value={1}>January (Calendar Year)</option>
          </select>
        </div>
        <div>
          <label className="font-semibold block mb-1">Default Cash Account</label>
          <select value={form.default_cash_account_id || ''} onChange={(e) => setForm({ ...form, default_cash_account_id: e.target.value ? Number(e.target.value) : null })} className="w-full px-3 py-2 rounded-lg border border-stone-200">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </div>
        <div>
          <label className="font-semibold block mb-1">Default UPI Account</label>
          <select value={form.default_upi_account_id || ''} onChange={(e) => setForm({ ...form, default_upi_account_id: e.target.value ? Number(e.target.value) : null })} className="w-full px-3 py-2 rounded-lg border border-stone-200">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          ['expense_approval_required', 'Expense Approval Required'],
          ['income_approval_required', 'Manual Income Approval'],
          ['recurring_reminders_enabled', 'Recurring Expense Reminders'],
        ].map(([k, l]) => (
          <label key={k} className="flex items-center justify-between p-3 rounded-xl border border-stone-200 cursor-pointer">
            <span className="font-semibold">{l}</span>
            <input type="checkbox" checked={Boolean(form[k])} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} />
          </label>
        ))}
      </div>

      <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#EA580C] text-white font-semibold cursor-pointer"><Save className="w-4 h-4" /> Save Finance Settings</button>
    </form>
  );
}
