import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest, ApiClientError } from '../../services/api';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { formatDateTimeIST } from '../../utils/format';
import type { AuditLogRow, PaginatedResult } from '../../types/api';

export function AuditLogsPage() {
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['admin-audit-logs', page],
    queryFn: () => apiRequest<PaginatedResult<AuditLogRow>>(`/admin/audit-logs?page=${page}&limit=25`),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Audit Logs</h1>
        <p className="text-sm text-slate-600">
          Append-only record of authentication events, role updates, account status changes, and rate updates.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {query.isLoading ? (
          <Spinner label="Loading audit logs..." />
        ) : query.isError ? (
          <div className="p-6 text-sm text-red-700">
            {query.error instanceof ApiClientError ? query.error.message : 'Unable to load audit logs.'}
          </div>
        ) : query.data && query.data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No audit entries recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Timestamp (IST)</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Resource</th>
                  <th className="px-4 py-3">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data?.items.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {formatDateTimeIST(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{row.actor?.fullName ?? 'System'}</div>
                      <div className="text-xs text-slate-500">{row.actor?.email ?? '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          row.action.includes('SECURITY') || row.action.includes('LOCKED')
                            ? 'red'
                            : row.action.includes('FAILED') || row.action.includes('DEACTIVATED')
                              ? 'amber'
                              : 'slate'
                        }
                      >
                        {row.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {row.resourceType}
                      {row.resourceId ? `:${row.resourceId.slice(0, 10)}` : ''}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{row.ipAddress ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {query.data && query.data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {query.data.pagination.page} of {query.data.pagination.totalPages}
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
                disabled={page >= query.data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-slate-300 px-2.5 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
