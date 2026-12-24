import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  Clock,
  IndianRupee,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { formatINR, invFetch } from '../inventory/invHelpers';

export default function FinanceDashboardTab({ token, notify }) {
  const [rangeKey, setRangeKey] = useState('this_month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range_key: rangeKey });
      if (rangeKey === 'custom' && startDate) qs.set('start_date', startDate);
      if (rangeKey === 'custom' && endDate) qs.set('end_date', endDate);
      setData(await invFetch(`/api/finance/dashboard?${qs}`, token));
    } catch (e) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (rangeKey !== 'custom' || (startDate && endDate)) load();
  }, [rangeKey]);

  if (loading && !data) return <div className="p-8 text-center text-xs text-stone-500">Loading Finance Dashboard...</div>;
  if (!data) return null;

  const { kpis } = data;
  const cards = [
    { label: "Today's Income", value: formatINR(kpis.today_income_paise), icon: TrendingUp, cls: 'bg-emerald-50 text-emerald-600' },
    { label: "Today's Expenses", value: formatINR(kpis.today_expenses_paise), icon: TrendingDown, cls: 'bg-red-50 text-red-600' },
    { label: "Today's Net Profit", value: formatINR(kpis.today_net_profit_paise), icon: IndianRupee, cls: 'bg-orange-50 text-[#EA580C]' },
    { label: 'Monthly Income', value: formatINR(kpis.monthly_income_paise), icon: ArrowUpRight, cls: 'bg-teal-50 text-teal-600' },
    { label: 'Monthly Expenses', value: formatINR(kpis.monthly_expenses_paise), icon: ArrowDownRight, cls: 'bg-rose-50 text-rose-600' },
    { label: 'Monthly Net Profit', value: formatINR(kpis.monthly_net_profit_paise), icon: IndianRupee, cls: 'bg-amber-50 text-amber-600' },
    { label: 'Pending Expenses', value: formatINR(kpis.pending_expenses_paise), icon: Clock, cls: 'bg-yellow-50 text-yellow-700' },
    { label: 'Total Receivables', value: formatINR(kpis.total_receivables_paise), icon: Banknote, cls: 'bg-blue-50 text-blue-600' },
    { label: 'Total Payables', value: formatINR(kpis.total_payables_paise), icon: CalendarClock, cls: 'bg-purple-50 text-purple-600' },
    { label: 'Available Cash Balance', value: formatINR(kpis.available_cash_balance_paise), icon: Wallet, cls: 'bg-emerald-100 text-emerald-700' },
  ];

  const maxBar = Math.max(
    1,
    ...(data.income_vs_expense_chart || []).flatMap((d) => [d.income_paise, d.expense_paise])
  );

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-stone-200 p-3.5 flex flex-wrap items-center gap-2">
        {[
          ['today', 'Today'],
          ['yesterday', 'Yesterday'],
          ['this_week', 'This Week'],
          ['this_month', 'This Month'],
          ['last_month', 'Last Month'],
          ['this_year', 'This Year'],
          ['custom', 'Custom Range'],
        ].map(([k, lbl]) => (
          <button
            key={k}
            onClick={() => setRangeKey(k)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              rangeKey === k ? 'bg-[#EA580C] text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {lbl}
          </button>
        ))}
        {rangeKey === 'custom' && (
          <div className="flex items-center gap-2 ml-auto">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1 rounded-lg border border-stone-200 text-xs" />
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1 rounded-lg border border-stone-200 text-xs" />
            <button onClick={load} className="px-3 py-1 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">Apply</button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white rounded-xl border border-stone-200 p-3.5 flex items-center gap-3 shadow-2xs">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${c.cls}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-stone-500 truncate">{c.label}</p>
                <p className="text-base font-extrabold text-[#1E1410] truncate">{c.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <h3 className="text-sm font-bold text-[#1E1410] mb-3">Income vs Expense Chart</h3>
          <div className="flex items-end gap-1.5 h-44 overflow-x-auto pt-3">
            {(data.income_vs_expense_chart || []).map((d) => (
              <div key={d.date} className="flex-1 min-w-[26px] flex flex-col items-center gap-1 h-full justify-end">
                <div className="w-full flex items-end justify-center gap-0.5 h-32">
                  <div className="w-2.5 bg-emerald-500 rounded-t" style={{ height: `${Math.max(3, Math.round((d.income_paise / maxBar) * 100))}%` }} title={`Income: ${formatINR(d.income_paise)}`} />
                  <div className="w-2.5 bg-red-500 rounded-t" style={{ height: `${Math.max(3, Math.round((d.expense_paise / maxBar) * 100))}%` }} title={`Expense: ${formatINR(d.expense_paise)}`} />
                </div>
                <span className="text-[9px] text-stone-500 whitespace-nowrap">{d.date}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#1E1410]">Expense Category Breakdown</h3>
          <div className="space-y-2 max-h-44 overflow-y-auto">
            {(data.expense_category_breakdown || []).length === 0 ? (
              <p className="text-xs text-stone-400">No expenses in selected range.</p>
            ) : (
              data.expense_category_breakdown.map((c) => (
                <div key={c.category} className="flex justify-between items-center text-xs bg-stone-50 px-3 py-2 rounded-xl">
                  <span className="font-semibold">{c.category}</span>
                  <span className="font-bold text-red-600">{formatINR(c.amount_paise)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
          <h3 className="text-sm font-bold">Income Source Breakdown</h3>
          {(data.income_source_breakdown || []).length === 0 ? <p className="text-xs text-stone-400">No income yet.</p> : data.income_source_breakdown.map((s) => (
            <div key={s.source} className="flex justify-between text-xs bg-stone-50 px-3 py-2 rounded-xl">
              <span className="font-semibold">{s.source.replace('_', ' ')}</span>
              <span className="font-bold text-emerald-700">{formatINR(s.amount_paise)}</span>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
          <h3 className="text-sm font-bold">Highest Expenses</h3>
          {(data.highest_expenses || []).length === 0 ? <p className="text-xs text-stone-400">No expenses yet.</p> : data.highest_expenses.map((e) => (
            <div key={e.id} className="flex justify-between text-xs bg-stone-50 px-3 py-2 rounded-xl">
              <span className="font-semibold truncate pr-2">{e.title}</span>
              <span className="font-bold text-red-600 shrink-0">{formatINR(e.amount_paise)}</span>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
          <h3 className="text-sm font-bold">Upcoming Recurring Payments</h3>
          {(data.upcoming_recurring || []).length === 0 ? <p className="text-xs text-stone-400">No recurring rules.</p> : data.upcoming_recurring.map((r) => (
            <div key={r.id} className="flex justify-between text-xs bg-stone-50 px-3 py-2 rounded-xl">
              <div><p className="font-semibold">{r.title}</p><p className="text-[10px] text-stone-400">{r.next_due_date ? new Date(r.next_due_date).toLocaleDateString() : ''}</p></div>
              <span className="font-bold text-[#EA580C]">{formatINR(r.amount_paise)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
        <h3 className="text-sm font-bold">Recent Transactions</h3>
        <div className="space-y-1.5">
          {(data.recent_transactions || []).map((t) => (
            <div key={t.id} className="flex justify-between items-center text-xs px-3 py-2 rounded-xl bg-stone-50">
              <div><p className="font-bold">{t.description || t.transaction_type}</p><p className="text-[10px] text-stone-500">{t.account_name} · {t.transaction_date ? new Date(t.transaction_date).toLocaleString() : ''}</p></div>
              <span className={`font-bold ${t.direction === 'CREDIT' ? 'text-emerald-700' : 'text-red-600'}`}>
                {t.direction === 'CREDIT' ? '+' : '-'}{formatINR(t.amount_paise)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
