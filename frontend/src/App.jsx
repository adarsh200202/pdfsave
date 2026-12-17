import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import DashboardLayout from './layouts/DashboardLayout';
import LoginPage from './pages/LoginPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import AdminDocumentDetailPage from './pages/admin/AdminDocumentDetailPage';
import AdminDocumentsPage from './pages/admin/AdminDocumentsPage';
import AdminReportsPage from './pages/admin/AdminReportsPage';
import AdminRequiredFieldsPage from './pages/admin/AdminRequiredFieldsPage';
import AdminStaffPage from './pages/admin/AdminStaffPage';
import PdfEditorPage from './pages/staff/PdfEditorPage';
import StaffDashboardPage from './pages/staff/StaffDashboardPage';
import StaffRequiredFieldsPage from './pages/staff/StaffRequiredFieldsPage';

function RootRedirect() {
  const { loading, isAuthenticated, user } = useAuth();
  if (loading) return null;
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  return (
    <Navigate
      to={user.role === 'super_admin' ? '/admin/dashboard' : '/staff/dashboard'}
      replace
    />
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Super Admin Routes */}
          <Route element={<ProtectedRoute allowedRoles={['super_admin']} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
              <Route path="/admin/documents" element={<AdminDocumentsPage />} />
              <Route path="/admin/documents/:id" element={<AdminDocumentDetailPage />} />
              <Route path="/admin/required-fields" element={<AdminRequiredFieldsPage />} />
              <Route path="/admin/required-fields/:id" element={<AdminRequiredFieldsPage />} />
              <Route path="/admin/staff" element={<AdminStaffPage />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
            </Route>
          </Route>

          {/* Staff Routes */}
          <Route element={<ProtectedRoute allowedRoles={['staff']} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/staff/dashboard" element={<StaffDashboardPage />} />
              <Route path="/staff/required-fields" element={<StaffRequiredFieldsPage />} />
            </Route>
            <Route path="/staff/editor/:id" element={<PdfEditorPage />} />
          </Route>

          <Route path="*" element={<RootRedirect />} />
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
