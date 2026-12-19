import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthLayout } from '../layouts/AuthLayout';
import { AdminLayout, FarmerLayout, StaffLayout, VendorLayout } from '../layouts/RoleLayouts';
import { LoginPage, getHomePathForUser } from '../pages/LoginPage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { DashboardOverviewPage } from '../pages/DashboardOverviewPage';
import { UsersPage } from '../modules/admin/UsersPage';
import { RolesPage } from '../modules/admin/RolesPage';
import { ProductsPage } from '../modules/admin/ProductsPage';
import { AuditLogsPage } from '../modules/admin/AuditLogsPage';
import { FarmersPage } from '../modules/trading/FarmersPage';
import { VendorsPage } from '../modules/trading/VendorsPage';
import { PurchasesPage } from '../modules/trading/PurchasesPage';
import { SalesPage } from '../modules/trading/SalesPage';
import { PaymentsPage } from '../modules/trading/PaymentsPage';
import { InventoryPage } from '../modules/trading/InventoryPage';
import { ReportsPage } from '../modules/trading/ReportsPage';
import { ProfilePage } from '../modules/trading/ProfilePage';
import { ProtectedRoute } from './ProtectedRoute';
import { useAuth } from '../context/AuthContext';
import { Spinner } from '../components/Spinner';

function RootRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Spinner label="Loading SSAgrotech..." />
      </div>
    );
  }
  return <Navigate to={user ? getHomePathForUser(user) : '/login'} replace />;
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />

      {/* Public Authentication Routes */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Route>

      {/* Admin & Super Admin Portal */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardOverviewPage portalTitle="Admin Dashboard" />} />
        <Route
          path="users"
          element={
            <ProtectedRoute requiredPermission="users.view">
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="roles"
          element={
            <ProtectedRoute requiredPermission="roles.manage">
              <RolesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="products"
          element={
            <ProtectedRoute requiredPermission="products.view">
              <ProductsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="farmers"
          element={
            <ProtectedRoute requiredPermission="farmers.view">
              <FarmersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="vendors"
          element={
            <ProtectedRoute requiredPermission="vendors.view">
              <VendorsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="purchases"
          element={
            <ProtectedRoute requiredPermission="purchases.view">
              <PurchasesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="sales"
          element={
            <ProtectedRoute requiredPermission="sales.view">
              <SalesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="payments"
          element={
            <ProtectedRoute requiredPermission="payments.view">
              <PaymentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="audit-logs"
          element={
            <ProtectedRoute requiredPermission="audit.view">
              <AuditLogsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="inventory"
          element={
            <ProtectedRoute requiredPermission="inventory.view">
              <InventoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports"
          element={
            <ProtectedRoute requiredPermission="reports.view">
              <ReportsPage />
            </ProtectedRoute>
          }
        />
      </Route>

      {/* Organization Staff Portal */}
      <Route
        path="/staff"
        element={
          <ProtectedRoute allowedRoles={['ORG_STAFF']}>
            <StaffLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardOverviewPage portalTitle="Staff Workspace" />} />
        <Route
          path="products"
          element={
            <ProtectedRoute requiredPermission="products.view">
              <ProductsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="purchases"
          element={
            <ProtectedRoute requiredPermission="purchases.view">
              <PurchasesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="sales"
          element={
            <ProtectedRoute requiredPermission="sales.view">
              <SalesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="farmers"
          element={
            <ProtectedRoute requiredPermission="farmers.view">
              <FarmersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="vendors"
          element={
            <ProtectedRoute requiredPermission="vendors.view">
              <VendorsPage />
            </ProtectedRoute>
          }
        />
      </Route>

      {/* Farmer Self-Service Portal (ownership enforced server-side) */}
      <Route
        path="/farmer"
        element={
          <ProtectedRoute allowedRoles={['FARMER']}>
            <FarmerLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardOverviewPage portalTitle="Farmer Portal" />} />
        <Route path="purchases" element={<PurchasesPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      {/* Vendor Self-Service Portal (ownership enforced server-side) */}
      <Route
        path="/vendor"
        element={
          <ProtectedRoute allowedRoles={['VENDOR']}>
            <VendorLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardOverviewPage portalTitle="Vendor Portal" />} />
        <Route path="orders" element={<SalesPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}
