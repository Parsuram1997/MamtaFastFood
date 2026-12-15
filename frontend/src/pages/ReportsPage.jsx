import { useEffect, useState } from 'react';
import { BarChart3, Download, Plus, Trash2, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toFixed(2).replace(/\.00$/, '')}`;
}

const EXPENSE_CATEGORIES = [
  'Chicken Purchase',
  'Egg Purchase',
  'Oil and Masala',
  'Vegetables',
  'Packaging',
  'Gas and Fuel',
  'Staff Salary',
  'Electricity',
  'Delivery Expenses',
  'Other Expenses',
];

export default function ReportsPage() {
  const { token } = useAuth();
  const [range, setRange] = useState('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [tab, setTab] = useState('sales');
  const [data, setData] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [expForm, setExpForm] = useState({
    category: 'Chicken Purchase',
    description: '',
    amount_inr: '',
    payment_method: 'CASH',
    reference_number: '',
  });

  async function loadAll() {
    const headers = { Authorization: `Bearer ${token}` };
    const params = new URLSearchParams({ range });
    if (range === 'custom' && startDate) params.set('start_date', startDate);
    if (range === 'custom' && endDate) params.set('end_date', endDate);

    const [oRes, eRes] = await Promise.all([
      fetch(`/api/reports/overview?${params.toString()}`, { headers }),
      fetch('/api/reports/expenses', { headers }),
    ]);
    if (oRes.ok) setData(await oRes.json());
    if (eRes.ok) setExpenses(await eRes.json());
  }

  useEffect(() => {
    loadAll();
  }, [token, range]);

  async function addExpense(e) {
    e.preventDefault();
    const res = await fetch('/api/reports/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        category: expForm.category,
        description: expForm.description,
        amount_paise: Math.round(Number(expForm.amount_inr) * 100),
        payment_method: expForm.payment_method,
        reference_number: expForm.reference_number || null,
      }),
    });
    if (res.ok) {
      setExpForm({ category: 'Chicken Purchase', description: '', amount_inr: '', payment_method: 'CASH', reference_number: '' });
      loadAll();
    }
  }

  async function deleteExpense(id) {
    if (!confirm('Delete this expense?')) return;
    await fetch(`/api/reports/expenses/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    loadAll();
  }

  async function downloadCsv() {
    const res = await fetch('/api/reports/export/csv', { headers: { Authorization: `Bearer ${token}` } });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mamta_orders_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-[#EA580C]" />
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Reports &amp; Analytics</h1>
            <p className="text-xs text-stone-500">Sales, products, payments, expenses &amp; profit (IST)</p>
          </div>
        </div>
        <button onClick={downloadCsv} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1410] text-white text-xs font-semibold cursor-pointer">
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </div>

      {/* Global Date Filter */}
      <div className="bg-white rounded-xl border border-orange-100 p-3 flex flex-wrap items-center gap-2">
        {[
          { k: 'today', l: 'Today' },
          { k: 'yesterday', l: 'Yesterday' },
          { k: '7d', l: 'Last 7 Days' },
          { k: 'this_week', l: 'This Week' },
          { k: 'this_month', l: 'This Month' },
          { k: 'last_month', l: 'Last Month' },
          { k: 'this_year', l: 'This Year' },
          { k: 'custom', l: 'Custom' },
        ].map((r) => (
          <button
            key={r.k}
            onClick={() => setRange(r.k)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              range === r.k ? 'bg-[#EA580C] text-white' : 'bg-orange-50/60 text-stone-700'
            }`}
          >
            {r.l}
          </button>
        ))}
        {range === 'custom' && (
          <div className="flex items-center gap-2 ml-2">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2 py-1 rounded border text-xs" />
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2 py-1 rounded border text-xs" />
            <button onClick={loadAll} className="px-3 py-1 rounded bg-[#1E1410] text-white text-xs font-semibold">Apply</button>
          </div>
        )}
      </div>

      {/* 8 Summary Cards */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total Orders', val: data.summary.total_orders },
            { label: 'Total Sales', val: formatINR(data.summary.total_sales_paise) },
            { label: 'Collected Amount', val: formatINR(data.summary.collected_amount_paise) },
            { label: 'Pending Payments', val: formatINR(data.summary.pending_payments_paise) },
            { label: 'Cancelled Orders', val: data.summary.cancelled_orders },
            { label: 'Refunded Amount', val: formatINR(data.summary.refunded_amount_paise) },
            { label: 'Total Expenses', val: formatINR(data.summary.total_expenses_paise) },
            { label: 'Net Profit', val: formatINR(data.summary.net_profit_paise) },
          ].map((c) => (
            <div key={c.label} className="bg-white rounded-xl border border-orange-100 p-4 shadow-sm">
              <p className="text-[11px] text-stone-500">{c.label}</p>
              <p className="text-xl font-bold text-[#1E1410] mt-1">{c.val}</p>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-orange-100 pb-2">
        {[
          { k: 'sales', l: 'Sales & Profit' },
          { k: 'products', l: 'Products' },
          { k: 'payments', l: 'Payments & Orders' },
          { k: 'customers', l: 'Customers & Delivery' },
          { k: 'expenses', l: `Expenses (${expenses.length})` },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === t.k ? 'bg-[#1E1410] text-white' : 'bg-white text-stone-700 border border-orange-200'
            }`}
          >
            {t.l}
          </button>
        ))}
      </div>

      {/* TAB 1: SALES & PROFIT */}
      {tab === 'sales' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-3">
            <div className="flex items-center gap-2"><TrendingUp className="w-5 h-5 text-[#EA580C]" /><h2 className="font-bold">Sales Summary</h2></div>
            <p className="text-sm">Average Order Value: <span className="font-bold">{formatINR(data.sales.average_order_value_paise)}</span></p>
            {data.sales.highest_sales_day && <p className="text-xs text-stone-600">Highest Day: {data.sales.highest_sales_day.label} ({formatINR(data.sales.highest_sales_day.sales_paise)})</p>}
            {data.sales.lowest_sales_day && <p className="text-xs text-stone-600">Lowest Day: {data.sales.lowest_sales_day.label} ({formatINR(data.sales.lowest_sales_day.sales_paise)})</p>}
          </div>
          <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-2 text-sm">
            <h2 className="font-bold">Profit Breakdown</h2>
            <div className="flex justify-between"><span>Gross Sales</span><span className="font-semibold">{formatINR(data.profit.gross_sales_paise)}</span></div>
            <div className="flex justify-between"><span>Refunds</span><span className="font-semibold text-red-600">-{formatINR(data.profit.refunds_paise)}</span></div>
            <div className="flex justify-between"><span>Ingredient Costs</span><span className="font-semibold text-red-600">-{formatINR(data.profit.ingredient_costs_paise)}</span></div>
            <div className="flex justify-between"><span>Packaging &amp; Other Expenses</span><span className="font-semibold text-red-600">-{formatINR(data.profit.packaging_costs_paise + data.profit.other_expenses_paise)}</span></div>
            <div className="flex justify-between border-t pt-2 font-bold text-base"><span>Net Profit</span><span className="text-emerald-700">{formatINR(data.profit.net_profit_paise)}</span></div>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCTS */}
      {tab === 'products' && data && (
        <div className="bg-white rounded-xl border border-orange-100 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-orange-50/70 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Qty</th>
                <th className="px-4 py-3">Half Plate</th>
                <th className="px-4 py-3">Full Plate</th>
                <th className="px-4 py-3">Avg Price</th>
                <th className="px-4 py-3 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {data.products.map((p) => (
                <tr key={p.product_name}>
                  <td className="px-4 py-3 font-semibold">{p.product_name}</td>
                  <td className="px-4 py-3 text-xs text-stone-500">{p.category_name}</td>
                  <td className="px-4 py-3">{p.total_qty}</td>
                  <td className="px-4 py-3">{p.half_plate_qty}</td>
                  <td className="px-4 py-3">{p.full_plate_qty}</td>
                  <td className="px-4 py-3">{formatINR(p.avg_selling_price_paise)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatINR(p.total_revenue_paise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: PAYMENTS & ORDERS */}
      {tab === 'payments' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-2 text-sm">
            <h2 className="font-bold">Payment Analytics (Verified)</h2>
            <div className="flex justify-between"><span>Cash Collection</span><span className="font-semibold">{formatINR(data.payments.cash_collection_paise)}</span></div>
            <div className="flex justify-between"><span>UPI Collection</span><span className="font-semibold">{formatINR(data.payments.upi_collection_paise)}</span></div>
            <div className="flex justify-between"><span>Pending Payments</span><span className="font-semibold">{formatINR(data.payments.pending_payments_paise)}</span></div>
          </div>
          <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-2 text-sm">
            <h2 className="font-bold">Order Analytics</h2>
            <p className="text-xs text-stone-500">Completion Rate: {data.orders.completion_rate}% • Cancellation Rate: {data.orders.cancellation_rate}%</p>
            {Object.entries(data.orders.status_counts).map(([st, cnt]) => (
              <div key={st} className="flex justify-between text-xs"><span>{st}</span><span className="font-bold">{cnt}</span></div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: CUSTOMERS & DELIVERY */}
      {tab === 'customers' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-sm">
          <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-2">
            <h2 className="font-bold">Customer Analytics</h2>
            <div className="flex justify-between"><span>Total Customers</span><span className="font-bold">{data.customers.total_customers}</span></div>
            <div className="flex justify-between"><span>Repeat Customers</span><span className="font-bold">{data.customers.repeat_customers}</span></div>
          </div>
          <div className="bg-white rounded-xl border border-orange-100 p-5 space-y-2">
            <h2 className="font-bold">Delivery Analytics</h2>
            <div className="flex justify-between"><span>Total Deliveries</span><span className="font-bold">{data.delivery.total_deliveries}</span></div>
            <div className="flex justify-between"><span>Completed</span><span className="font-bold">{data.delivery.completed_deliveries}</span></div>
            <div className="flex justify-between"><span>Failed</span><span className="font-bold">{data.delivery.failed_deliveries}</span></div>
          </div>
        </div>
      )}

      {/* TAB 5: EXPENSES */}
      {tab === 'expenses' && (
        <div className="space-y-4">
          <form onSubmit={addExpense} className="bg-white rounded-xl border border-orange-100 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="px-3 py-2 rounded-lg border text-sm bg-white">
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="text" required placeholder="Description" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="px-3 py-2 rounded-lg border text-sm" />
            <input type="number" required step="0.01" placeholder="Amount (₹)" value={expForm.amount_inr} onChange={(e) => setExpForm({ ...expForm, amount_inr: e.target.value })} className="px-3 py-2 rounded-lg border text-sm" />
            <select value={expForm.payment_method} onChange={(e) => setExpForm({ ...expForm, payment_method: e.target.value })} className="px-3 py-2 rounded-lg border text-sm bg-white">
              <option value="CASH">CASH</option>
              <option value="UPI">UPI</option>
              <option value="BANK">BANK</option>
            </select>
            <button type="submit" className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer">
              <Plus className="w-4 h-4" /> Add Expense
            </button>
          </form>

          <div className="bg-white rounded-xl border border-orange-100 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-orange-50/70 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 text-xs text-stone-500">{new Date(e.expense_date).toLocaleDateString('en-IN')}</td>
                    <td className="px-4 py-3 font-semibold">{e.category}</td>
                    <td className="px-4 py-3">{e.description}</td>
                    <td className="px-4 py-3 text-xs">{e.payment_method}</td>
                    <td className="px-4 py-3 font-semibold">{formatINR(e.amount_paise)}</td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => deleteExpense(e.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded"><Trash2 className="w-4 h-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
