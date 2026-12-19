import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Sprout, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatRoleLabel } from '../utils/format';

export interface NavItem {
  label: string;
  to: string;
  icon: ReactNode;
  permission?: string;
}

interface PortalShellProps {
  portalLabel: string;
  accentLabel: string;
  navItems: NavItem[];
}

export function PortalShell({ portalLabel, accentLabel, navItems }: PortalShellProps) {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleItems = navItems.filter((item) => !item.permission || hasPermission(item.permission));

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-brand-900 text-slate-100">
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-400/30">
            <Sprout className="h-5 w-5 text-emerald-300" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">SSAgrotech</div>
            <div className="text-[11px] text-emerald-200/80">{portalLabel}</div>
          </div>
        </div>
        <button
          type="button"
          className="lg:hidden text-slate-300 hover:text-white"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to.split('/').length <= 2}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-emerald-500/20 text-white border border-emerald-400/25'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
              }`
            }
          >
            <span className="h-4 w-4 shrink-0 flex items-center justify-center">{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4 space-y-3">
        <div className="text-xs">
          <div className="font-medium text-white truncate">{user?.fullName}</div>
          <div className="text-emerald-200/70 truncate">{user?.email}</div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-2 text-xs font-medium text-white transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-50 w-64 max-w-[80vw]">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <div className="text-sm font-semibold text-slate-900">Sawariya Seth Agrotech</div>
              <div className="text-xs text-slate-500">{accentLabel}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {user?.roles.map((role) => (
              <span
                key={role}
                className="inline-flex items-center rounded-full bg-brand-50 border border-brand-100 px-2.5 py-0.5 text-xs font-medium text-brand-700"
              >
                {formatRoleLabel(role)}
              </span>
            ))}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
