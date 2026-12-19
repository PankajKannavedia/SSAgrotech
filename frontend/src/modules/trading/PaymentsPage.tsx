import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { formatINR } from '../../utils/format';
import type {
  FarmerRow,
  PaginatedResult,
  PaymentModeItem,
  PaymentRow,
  PurchaseRow,
  SaleRow,
  VendorRow,
} from '../../types/api';

export function PaymentsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [partyFilter, setPartyFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<PaymentRow | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [form, setForm] = useState({
    partyType: 'FARMER' as 'FARMER' | 'VENDOR',
    partyId: '',
    paymentModeId: '',
    amount: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    transactionReference: '',
    remarks: '',
    purchaseId: '',
    saleId: '',
  });

  const canManage = hasPermission('payments.manage');

  const query = useQuery({
    queryKey: ['payments', page, partyFilter],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (partyFilter) p.set('partyType', partyFilter);
      return apiRequest<PaginatedResult<PaymentRow>>(`/payments?${p.toString()}`);
    },
  });

  const modesQuery = useQuery({
    queryKey: ['payment-modes'],
    enabled: createOpen,
    queryFn: () => apiRequest<{ items: PaymentModeItem[] }>('/payment-modes'),
  });

  const farmersQuery = useQuery({
    queryKey: ['farmers-pay'],
    enabled: createOpen && form.partyType === 'FARMER',
    queryFn: () => apiRequest<PaginatedResult<FarmerRow>>('/farmers?page=1&limit=100'),
  });

  const vendorsQuery = useQuery({
    queryKey: ['vendors-pay'],
    enabled: createOpen && form.partyType === 'VENDOR',
    queryFn: () => apiRequest<PaginatedResult<VendorRow>>('/vendors?page=1&limit=100'),
  });

  const openPurchasesQuery = useQuery({
    queryKey: ['open-purchases', form.partyId],
    enabled: createOpen && form.partyType === 'FARMER' && Boolean(form.partyId),
    queryFn: () =>
      apiRequest<PaginatedResult<PurchaseRow>>(
        `/purchases?page=1&limit=50&partyId=${form.partyId}&status=CONFIRMED`
      ),
  });

  const openSalesQuery = useQuery({
    queryKey: ['open-sales', form.partyId],
    enabled: createOpen && form.partyType === 'VENDOR' && Boolean(form.partyId),
    queryFn: () =>
      apiRequest<PaginatedResult<SaleRow>>(
        `/sales?page=1&limit=50&partyId=${form.partyId}&status=CONFIRMED`
      ),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `PAY-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      return apiRequest('/payments', {
        method: 'POST',
        body: JSON.stringify({
          partyType: form.partyType,
          partyId: form.partyId,
          paymentModeId: form.paymentModeId || undefined,
          amount: form.amount,
          paymentDate: form.paymentDate,
          transactionReference: form.transactionReference || undefined,
          remarks: form.remarks || undefined,
          purchaseId: form.partyType === 'FARMER' && form.purchaseId ? form.purchaseId : undefined,
          saleId: form.partyType === 'VENDOR' && form.saleId ? form.saleId : undefined,
          idempotencyKey,
        }),
      });
    },
    onSuccess: () => {
      showToast('Payment recorded atomically.', 'success');
      setCreateOpen(false);
      setForm({ ...form, partyId: '', amount: '', transactionReference: '', remarks: '', purchaseId: '', saleId: '' });
      void qc.invalidateQueries({ queryKey: ['payments'] });
      void qc.invalidateQueries({ queryKey: ['purchases'] });
      void qc.invalidateQueries({ queryKey: ['sales'] });
      void qc.invalidateQueries({ queryKey: ['farmers'] });
      void qc.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to record payment.', 'error');
    },
  });

  const reverseMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest(`/payments/${id}/reverse`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      showToast('Payment reversed and balances restored.', 'success');
      setReverseTarget(null);
      setReverseReason('');
      void qc.invalidateQueries({ queryKey: ['payments'] });
      void qc.invalidateQueries({ queryKey: ['purchases'] });
      void qc.invalidateQueries({ queryKey: ['sales'] });
      void qc.invalidateQueries({ queryKey: ['farmers'] });
      void qc.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to reverse payment.', 'error');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Payments</h1>
          <p className="text-sm text-slate-600">
            Separate farmer payouts and vendor receipts with atomic allocation and reversal audit trails.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
          >
            <Plus className="h-4 w-4" />
            Record Payment
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-end border-b border-slate-200 p-4">
          <select
            value={partyFilter}
            onChange={(e) => {
              setPartyFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
          >
            <option value="">All Parties</option>
            <option value="FARMER">Farmer Payouts</option>
            <option value="VENDOR">Vendor Receipts</option>
          </select>
        </div>

        {query.isLoading ? (
          <Spinner label="Loading payments..." />
        ) : query.isError ? (
          <div className="p-6 text-sm text-red-700">
            {query.error instanceof ApiClientError ? query.error.message : 'Unable to load payments.'}
          </div>
        ) : query.data && query.data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No payments recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Ref</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Party</th>
                  <th className="px-4 py-3">Allocated To</th>
                  <th className="px-4 py-3">Mode / UTR</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  {canManage && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data?.items.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{row.paymentRef}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.paymentDate}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{row.partyLabel}</div>
                      <div className="text-[11px] text-slate-500">{row.partyType}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {row.allocations.length
                        ? row.allocations.map((a) => a.purchaseRef ?? a.saleRef).join(', ')
                        : 'On Account'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{row.paymentMode?.name ?? '—'}</div>
                      <div className="font-mono text-slate-400">{row.transactionReference ?? ''}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatINR(row.amount)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={row.status === 'POSTED' ? 'green' : 'amber'}>{row.status}</Badge>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        {row.status === 'POSTED' && (
                          <button
                            type="button"
                            onClick={() => setReverseTarget(row)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reverse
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
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Record Payment</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="space-y-3.5"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Party Type *</label>
                  <select
                    value={form.partyType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        partyType: e.target.value as 'FARMER' | 'VENDOR',
                        partyId: '',
                        purchaseId: '',
                        saleId: '',
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="FARMER">Farmer (Payout)</option>
                    <option value="VENDOR">Vendor (Receipt)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={form.paymentDate}
                    onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {form.partyType === 'FARMER' ? 'Farmer *' : 'Vendor *'}
                </label>
                <select
                  required
                  value={form.partyId}
                  onChange={(e) => setForm({ ...form, partyId: e.target.value, purchaseId: '', saleId: '' })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select {form.partyType.toLowerCase()}...</option>
                  {form.partyType === 'FARMER'
                    ? farmersQuery.data?.items.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.fullName} ({f.farmerCode}) — Due {formatINR(f.outstandingBalance)}
                        </option>
                      ))
                    : vendorsQuery.data?.items.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.businessName} ({v.vendorCode}) — Due {formatINR(v.outstandingBalance)}
                        </option>
                      ))}
                </select>
              </div>

              {form.partyType === 'FARMER' && form.partyId && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Allocate to Purchase (optional)</label>
                  <select
                    value={form.purchaseId}
                    onChange={(e) => setForm({ ...form, purchaseId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">On Account (Unallocated)</option>
                    {openPurchasesQuery.data?.items
                      .filter((p) => Number(p.balanceAmount) > 0)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.purchaseRef} — Balance {formatINR(p.balanceAmount)}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {form.partyType === 'VENDOR' && form.partyId && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Allocate to Sale (optional)</label>
                  <select
                    value={form.saleId}
                    onChange={(e) => setForm({ ...form, saleId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">On Account (Unallocated)</option>
                    {openSalesQuery.data?.items
                      .filter((s) => Number(s.balanceAmount) > 0)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.saleRef} — Balance {formatINR(s.balanceAmount)}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount (₹) *</label>
                  <input
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={form.paymentModeId}
                    onChange={(e) => setForm({ ...form, paymentModeId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Select mode...</option>
                    {modesQuery.data?.items.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">UTR / Transaction Reference</label>
                <input
                  value={form.transactionReference}
                  onChange={(e) => setForm({ ...form, transactionReference: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Remarks</label>
                <input
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
                >
                  {createMutation.isPending ? 'Recording...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200">
            <h3 className="text-lg font-semibold text-slate-900">Reverse {reverseTarget.paymentRef}?</h3>
            <p className="mt-1 text-xs text-slate-600">
              Reversing {formatINR(reverseTarget.amount)} restores balances on any allocated purchases or sales.
            </p>
            <textarea
              rows={3}
              required
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Reason for reversal (min 3 characters)..."
              className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setReverseTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
                Close
              </button>
              <button
                type="button"
                disabled={reverseReason.trim().length < 3 || reverseMutation.isPending}
                onClick={() => reverseMutation.mutate({ id: reverseTarget.id, reason: reverseReason.trim() })}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                Confirm Reverse
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
