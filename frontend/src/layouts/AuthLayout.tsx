import { Sprout } from 'lucide-react';
import { Outlet } from 'react-router-dom';

export function AuthLayout() {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      <div className="hidden lg:flex lg:w-5/12 flex-col justify-between bg-brand-900 text-white p-12">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-400/30">
            <Sprout className="h-6 w-6 text-emerald-300" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight">SSAgrotech</div>
            <div className="text-xs text-emerald-200">Sawariya Seth Agrotech</div>
          </div>
        </div>
        <div className="space-y-4 max-w-sm">
          <h1 className="text-3xl font-semibold leading-tight">
            Agriculture Trading &amp; Business Management Platform
          </h1>
          <p className="text-sm text-emerald-100/80 leading-relaxed">
            Role-based access for administrators, staff, farmers, and vendors — built with
            decimal-accurate produce pricing, full audit trails, and PostgreSQL integrity.
          </p>
          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10 text-xs">
            <div>
              <div className="font-semibold text-emerald-300">Tomato</div>
              <div className="text-emerald-100/70">Per crate</div>
            </div>
            <div>
              <div className="font-semibold text-emerald-300">Cucumber</div>
              <div className="text-emerald-100/70">Weight / crate</div>
            </div>
            <div>
              <div className="font-semibold text-emerald-300">Bamboo</div>
              <div className="text-emerald-100/70">Configurable</div>
            </div>
          </div>
        </div>
        <div className="text-xs text-emerald-200/60">
          Protected with Argon2id, short-lived tokens, and server-side RBAC.
        </div>
      </div>

      <main className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2.5 mb-8 justify-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-700 text-white">
              <Sprout className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold text-slate-900">SSAgrotech</span>
          </div>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
