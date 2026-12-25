import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Armchair,
  BarChart3,
  Bell,
  Boxes,
  ChefHat,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CreditCard,
  ExternalLink,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquare,
  Settings,
  Truck,
  UserCog,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WhatsAppIcon from './WhatsAppIcon';

export default function Layout() {
  const { user, token, hasPermission, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [invOpen, setInvOpen] = useState(() => location.pathname.startsWith('/inventory'));
  const [finOpen, setFinOpen] = useState(() => location.pathname.startsWith('/finance'));

  useEffect(() => {
    if (location.pathname.startsWith('/inventory')) {
      setInvOpen(true);
      setFinOpen(false);
    } else if (location.pathname.startsWith('/finance')) {
      setFinOpen(true);
      setInvOpen(false);
    }
  }, [location.pathname]);
  const [brand, setBrand] = useState({
    restaurant_name: 'Mamta Fast Food',
    tagline: 'Har Bite Mein Swad!',
    logo_url: null,
    owner_name: '',
  });

  useEffect(() => {
    async function loadBrand() {
      if (!token) return;
      try {
        const res = await fetch('/api/settings', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setBrand({
            restaurant_name: data.restaurant_name || 'Mamta Fast Food',
            tagline: data.tagline || 'Har Bite Mein Swad!',
            logo_url: data.logo_url || null,
            owner_name: data.owner_name || '',
          });
        }
      } catch {
        // Keep fallback branding if settings fetch fails
      }
    }
    loadBrand();
    window.addEventListener('settings-updated', loadBrand);
    return () => window.removeEventListener('settings-updated', loadBrand);
  }, [token]);

  const inventorySubItems = [
    { to: '/inventory/dashboard', label: 'Inventory Dashboard' },
    { to: '/inventory/items', label: 'Inventory Items' },
    { to: '/inventory/categories', label: 'Categories' },
    { to: '/inventory/units', label: 'Units Management' },
    { to: '/inventory/purchases', label: 'Purchases' },
    { to: '/inventory/suppliers', label: 'Suppliers' },
    { to: '/inventory/recipes', label: 'Recipe Management' },
    { to: '/inventory/movements', label: 'Stock Movement' },
    { to: '/inventory/wastage', label: 'Wastage Management' },
    { to: '/inventory/adjustments', label: 'Stock Adjustment' },
    { to: '/inventory/audits', label: 'Stock Audit' },
    { to: '/inventory/reports', label: 'Inventory Reports' },
    { to: '/inventory/settings', label: 'Inventory Settings' },
  ];

  const financeSubItems = [
    { to: '/finance/dashboard', label: 'Finance Dashboard' },
    { to: '/finance/income', label: 'Income' },
    { to: '/finance/expenses', label: 'Expenses' },
    { to: '/finance/categories', label: 'Expense Categories' },
    { to: '/finance/transactions', label: 'Transactions' },
    { to: '/finance/accounts', label: 'Cash & Bank Accounts' },
    { to: '/finance/recurring', label: 'Recurring Expenses' },
    { to: '/finance/pnl', label: 'Profit & Loss' },
    { to: '/finance/reports', label: 'Financial Reports' },
    ...(hasPermission('finance', 'manage') ? [{ to: '/finance/settings', label: 'Finance Settings' }] : []),
  ];

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, allowed: hasPermission('dashboard', 'view') },
    {
      to: '/orders',
      label: 'Live Orders',
      icon: ClipboardList,
      allowed: hasPermission('orders', 'view') || hasPermission('kitchen', 'view'),
    },
    {
      to: '/kitchen',
      label: 'Kitchen',
      icon: ChefHat,
      allowed: hasPermission('kitchen', 'view'),
    },
    {
      to: '/tables',
      label: 'Manage Table',
      icon: Armchair,
      allowed: hasPermission('orders', 'view') || hasPermission('orders', 'create'),
    },
    { to: '/customers', label: 'Customers', icon: Users, allowed: hasPermission('customers', 'view') },
    { to: '/delivery', label: 'Delivery', icon: Truck, allowed: hasPermission('delivery', 'view') },
    { to: '/menu', label: 'Menu', icon: UtensilsCrossed, allowed: hasPermission('menu', 'view') },
    { to: '/inventory/dashboard', label: 'Inventory', icon: Boxes, isInventory: true, allowed: hasPermission('inventory', 'view') },
    { to: '/finance/dashboard', label: 'Finance', icon: Wallet, isFinance: true, allowed: hasPermission('finance', 'view') },
    { to: '/payments', label: 'Payments', icon: CreditCard, allowed: hasPermission('payments', 'view') },
    { to: '/staff', label: 'Staff', icon: UserCog, allowed: hasPermission('staff', 'view') },
    { to: '/reports', label: 'Reports', icon: BarChart3, allowed: hasPermission('reports', 'view') },
    { to: '/whatsapp', label: 'WhatsApp', icon: MessageSquare, allowed: hasPermission('whatsapp', 'view') },
    { to: '/settings', label: 'Settings', icon: Settings, allowed: hasPermission('settings', 'view') },
  ].filter((item) => item.allowed);

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="h-screen h-dvh overflow-hidden flex bg-[#FFF8F0] text-[#1E1410]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-30 w-52 bg-[#1E1410] text-stone-100 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-4 border-b border-stone-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {brand.logo_url ? (
              <img
                src={brand.logo_url}
                alt={brand.restaurant_name}
                className="w-9 h-9 rounded-lg object-cover shrink-0 border border-stone-700"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#EA580C] to-[#DC2626] flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5 text-white" />
              </div>
            )}
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight truncate">{brand.restaurant_name}</p>
              <p className="text-[11px] text-orange-400 truncate">{brand.tagline}</p>
            </div>
          </div>
          <button
            className="lg:hidden text-stone-400 hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-2 space-y-0.5 overflow-y-auto no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            if (item.isInventory) {
              const invActive = location.pathname.startsWith('/inventory');
              return (
                <div key="inventory-menu" className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setInvOpen((prev) => {
                        const next = !prev;
                        if (next) setFinOpen(false);
                        return next;
                      });
                      if (!invActive) {
                        navigate('/inventory/dashboard');
                        setSidebarOpen(false);
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-[13px] font-medium transition cursor-pointer ${
                      invActive
                        ? 'bg-[#EA580C] text-white shadow'
                        : 'text-stone-300 hover:bg-stone-800 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {invOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  {invOpen && (
                    <div className="ml-3.5 pl-2 border-l border-stone-700 space-y-0 py-0.5">
                      {inventorySubItems.map((sub) => (
                        <NavLink
                          key={sub.to}
                          to={sub.to}
                          onClick={() => setSidebarOpen(false)}
                          className={({ isActive }) =>
                            `block px-2 py-1 rounded-md text-[11.5px] font-medium transition ${
                              isActive
                                ? 'bg-orange-500/20 text-orange-300 font-semibold'
                                : 'text-stone-400 hover:bg-stone-800 hover:text-stone-100'
                            }`
                          }
                        >
                          {sub.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            }
            if (item.isFinance) {
              const finActive = location.pathname.startsWith('/finance');
              return (
                <div key="finance-menu" className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFinOpen((prev) => {
                        const next = !prev;
                        if (next) setInvOpen(false);
                        return next;
                      });
                      if (!finActive) {
                        navigate('/finance/dashboard');
                        setSidebarOpen(false);
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-[13px] font-medium transition cursor-pointer ${
                      finActive
                        ? 'bg-[#EA580C] text-white shadow'
                        : 'text-stone-300 hover:bg-stone-800 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {finOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                  {finOpen && (
                    <div className="ml-3.5 pl-2 border-l border-stone-700 space-y-0 py-0.5">
                      {financeSubItems.map((sub) => (
                        <NavLink
                          key={sub.to}
                          to={sub.to}
                          onClick={() => setSidebarOpen(false)}
                          className={({ isActive }) =>
                            `block px-2 py-1 rounded-md text-[11.5px] font-medium transition ${
                              isActive
                                ? 'bg-orange-500/20 text-orange-300 font-semibold'
                                : 'text-stone-400 hover:bg-stone-800 hover:text-stone-100'
                            }`
                          }
                        >
                          {sub.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            }
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition ${
                    isActive
                      ? 'bg-[#EA580C] text-white shadow'
                      : 'text-stone-300 hover:bg-stone-800 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-stone-800 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-1.5 px-1">
            <p className="text-xs font-semibold truncate">{user?.full_name || brand.owner_name}</p>
            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-orange-500/20 text-orange-300 shrink-0">
              {user?.role?.name}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <a
              href="/mamtafastfood/public"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-orange-500/20 hover:bg-[#EA580C] text-orange-200 hover:text-white text-[11px] font-medium transition border border-orange-500/30"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Store</span>
            </a>
            <button
              onClick={handleLogout}
              className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-stone-800 hover:bg-red-600 text-stone-200 hover:text-white text-[11px] font-medium transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-orange-100 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="lg:hidden p-2 rounded-lg text-stone-700 hover:bg-orange-50"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              {brand.logo_url ? (
                <img
                  src={brand.logo_url}
                  alt={brand.restaurant_name}
                  className="w-8 h-8 rounded-lg object-cover border border-orange-200 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#EA580C] to-[#DC2626] flex items-center justify-center shrink-0">
                  <Flame className="w-4 h-4 text-white" />
                </div>
              )}
              <div className="min-w-0">
                <p className="font-bold text-sm text-[#B91C1C] leading-tight truncate">{brand.restaurant_name}</p>
                <p className="text-[11px] text-[#EA580C] truncate">{brand.tagline}</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-stone-700">
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span>WhatsApp Ordering &amp; Restaurant Management</span>
            </div>
            {(hasPermission('orders', 'view') || hasPermission('kitchen', 'view')) && (
              <button
                onClick={() => navigate('/orders')}
                title="Live Orders"
                className="relative p-2 rounded-full hover:bg-orange-50 text-stone-600 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-600" />
              </button>
            )}
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-[#B91C1C] text-white flex items-center justify-center text-xs font-bold">
                {(user?.full_name || brand.owner_name || 'M').charAt(0).toUpperCase()}
              </div>
              <span className="hidden md:inline text-xs font-semibold text-[#1E1410]">
                {user?.full_name || brand.owner_name}
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
