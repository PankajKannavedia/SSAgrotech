import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Search, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { createUserFormSchema, type CreateUserFormValues } from '../../validations/auth';
import { formatDateTimeIST, formatRoleLabel } from '../../utils/format';
import type { AdminUserRow, PaginatedResult } from '../../types/api';

export function UsersPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<{
    id: string;
    email: string;
    nextStatus: 'ACTIVE' | 'INACTIVE';
  } | null>(null);

  const usersQuery = useQuery({
    queryKey: ['admin-users', page, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PaginatedResult<AdminUserRow>>(`/admin/users?${params.toString()}`);
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserFormSchema),
    defaultValues: { roleCode: 'ORG_STAFF' },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateUserFormValues) =>
      apiRequest('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: values.fullName,
          email: values.email,
          phone: values.phone || undefined,
          password: values.password,
          roleCodes: [values.roleCode],
        }),
      }),
    onSuccess: () => {
      showToast('User account created.', 'success');
      reset({ roleCode: 'ORG_STAFF', fullName: '', email: '', phone: '', password: '' });
      setCreateOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Failed to create user.', 'error');
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACTIVE' | 'INACTIVE' }) =>
      apiRequest(`/admin/users/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      showToast('Account status updated.', 'success');
      setConfirmTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Failed to update status.', 'error');
    },
  });

  const canCreate = hasPermission('users.create');
  const canUpdate = hasPermission('users.update');
  const isSuperAdmin = currentUser?.roles.includes('SUPER_ADMIN') ?? false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">User Management</h1>
          <p className="text-sm text-slate-600">Manage staff, admin, farmer, and vendor accounts.</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
          >
            <Plus className="h-4 w-4" />
            Create User
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-200 p-4">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, email, or phone..."
            className="w-full max-w-md text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        {usersQuery.isLoading ? (
          <Spinner label="Loading users..." />
        ) : usersQuery.isError ? (
          <div className="p-6 text-sm text-red-700">
            {usersQuery.error instanceof ApiClientError
              ? usersQuery.error.message
              : 'Unable to load users.'}
          </div>
        ) : usersQuery.data && usersQuery.data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No matching users found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Roles</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Login</th>
                  {canUpdate && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersQuery.data?.items.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">{u.fullName}</td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.roles.map((r) => (
                          <Badge key={r.code} tone="blue">{formatRoleLabel(r.code)}</Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.status === 'ACTIVE' ? 'green' : u.status === 'LOCKED' ? 'amber' : 'red'}>
                        {u.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTimeIST(u.lastLoginAt)}</td>
                    {canUpdate && (
                      <td className="px-4 py-3 text-right">
                        {u.id !== currentUser?.id && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmTarget({
                                id: u.id,
                                email: u.email,
                                nextStatus: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                              })
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                              u.status === 'ACTIVE'
                                ? 'border-red-200 text-red-700 hover:bg-red-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {usersQuery.data && usersQuery.data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {usersQuery.data.pagination.page} of {usersQuery.data.pagination.totalPages} ({usersQuery.data.pagination.total} users)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded border border-slate-300 px-2.5 py-1 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= usersQuery.data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-slate-300 px-2.5 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create User Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Create User Account</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="space-y-3.5" noValidate>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
                <input {...register('fullName')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.fullName && <p className="text-xs text-red-600 mt-1">{errors.fullName.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input type="email" {...register('email')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.email && <p className="text-xs text-red-600 mt-1">{errors.email.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone (optional)</label>
                <input {...register('phone')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Initial password</label>
                <input type="password" {...register('password')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.password && <p className="text-xs text-red-600 mt-1">{errors.password.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select {...register('roleCode')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  {isSuperAdmin && <option value="SUPER_ADMIN">Super Admin</option>}
                  <option value="ADMIN">Admin</option>
                  <option value="ORG_STAFF">Organization Staff</option>
                  <option value="FARMER">Farmer</option>
                  <option value="VENDOR">Vendor</option>
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
                >
                  {createMutation.isPending ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.nextStatus === 'INACTIVE' ? 'Deactivate user account?' : 'Activate user account?'}
        description={
          confirmTarget?.nextStatus === 'INACTIVE'
            ? `Deactivating ${confirmTarget.email} will immediately revoke all active sessions.`
            : `Restore sign-in access for ${confirmTarget?.email}.`
        }
        confirmLabel={confirmTarget?.nextStatus === 'INACTIVE' ? 'Deactivate' : 'Activate'}
        destructive={confirmTarget?.nextStatus === 'INACTIVE'}
        loading={statusMutation.isPending}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmTarget) {
            statusMutation.mutate({ id: confirmTarget.id, status: confirmTarget.nextStatus });
          }
        }}
      />
    </div>
  );
}
