import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  FileCheck2,
  FileText,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'docvault_sidebar_collapsed';

const ADMIN_NAV = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/documents', label: 'PDF Documents', icon: FileText },
  { to: '/admin/required-fields', label: 'Required Fields', icon: ListChecks },
  { to: '/admin/staff', label: 'Staff Management', icon: Users },
  { to: '/admin/reports', label: 'Reports & Export', icon: BarChart3 },
];

const STAFF_NAV = [
  { to: '/staff/dashboard', label: 'Assigned PDFs', icon: FileCheck2 },
  { to: '/staff/required-fields', label: 'Required Fields', icon: ListChecks },
];

function readInitialSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function DashboardLayout() {
  const { user, isSuperAdmin, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readInitialSidebarCollapsed);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed));
    } catch {
      // Ignore storage failures in restricted browsing contexts
    }
  }, [sidebarCollapsed]);

  const navItems = isSuperAdmin ? ADMIN_NAV : STAFF_NAV;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderSidebarContent = (isCollapsed = false) => (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100">
      <div
        className={`flex items-center justify-between h-16 border-b border-slate-800 ${
          isCollapsed ? 'px-2 gap-1' : 'px-4 gap-2'
        }`}
      >
        <Link
          to={isSuperAdmin ? '/admin/dashboard' : '/staff/dashboard'}
          title={isCollapsed ? 'DocVault' : undefined}
          className={`flex items-center gap-2.5 min-w-0 ${isCollapsed ? 'shrink-0' : ''}`}
        >
          <div className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center shadow-sm shrink-0">
            <Shield className="w-4 h-4 text-white" />
          </div>
          {!isCollapsed ? (
            <div className="min-w-0">
              <span className="font-display font-bold text-base tracking-tight text-white block leading-none truncate">
                DocVault
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5 truncate">
                {isSuperAdmin ? 'Super Admin' : 'Staff Portal'}
              </span>
            </div>
          ) : null}
        </Link>

        <button
          type="button"
          onClick={() => setSidebarCollapsed((prev) => !prev)}
          className="hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!isCollapsed}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              title={isCollapsed ? item.label : undefined}
              aria-label={isCollapsed ? item.label : undefined}
              className={`flex items-center rounded-lg text-sm font-medium transition-colors ${
                isCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5'
              } ${
                active
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!isCollapsed ? <span className="truncate">{item.label}</span> : null}
            </Link>
          );
        })}
      </nav>

      <div className={`border-t border-slate-800 ${isCollapsed ? 'p-3' : 'p-4'}`}>
        <div
          className={`flex items-center mb-3 ${
            isCollapsed ? 'justify-center' : 'gap-3 px-1'
          }`}
          title={isCollapsed ? `${user?.name || 'User'} (${user?.email || ''})` : undefined}
        >
          <div className="w-9 h-9 rounded-full bg-slate-700 text-white font-semibold text-sm flex items-center justify-center shrink-0">
            {user?.name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          {!isCollapsed ? (
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">{user?.name}</p>
              <p className="text-xs text-slate-400 truncate">{user?.email}</p>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          title={isCollapsed ? 'Sign out' : undefined}
          aria-label={isCollapsed ? 'Sign out' : undefined}
          className={`w-full flex items-center justify-center gap-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 hover:text-white transition-colors ${
            isCollapsed ? 'p-2.5' : 'px-3 py-2'
          }`}
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!isCollapsed ? 'Sign out' : null}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:block lg:shrink-0 border-r border-slate-200 transition-[width] duration-200 ease-in-out ${
          sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(sidebarCollapsed)}</div>
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            {renderSidebarContent(false)}
          </aside>
        </div>
      ) : null}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden flex items-center justify-between px-4 h-14 bg-white border-b border-slate-200 sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-bold text-slate-900">DocVault</span>
          <div className="w-8" />
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
