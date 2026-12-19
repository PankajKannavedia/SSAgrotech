import { Link } from 'react-router-dom';
import {
  Activity,
  Building2,
  CheckCircle2,
  CreditCard,
  Package,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tractor,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Badge } from '../components/Badge';
import { formatRoleLabel } from '../utils/format';

export function DashboardOverviewPage({ portalTitle }: { portalTitle: string }) {
  const { user, hasPermission } = useAuth();
  const isAdmin = user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN');
  const isStaff = user?.roles.includes('ORG_STAFF');
  const basePath = isAdmin ? '/admin' : isStaff ? '/staff' : user?.roles.includes('FARMER') ? '/farmer' : '/vendor';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{portalTitle}</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Welcome back, <span className="font-medium text-slate-900">{user?.fullName}</span>.
          </p>
        </div>
        <Badge tone="green">Phase 3 Core Trading Active</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Assigned Roles</span>
            <ShieldCheck className="h-5 w-5 text-brand-700" />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {user?.roles.map((r) => (
              <Badge key={r} tone="blue">{formatRoleLabel(r)}</Badge>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {user?.permissions.length ?? 0} granular permissions enforced server-side.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Active Security Controls</span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-600">
            <li>• Argon2id + HttpOnly refresh rotation</li>
            <li>• AES-256-GCM encrypted farmer bank details</li>
            <li>• Decimal-safe server-side calculations</li>
            <li>• Ownership-scoped IDOR protection</li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Produce Calculation Rules</span>
            <Package className="h-5 w-5 text-brand-700" />
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-600">
            <li>• <strong>Tomato:</strong> Crates × Rate per Crate</li>
            <li>• <strong>Cucumber:</strong> Weight (kg) × Rate per Kg</li>
            <li>• <strong>Bamboo:</strong> Extensible (pending formula)</li>
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4">Quick Access</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {hasPermission('farmers.view') && (isAdmin || isStaff) && (
            <Link to={`${basePath}/farmers`} className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 hover:border-brand-600 hover:bg-brand-50/40 transition-colors">
              <Tractor className="h-5 w-5 text-brand-700 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Farmers</div>
                <div className="text-xs text-slate-600 mt-0.5">Register suppliers &amp; view payable balances.</div>
              </div>
            </Link>
          )}
          {hasPermission('vendors.view') && (isAdmin || isStaff) && (
            <Link to={`${basePath}/vendors`} className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 hover:border-brand-600 hover:bg-brand-50/40 transition-colors">
              <Store className="h-5 w-5 text-brand-700 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Vendors</div>
                <div className="text-xs text-slate-600 mt-0.5">Manage buyers &amp; receivable balances.</div>
              </div>
            </Link>
          )}
          {hasPermission('purchases.view') && (isAdmin || isStaff || user?.roles.includes('FARMER')) && (
            <Link to={`${basePath}/purchases`} className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 hover:border-brand-600 hover:bg-brand-50/40 transition-colors">
              <ShoppingCart className="h-5 w-5 text-brand-700 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Purchases</div>
                <div className="text-xs text-slate-600 mt-0.5">Record &amp; review produce purchases.</div>
              </div>
            </Link>
          )}
          {hasPermission('sales.view') && (isAdmin || isStaff || user?.roles.includes('VENDOR')) && (
            <Link to={user?.roles.includes('VENDOR') && !isAdmin && !isStaff ? '/vendor/orders' : `${basePath}/sales`} className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 hover:border-brand-600 hover:bg-brand-50/40 transition-colors">
              <Building2 className="h-5 w-5 text-brand-700 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Sales</div>
                <div className="text-xs text-slate-600 mt-0.5">Manage vendor sales &amp; statuses.</div>
              </div>
            </Link>
          )}
          {hasPermission('payments.view') && (isAdmin || user?.roles.includes('FARMER') || user?.roles.includes('VENDOR')) && (
            <Link to={`${basePath}/payments`} className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 hover:border-brand-600 hover:bg-brand-50/40 transition-colors">
              <CreditCard className="h-5 w-5 text-brand-700 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Payments</div>
                <div className="text-xs text-slate-600 mt-0.5">Record, allocate &amp; reverse payments.</div>
              </div>
            </Link>
          )}
          {hasPermission('users.view') && isAdmin && (
            <Link to="/admin/users" className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 hover:border-brand-600 hover:bg-brand-50/40 transition-colors">
              <Users className="h-5 w-5 text-brand-700 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Users</div>
                <div className="text-xs text-slate-600 mt-0.5">Manage accounts, roles &amp; access.</div>
              </div>
            </Link>
          )}
          {hasPermission('audit.view') && isAdmin && (
            <Link to="/admin/audit-logs" className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 hover:border-brand-600 hover:bg-brand-50/40 transition-colors">
              <Activity className="h-5 w-5 text-brand-700 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Audit Logs</div>
                <div className="text-xs text-slate-600 mt-0.5">Immutable record of system changes.</div>
              </div>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
