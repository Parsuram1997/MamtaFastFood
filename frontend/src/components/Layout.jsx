import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ClipboardList,
  CreditCard,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Truck,
  UserCog,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Layout() {
  const { user, isOwner, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, ownerOnly: false },
    { to: '/orders', label: 'Live Orders', icon: ClipboardList, ownerOnly: false },
    { to: '/customers', label: 'Customers', icon: Users, ownerOnly: false },
    { to: '/delivery', label: 'Delivery', icon: Truck, ownerOnly: false },
    { to: '/menu', label: 'Menu', icon: UtensilsCrossed, ownerOnly: true },
    { to: '/payments', label: 'Payments', icon: CreditCard, ownerOnly: true },
    { to: '/staff', label: 'Staff', icon: UserCog, ownerOnly: true },
    { to: '/reports', label: 'Reports', icon: BarChart3, ownerOnly: true },
    { to: '/whatsapp', label: 'WhatsApp', icon: MessageSquare, ownerOnly: true },
    { to: '/settings', label: 'Settings', icon: Settings, ownerOnly: true },
  ].filter((item) => !item.ownerOnly || isOwner);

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
        className={`fixed lg:static inset-y-0 left-0 z-30 w-64 bg-[#1E1410] text-stone-100 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 py-5 border-b border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#EA580C] to-[#DC2626] flex items-center justify-center">
              <Flame className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-sm leading-tight">Mamta Fast Food</p>
              <p className="text-[11px] text-orange-400">Har Bite Mein Swad!</p>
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
          <div className="mb-3">
            <p className="text-sm font-semibold truncate">{user?.full_name}</p>
            <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-orange-500/20 text-orange-300">
              {user?.role?.name}
            </span>
          </div>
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
        <header className="h-14 bg-white border-b border-orange-100 px-4 lg:px-6 flex items-center justify-between">
          <button
            className="lg:hidden p-2 rounded-lg text-stone-700 hover:bg-orange-50"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="text-xs font-medium text-stone-500 ml-auto">
            WhatsApp Ordering &amp; Restaurant Management
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
