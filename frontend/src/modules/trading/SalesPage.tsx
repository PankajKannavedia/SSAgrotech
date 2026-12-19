import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Eye, Plus, Printer, Search, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { formatINR } from '../../utils/format';
import { TradeFormModal } from './TradeFormModal';
import type { PaginatedResult, ProductItem, SaleRow, VendorRow } from '../../types/api';

const payTone = { UNPAID: 'red', PARTIAL: 'amber', PAID: 'green' } as const;

export function SalesPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [detail, setDetail] = useState<SaleRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SaleRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const canCreate = hasPermission('sales.create');
  const canApprove = hasPermission('sales.approve');

  const query = useQuery({
    queryKey: ['sales', page, search, paymentFilter],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (search.trim()) p.set('search', search.trim());
      if (paymentFilter) p.set('paymentStatus', paymentFilter);
      return apiRequest<PaginatedResult<SaleRow>>(`/sales?${p.toString()}`);
    },
  });

  const vendorsQuery = useQuery({
    queryKey: ['vendors-select'],
    enabled: canCreate && createOpen,
    queryFn: () => apiRequest<PaginatedResult<VendorRow>>('/vendors?page=1&limit=100&activeOnly=true'),
  });

  const productsQuery = useQuery({
    queryKey: ['products-select'],
    enabled: canCreate && createOpen,
    queryFn: () => apiRequest<{ items: ProductItem[] }>('/products'),
  });

  const createMutation = useMutation({
    mutationFn: (payload: {
      partyId: string;
      transactionDate: string;
      items: Array<Record<string, unknown>>;
      discountAmount: string;
      additionalCharges: string;
      deductions: string;
      remarks?: string;
      idempotencyKey: string;
    }) =>
      apiRequest('/sales', {
        method: 'POST',
        body: JSON.stringify({
          vendorId: payload.partyId,
          transactionDate: payload.transactionDate,
          items: payload.items,
          discountAmount: payload.discountAmount,
          additionalCharges: payload.additionalCharges,
          deductions: payload.deductions,
          remarks: payload.remarks,
          idempotencyKey: payload.idempotencyKey,
        }),
      }),
    onSuccess: () => {
      showToast('Sale recorded successfully.', 'success');
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ['sales'] });
      void qc.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to save sale.', 'error');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest(`/sales/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      showToast('Sale cancelled and logged.', 'success');
      setCancelTarget(null);
      setCancelReason('');
      void qc.invalidateQueries({ queryKey: ['sales'] });
      void qc.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to cancel sale.', 'error');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Sales</h1>
          <p className="text-sm text-slate-600">
            Produce sold to vendors — maintained strictly separate from purchase records.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
          >
            <Plus className="h-4 w-4" />
            New Sale
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col sm:flex-row gap-3 border-b border-slate-200 p-4">
          <div className="flex items-center gap-2 flex-1">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search reference or vendor..."
              className="w-full max-w-md text-sm focus:outline-none"
            />
          </div>
          <select
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
          >
            <option value="">All Payment Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partially Paid</option>
            <option value="PAID">Paid</option>
          </select>
        </div>

        {query.isLoading ? (
          <Spinner label="Loading sales..." />
        ) : query.isError ? (
          <div className="p-6 text-sm text-red-700">
            {query.error instanceof ApiClientError ? query.error.message : 'Unable to load sales.'}
          </div>
        ) : query.data && query.data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No sales transactions recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Ref</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3 text-right">Net Amount</th>
                  <th className="px-4 py-3 text-right">Received</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data?.items.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{row.saleRef}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.transactionDate}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{row.vendor?.businessName}</div>
                      <div className="text-xs text-slate-500">{row.vendor?.vendorCode}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">{formatINR(row.netAmount)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">{formatINR(row.paidAmount)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-sky-700">{formatINR(row.balanceAmount)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={payTone[row.paymentStatus]}>{row.paymentStatus}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={row.status === 'CONFIRMED' ? 'blue' : 'slate'}>{row.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetail(row)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                      {canApprove && row.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(row)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {createOpen && vendorsQuery.data && productsQuery.data && (
        <TradeFormModal
          open={createOpen}
          mode="SALE"
          partyLabel="Vendor"
          parties={vendorsQuery.data.items.map((v) => ({
            id: v.id,
            label: `${v.businessName} (${v.vendorCode})${v.city ? ` - ${v.city}` : ''}`,
          }))}
          products={productsQuery.data.items}
          submitting={createMutation.isPending}
          onClose={() => setCreateOpen(false)}
          onSubmit={(payload) => createMutation.mutate(payload)}
        />
      )}

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:static print:bg-white print:p-0" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto print:shadow-none print:border-0 print:max-w-none printable-invoice">
            <div className="flex items-start justify-between mb-5 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-brand-700">Sawariya Seth Agrotech</div>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">Sales Invoice — {detail.saleRef}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Bill To: <span className="font-medium text-slate-800">{detail.vendor?.businessName}</span> ({detail.vendor?.vendorCode}) • Date: {detail.transactionDate}
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / PDF
                </button>
                <button type="button" onClick={() => setDetail(null)} className="text-slate-400 hover:text-slate-600" aria-label="Close invoice">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 text-right">Crates</th>
                    <th className="px-3 py-2 text-right">Net Wt (kg)</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.items?.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.productNameSnapshot}</td>
                      <td className="px-3 py-2 text-right">{item.crateCount ?? '—'}</td>
                      <td className="px-3 py-2 text-right">{item.netWeightKg ?? '—'}</td>
                      <td className="px-3 py-2 text-right">{formatINR(item.ratePerUnit)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatINR(item.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 space-y-1 text-sm text-right">
              <div>Subtotal: {formatINR(detail.subtotal)}</div>
              {Number(detail.discountAmount) > 0 && <div>Discount: −{formatINR(detail.discountAmount)}</div>}
              {Number(detail.additionalCharges) > 0 && <div>Additional Charges: +{formatINR(detail.additionalCharges)}</div>}
              {Number(detail.deductions) > 0 && <div>Deductions: −{formatINR(detail.deductions)}</div>}
              <div className="font-bold text-slate-900 pt-1 border-t border-slate-200">Net Total: {formatINR(detail.netAmount)}</div>
              <div className="text-emerald-700">Received: {formatINR(detail.paidAmount)}</div>
              <div className="text-sky-700 font-semibold">Balance Due: {formatINR(detail.balanceAmount)}</div>
            </div>
            {detail.remarks && <p className="mt-3 text-xs text-slate-600">Remarks: {detail.remarks}</p>}
          </div>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200">
            <h3 className="text-lg font-semibold text-slate-900">Cancel {cancelTarget.saleRef}?</h3>
            <p className="mt-1 text-xs text-slate-600">
              Financial records are never permanently deleted. Cancellation is recorded in the audit trail.
            </p>
            <textarea
              rows={3}
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Enter cancellation reason (min 3 characters)..."
              className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Close
              </button>
              <button
                type="button"
                disabled={cancelReason.trim().length < 3 || cancelMutation.isPending}
                onClick={() => cancelMutation.mutate({ id: cancelTarget.id, reason: cancelReason.trim() })}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
