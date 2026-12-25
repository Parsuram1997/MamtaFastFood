import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import RegisterRestaurantPage from './pages/RegisterRestaurantPage';
import SuperAdminPage from './pages/SuperAdminPage';
import SubscriptionPage from './pages/SubscriptionPage';
import DashboardPage from './pages/DashboardPage';
import CustomersPage from './pages/CustomersPage';
import DeliveryPage from './pages/DeliveryPage';
import LiveOrdersPage from './pages/LiveOrdersPage';
import KitchenPage from './pages/KitchenPage';
import MenuPage from './pages/MenuPage';
import InventoryPage from './pages/InventoryPage';
import FinancePage from './pages/FinancePage';
import PaymentsPage from './pages/PaymentsPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';
import StaffPage from './pages/StaffPage';
import WhatsAppPage from './pages/WhatsAppPage';
import PublicStorePage from './pages/PublicStorePage';
import TableManagementPage from './pages/TableManagementPage';
import DashboardPlaceholder from './pages/DashboardPlaceholder';

function getDefaultAllowedRoute(hasPermission) {
  const candidates = [
    { path: '/', check: () => hasPermission('dashboard', 'view') },
    { path: '/orders', check: () => hasPermission('orders', 'view') || hasPermission('kitchen', 'view') },
    { path: '/kitchen', check: () => hasPermission('kitchen', 'view') },
    { path: '/tables', check: () => hasPermission('orders', 'view') || hasPermission('orders', 'create') },
    { path: '/delivery', check: () => hasPermission('delivery', 'view') },
    { path: '/customers', check: () => hasPermission('customers', 'view') },
    { path: '/menu', check: () => hasPermission('menu', 'view') },
    { path: '/inventory/dashboard', check: () => hasPermission('inventory', 'view') },
    { path: '/finance/dashboard', check: () => hasPermission('finance', 'view') },
    { path: '/payments', check: () => hasPermission('payments', 'view') },
    { path: '/staff', check: () => hasPermission('staff', 'view') },
    { path: '/reports', check: () => hasPermission('reports', 'view') },
    { path: '/whatsapp', check: () => hasPermission('whatsapp', 'view') },
    { path: '/settings', check: () => hasPermission('settings', 'view') },
  ];
  return candidates.find((c) => c.check())?.path || '/no-access';
}

function ProtectedRoute({ children, anyOf = null }) {
  const { user, loading, hasPermission } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFF8F0] text-stone-600 text-sm">
        Loading...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (anyOf && !anyOf.some(([mod, act = 'view']) => hasPermission(mod, act))) {
    const fallback = getDefaultAllowedRoute(hasPermission);
    return <Navigate to={fallback} replace />;
  }
  return children;
}

export default function App() {
  const [hostResolution, setHostResolution] = useState(null);

  useEffect(() => {
    fetch('/api/saas/resolve')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setHostResolution(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    function syncFavicon() {
      fetch('/api/settings/public-brand')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          if (data.restaurant_name) {
            document.title = data.tagline ? `${data.restaurant_name} — ${data.tagline}` : data.restaurant_name;
          }
          if (data.logo_url) {
            const fav = document.getElementById('app-favicon');
            const apple = document.getElementById('app-apple-icon');
            if (fav) fav.href = data.logo_url;
            if (apple) apple.href = data.logo_url;
          }
        })
        .catch(() => {});
    }
    syncFavicon();
    window.addEventListener('settings-updated', syncFavicon);
    return () => window.removeEventListener('settings-updated', syncFavicon);
  }, []);

  if (hostResolution?.mode === 'SUPER_ADMIN') {
    return <SuperAdminPage />;
  }

  if (hostResolution?.mode === 'TENANT_PUBLIC' && hostResolution?.suspended) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFF8F0] p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-stone-200 p-6 text-center space-y-2 shadow-sm">
          <h1 className="text-xl font-bold text-stone-900">Store Temporarily Unavailable</h1>
          <p className="text-sm text-stone-600">
            {hostResolution.tenant?.name} is currently suspended. Please contact the restaurant owner.
          </p>
        </div>
      </div>
    );
  }

  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterRestaurantPage />} />
          <Route path="/super-admin" element={<SuperAdminPage />} />
          <Route path="/:slug/public" element={<PublicStorePage />} />
          <Route path="/r/:slug" element={<PublicStorePage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route
              index
              element={
                <ProtectedRoute anyOf={[['dashboard', 'view']]}>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="orders"
              element={
                <ProtectedRoute anyOf={[['orders', 'view'], ['kitchen', 'view']]}>
                  <LiveOrdersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="kitchen"
              element={
                <ProtectedRoute anyOf={[['kitchen', 'view']]}>
                  <KitchenPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="tables"
              element={
                <ProtectedRoute anyOf={[['orders', 'view'], ['orders', 'create']]}>
                  <TableManagementPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="customers"
              element={
                <ProtectedRoute anyOf={[['customers', 'view']]}>
                  <CustomersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="delivery"
              element={
                <ProtectedRoute anyOf={[['delivery', 'view']]}>
                  <DeliveryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="menu"
              element={
                <ProtectedRoute anyOf={[['menu', 'view']]}>
                  <MenuPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="inventory/*"
              element={
                <ProtectedRoute anyOf={[['inventory', 'view']]}>
                  <InventoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="finance/*"
              element={
                <ProtectedRoute anyOf={[['finance', 'view']]}>
                  <FinancePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="payments"
              element={
                <ProtectedRoute anyOf={[['payments', 'view']]}>
                  <PaymentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="staff"
              element={
                <ProtectedRoute anyOf={[['staff', 'view']]}>
                  <StaffPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="reports"
              element={
                <ProtectedRoute anyOf={[['reports', 'view']]}>
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="whatsapp"
              element={
                <ProtectedRoute anyOf={[['whatsapp', 'view']]}>
                  <WhatsAppPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="settings"
              element={
                <ProtectedRoute anyOf={[['settings', 'view']]}>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="subscription"
              element={
                <ProtectedRoute anyOf={[['settings', 'view']]}>
                  <SubscriptionPage />
                </ProtectedRoute>
              }
            />
            <Route path="no-access" element={<DashboardPlaceholder />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
