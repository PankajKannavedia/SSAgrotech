import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import type { PermissionSummary, RoleSummary } from '../../types/api';

interface RolesResponse {
  roles: RoleSummary[];
  permissions: PermissionSummary[];
}

export function RolesPage() {
  const query = useQuery({
    queryKey: ['admin-roles'],
    queryFn: () => apiRequest<RolesResponse>('/admin/roles'),
  });

  if (query.isLoading) return <Spinner label="Loading roles and permissions..." />;
  if (query.isError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {query.error instanceof ApiClientError ? query.error.message : 'Unable to load roles.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Roles &amp; Granular Permissions</h1>
        <p className="text-sm text-slate-600">
          Every API endpoint enforces server-side permission checks derived from these role definitions and per-user overrides.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {query.data?.roles.map((role) => (
          <div key={role.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-brand-700" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{role.name}</h2>
                  <p className="text-xs font-mono text-slate-500">{role.code}</p>
                </div>
              </div>
              <Badge tone="blue">{role.userCount} users</Badge>
            </div>
            {role.description && <p className="mt-2 text-xs text-slate-600">{role.description}</p>}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {role.permissions.map((perm) => (
                <span
                  key={perm}
                  className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                >
                  {perm}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
