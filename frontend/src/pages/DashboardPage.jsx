import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  ChefHat,
  CreditCard,
  Eye,
  Flag,
  Flame,
  Globe,
  IndianRupee,
  MessageCircle,
  PackageCheck,
  PieChart,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WhatsAppIcon from '../components/WhatsAppIcon';

function formatINR(paise) {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

const STATUS_BADGE = {
  NEW: 'bg-orange-100 text-orange-800',
  ACCEPTED: 'bg-sky-100 text-sky-800',
  CONFIRMED: 'bg-sky-100 text-sky-800',
  PREPARING: 'bg-amber-100 text-amber-800',
  READY_FOR_PICKUP: 'bg-purple-100 text-purple-800',
  OUT_FOR_DELIVERY: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-red-100 text-red-800',
  REJECTED: 'bg-red-100 text-red-800',
};

const AVATAR_COLORS = [
  'bg-rose-100 text-rose-700',
  'bg-blue-100 text-blue-700',
  'bg-emerald-100 text-emerald-700',
  'bg-purple-100 text-purple-700',
  'bg-amber-100 text-amber-700',
];

export default function DashboardPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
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
      if (!res.ok) throw new Error('Failed to load dashboard');
      setStats(await res.json());
    } catch (err) {
      setError(err.message || 'Error loading dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchStats();
  }, []);

  if (loading && !stats) {
    return <div className="text-sm text-stone-500">Loading Admin Dashboard...</div>;
  }

  if (error && !stats) {
    return <div className="text-sm text-red-600">{error}</div>;
  }

  const kpis = [
    { label: "Today's Total Orders", value: stats?.today_total_orders ?? stats?.today_orders ?? 0, icon: ShoppingCart, bg: 'bg-orange-50 text-[#EA580C]', badge: '+26%' },
    { label: "Today's Total Sales", value: formatINR(stats?.today_total_sales_paise ?? stats?.today_sales_paise ?? 0), icon: IndianRupee, bg: 'bg-amber-50 text-amber-600', badge: '+32%' },
    { label: 'New Orders', value: stats?.new_orders ?? 0, icon: Bell, bg: 'bg-orange-50 text-orange-600' },
    { label: 'Accepted Orders', value: stats?.accepted_orders ?? 0, icon: CheckCircle2, bg: 'bg-emerald-50 text-emerald-600' },
    { label: 'Preparing Orders', value: stats?.preparing_orders ?? 0, icon: ChefHat, bg: 'bg-purple-50 text-purple-600' },
    { label: 'Ready Orders', value: stats?.ready_orders ?? 0, icon: PackageCheck, bg: 'bg-indigo-50 text-indigo-600' },
    { label: 'Out for Delivery', value: stats?.out_for_delivery_orders ?? 0, icon: Truck, bg: 'bg-violet-50 text-violet-600' },
    { label: 'Completed Orders', value: stats?.completed_orders ?? 0, icon: Flag, bg: 'bg-emerald-50 text-emerald-600' },
    { label: 'Cancelled Orders', value: stats?.cancelled_orders ?? 0, icon: XCircle, bg: 'bg-red-50 text-red-600' },
    { label: 'Pending Payments', value: stats?.pending_payments ?? 0, icon: CreditCard, bg: 'bg-rose-50 text-rose-600' },
  ];

  const chartData =
    chartTab === 'weekly'
      ? stats?.weekly_sales || stats?.daily_sales || []
      : chartTab === 'monthly'
      ? stats?.monthly_sales || stats?.daily_sales || []
      : stats?.daily_sales || [];

  const maxSale = Math.max(...chartData.map((d) => d.sales_paise || 0), 100);
  const popularItems = stats?.popular_items || [];
  const recentOrders = stats?.recent_orders || [];
  const whatsappOrders = stats?.whatsapp_orders ?? stats?.today_orders ?? 0;
  const whatsappSales = stats?.whatsapp_sales_paise ?? stats?.today_sales_paise ?? 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">Admin Dashboard</h1>
            <p className="text-xs text-stone-500">Live overview of Mamta Fast Food Center</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-stone-200 text-xs font-medium text-stone-700">
            <Calendar className="w-3.5 h-3.5 text-stone-400" />
            {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
          </div>
          <button
            onClick={fetchStats}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-[#1E1410] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => navigate('/reports')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Report &amp; Analytics
          </button>
        </div>
      </div>

      {/* 10 KPI Cards (2 rows of 5) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="bg-white rounded-xl border border-stone-200 p-4 flex items-center gap-3 shadow-2xs">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${k.bg}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-stone-500 truncate">{k.label}</p>
                <div className="flex items-center gap-1.5">
                  <span className="text-xl font-bold text-[#1E1410]">{k.value}</span>
                  {k.badge && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                      {k.badge}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Middle Row: Sales Overview + Popular Items & Order Source */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Sales Overview */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-stone-200 p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#EA580C]" />
              <h2 className="text-sm font-bold text-[#1E1410]">Sales Overview</h2>
            </div>
            <div className="inline-flex rounded-lg border border-stone-200 p-0.5 bg-stone-50">
              {['daily', 'weekly', 'monthly'].map((t) => (
                <button
                  key={t}
                  onClick={() => setChartTab(t)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                    chartTab === t ? 'bg-[#EA580C] text-white' : 'text-stone-600 hover:text-[#1E1410]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="h-52 flex items-end justify-between gap-3 pt-6 px-2 border-b border-stone-100">
            {chartData.length === 0 ? (
              <div className="w-full text-center text-xs text-stone-400 self-center">No sales data yet</div>
            ) : (
              chartData.map((d, idx) => {
                const pct = Math.max(8, Math.round(((d.sales_paise || 0) / maxSale) * 100));
                const isLast = idx === chartData.length - 1;
                return (
                  <div key={d.label || idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        isLast ? 'bg-red-600 text-white' : 'text-stone-600'
                      }`}
                    >
                      {formatINR(d.sales_paise)}
                    </span>
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full max-w-[46px] rounded-t-lg transition-all ${
                        isLast ? 'bg-[#EA580C]' : 'bg-orange-200/80 hover:bg-orange-300'
                      }`}
                    />
                    <span className="text-[11px] text-stone-500 pb-2">{d.label}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Popular Food Items + Order Source Breakdown */}
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-stone-200 p-4">
            <div className="flex items-center gap-2 mb-3">
              <Flame className="w-4 h-4 text-[#EA580C]" />
              <h2 className="text-sm font-bold text-[#1E1410]">Popular Food Items</h2>
            </div>
            <div className="space-y-2.5">
              {popularItems.length === 0 ? (
                <p className="text-xs text-stone-400">No items sold yet</p>
              ) : (
                popularItems.slice(0, 5).map((item, idx) => (
                  <div key={item.name || idx} className="flex items-center justify-between text-xs py-1 border-b border-stone-100 last:border-0">
                    <div className="flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-orange-100 text-[#EA580C] font-bold flex items-center justify-center text-[10px]">
                        {idx + 1}
                      </span>
                      <div>
                        <p className="font-semibold text-[#1E1410]">{item.name}</p>
                        <p className="text-[10px] text-stone-400">{item.quantity_sold ?? item.count ?? 0} sold</p>
                      </div>
                    </div>
                    <span className="font-bold text-[#1E1410]">{formatINR(item.revenue_paise ?? 0)}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-stone-200 p-4">
            <div className="flex items-center gap-2 mb-3">
              <PieChart className="w-4 h-4 text-[#EA580C]" />
              <h2 className="text-sm font-bold text-[#1E1410]">Order Source Breakdown</h2>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-stone-700">
                  <WhatsAppIcon className="w-4 h-4 shrink-0" />
                  WHATSAPP
                </span>
                <span className="font-semibold text-[#1E1410]">
                  {whatsappOrders} orders ({formatINR(whatsappSales)})
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-stone-100 overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: '100%' }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center gap-2">
          <ShoppingCart className="w-4 h-4 text-[#EA580C]" />
          <h2 className="text-sm font-bold text-[#1E1410]">Recent Orders</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-stone-50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
              <tr>
                <th className="text-left px-4 py-3">#</th>
                <th className="text-left px-4 py-3">Order ID</th>
                <th className="text-left px-4 py-3">Customer</th>
                <th className="text-left px-4 py-3">Source</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Payment</th>
                <th className="text-left px-4 py-3">Total</th>
                <th className="text-left px-4 py-3">Time</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-stone-400">
                    No recent orders.
                  </td>
                </tr>
              ) : (
                recentOrders.map((o, idx) => (
                  <tr key={o.id} className="hover:bg-orange-50/30">
                    <td className="px-4 py-3 text-stone-500 font-medium">{idx + 1}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#1E1410]">{o.order_number}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center font-bold text-[10px] ${AVATAR_COLORS[idx % AVATAR_COLORS.length]}`}>
                          {(o.customer_name || 'C').charAt(0).toUpperCase()}
                        </span>
                        <span className="font-medium text-[#1E1410]">{o.customer_name || 'Walk-in'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {o.source === 'WEB' ? (
                        <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                          <Globe className="w-3.5 h-3.5 shrink-0" />
                          Website
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-stone-600">
                          <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                          {o.source || 'WhatsApp'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${STATUS_BADGE[o.status] || 'bg-stone-100 text-stone-700'}`}>
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${o.payment_status === 'PAID' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {o.payment_status || 'Pending'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-[#1E1410]">{formatINR(o.grand_total_paise ?? o.total_paise)}</td>
                    <td className="px-4 py-3 text-stone-500">
                      {o.created_at ? new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => navigate('/orders')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-50 font-medium text-stone-700 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        View
                      </button>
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
