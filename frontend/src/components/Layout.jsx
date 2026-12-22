import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Armchair,
  BarChart3,
  Bell,
  ChefHat,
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
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WhatsAppIcon from './WhatsAppIcon';

export default function Layout() {
  const { user, token, hasPermission, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
    <div className="h-screen overflow-hidden flex bg-[#FFF8F0] text-[#1E1410]">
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

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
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

        <div className="p-4 border-t border-stone-800">
          <div className="mb-3 text-center">
            <p className="text-sm font-semibold truncate">{user?.full_name || brand.owner_name}</p>
            <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-orange-500/20 text-orange-300">
              {user?.role?.name}
            </span>
          </div>
          <a
            href="/mamtafastfood/public"
            target="_blank"
            rel="noreferrer"
            className="w-full mb-2 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-orange-500/20 hover:bg-[#EA580C] text-orange-200 hover:text-white text-sm font-medium transition border border-orange-500/30"
          >
            <ExternalLink className="w-4 h-4" />
            <span>View Store</span>
          </a>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-stone-800 hover:bg-red-600 text-stone-200 hover:text-white text-sm font-medium transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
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
