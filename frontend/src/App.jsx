import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import CustomersPage from './pages/CustomersPage';
import DeliveryPage from './pages/DeliveryPage';
import LiveOrdersPage from './pages/LiveOrdersPage';
import MenuPage from './pages/MenuPage';
import PaymentsPage from './pages/PaymentsPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';
import StaffPage from './pages/StaffPage';
import WhatsAppPage from './pages/WhatsAppPage';
import PublicStorePage from './pages/PublicStorePage';
import DashboardPlaceholder from './pages/DashboardPlaceholder';

function ProtectedRoute({ children, ownerOnly = false }) {
  const { user, loading, isOwner } = useAuth();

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
  if (ownerOnly && !isOwner) {
    return <Navigate to="/" replace />;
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
            <Route index element={<DashboardPage />} />
            <Route path="orders" element={<LiveOrdersPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="delivery" element={<DeliveryPage />} />
            <Route
              path="menu"
              element={
                <ProtectedRoute ownerOnly>
                  <MenuPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="payments"
              element={
                <ProtectedRoute ownerOnly>
                  <PaymentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="staff"
              element={
                <ProtectedRoute ownerOnly>
                  <StaffPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="reports"
              element={
                <ProtectedRoute ownerOnly>
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="whatsapp"
              element={
                <ProtectedRoute ownerOnly>
                  <WhatsAppPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="settings"
              element={
                <ProtectedRoute ownerOnly>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
