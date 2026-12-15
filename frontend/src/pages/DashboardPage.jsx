import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  IndianRupee,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

const STATUS_BADGE = {
  NEW: 'bg-orange-100 text-orange-800',
  ACCEPTED: 'bg-blue-100 text-blue-800',
  PREPARING: 'bg-amber-100 text-amber-800',
  READY_FOR_PICKUP: 'bg-purple-100 text-purple-800',
  OUT_FOR_DELIVERY: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-red-100 text-red-800',
  REJECTED: 'bg-red-100 text-red-800',
};

export default function DashboardPage() {
  const { token } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chartTab, setChartTab] = useState('daily');

  async function fetchStats() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/dashboard/stats', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load dashboard statistics');
      const data = await res.json();
      setStats(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchStats();
  }, [token]);

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center h-64 text-stone-500 text-sm">
        Loading dashboard...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">
        {error}
      </div>
    );
  }

  const cards = [
    { label: "Today's Total Orders", value: stats.today_total_orders, icon: ShoppingBag, color: 'text-orange-600 bg-orange-50' },
    { label: "Today's Total Sales", value: formatINR(stats.today_total_sales_paise), icon: IndianRupee, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'New Orders', value: stats.new_orders, icon: Clock, color: 'text-amber-600 bg-amber-50' },
    { label: 'Accepted Orders', value: stats.accepted_orders, icon: CheckCircle2, color: 'text-blue-600 bg-blue-50' },
    { label: 'Preparing Orders', value: stats.preparing_orders, icon: ChefHat, color: 'text-orange-600 bg-orange-50' },
    { label: 'Ready Orders', value: stats.ready_orders, icon: PackageCheck, color: 'text-purple-600 bg-purple-50' },
    { label: 'Out for Delivery', value: stats.out_for_delivery_orders, icon: Truck, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'Completed Orders', value: stats.completed_orders, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'Cancelled Orders', value: stats.cancelled_orders, icon: XCircle, color: 'text-red-600 bg-red-50' },
    { label: 'Pending Payments', value: stats.pending_payments, icon: CreditCard, color: 'text-rose-600 bg-rose-50' },
  ];

  const chartData =
    chartTab === 'daily'
      ? stats.daily_sales
      : chartTab === 'weekly'
        ? stats.weekly_sales
        : stats.monthly_sales;

  const maxSales = Math.max(...chartData.map((d) => d.sales_paise), 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E1410]">Admin Dashboard</h1>
          <p className="text-xs text-stone-500">Live overview of Mamta Fast Food Center</p>
        </div>
        <button
          onClick={fetchStats}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-orange-200 text-xs font-semibold text-stone-700 hover:bg-orange-50 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* 10 Overview Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-xl border border-orange-100 p-4 shadow-sm flex items-start justify-between gap-2"
            >
              <div>
                <p className="text-xs font-medium text-stone-500">{card.label}</p>
                <p className="text-xl font-bold text-[#1E1410] mt-1">{card.value}</p>
              </div>
              <div className={`p-2 rounded-lg ${card.color}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Sales Chart + Popular Items + Source Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-orange-100 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#EA580C]" />
              <h2 className="text-base font-bold text-[#1E1410]">Sales Overview</h2>
            </div>
            <div className="inline-flex rounded-lg bg-orange-50 p-1">
              {['daily', 'weekly', 'monthly'].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setChartTab(tab)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold capitalize transition cursor-pointer ${
                    chartTab === tab
                      ? 'bg-[#EA580C] text-white shadow-sm'
                      : 'text-stone-600 hover:text-[#1E1410]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="h-56 flex items-end gap-3 pt-4 border-b border-stone-100">
            {chartData.map((point) => {
              const heightPct = Math.max((point.sales_paise / maxSales) * 100, 4);
              return (
                <div key={point.label} className="flex-1 flex flex-col items-center gap-2 group">
                  <div className="text-[11px] font-semibold text-stone-600 opacity-0 group-hover:opacity-100 transition">
                    {formatINR(point.sales_paise)}
                  </div>
                  <div className="w-full max-w-[42px] bg-orange-100 rounded-t-md h-40 flex items-end overflow-hidden">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className="w-full bg-gradient-to-t from-[#EA580C] to-[#DC2626] rounded-t-md transition-all duration-300"
                    />
                  </div>
                  <span className="text-[11px] font-medium text-stone-500">{point.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-orange-100 p-5 shadow-sm">
            <h2 className="text-base font-bold text-[#1E1410] mb-3">Popular Food Items</h2>
            {stats.popular_items.length === 0 ? (
              <p className="text-xs text-stone-500">No orders recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {stats.popular_items.map((item, idx) => (
                  <div key={item.product_id} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-orange-100 text-[#EA580C] text-xs font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <div>
                        <p className="font-semibold text-[#1E1410]">{item.product_name}</p>
                        <p className="text-[11px] text-stone-500">{item.total_quantity} sold</p>
                      </div>
                    </div>
                    <span className="font-semibold text-stone-700">{formatINR(item.total_revenue_paise)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-orange-100 p-5 shadow-sm">
            <h2 className="text-base font-bold text-[#1E1410] mb-3">Order Source Breakdown</h2>
            {stats.source_breakdown.length === 0 ? (
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-emerald-700">
                  <MessageCircle className="w-4 h-4" /> WHATSAPP
                </span>
                <span className="text-xs text-stone-500">0 orders</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {stats.source_breakdown.map((src) => (
                  <div key={src.source} className="flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-2 font-semibold text-emerald-700">
                      <MessageCircle className="w-4 h-4" /> {src.source}
                    </span>
                    <span className="text-xs font-semibold text-stone-700">
                      {src.count} orders ({formatINR(src.sales_paise)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-white rounded-xl border border-orange-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-orange-100">
          <h2 className="text-base font-bold text-[#1E1410]">Recent Orders</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-orange-50/70 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-5 py-3">Order ID</th>
                <th className="px-5 py-3">Customer</th>
                <th className="px-5 py-3">Source</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Payment</th>
                <th className="px-5 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {stats.recent_orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-stone-500 text-xs">
                    No WhatsApp orders yet. Incoming AiSensy orders will appear here.
                  </td>
                </tr>
              ) : (
                stats.recent_orders.map((order) => (
                  <tr key={order.id} className="hover:bg-orange-50/40">
                    <td className="px-5 py-3 font-semibold text-[#1E1410]">{order.order_number}</td>
                    <td className="px-5 py-3">
                      <p className="font-medium">{order.customer_name}</p>
                      <p className="text-xs text-stone-500">{order.whatsapp_number}</p>
                    </td>
                    <td className="px-5 py-3">
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                        {order.source}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          STATUS_BADGE[order.status] || 'bg-stone-100 text-stone-700'
                        }`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs">
                      {order.payment_method} ({order.payment_status})
                    </td>
                    <td className="px-5 py-3 text-right font-semibold">
                      {formatINR(order.grand_total_paise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
