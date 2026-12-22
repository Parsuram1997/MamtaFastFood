import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import CustomersPage from './pages/CustomersPage';
import DeliveryPage from './pages/DeliveryPage';
import LiveOrdersPage from './pages/LiveOrdersPage';
import KitchenPage from './pages/KitchenPage';
import MenuPage from './pages/MenuPage';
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
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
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
            <Route path="no-access" element={<DashboardPlaceholder />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
