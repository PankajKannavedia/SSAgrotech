import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Plus, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import type { PaginatedResult } from '../../types/api';

interface InventorySummaryItem {
  productId: string;
  code: string;
  name: string;
  category: string;
  measurementUnit: string;
  currentCrates: number;
  currentWeightKg: string;
  movementCount: number;
}

interface InventoryMovementRow {
  id: string;
  movementType: string;
  crateDelta: number;
  weightDeltaKg: string;
  referenceType: string;
  referenceCode: string | null;
  notes: string | null;
  movementDate: string;
  product: { id: string; code: string; name: string };
  createdBy: { id: string; fullName: string };
}

export function InventoryPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [productFilter, setProductFilter] = useState('');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [form, setForm] = useState({
    productId: '',
    direction: 'IN' as 'IN' | 'OUT',
    crateDelta: '0',
    weightDeltaKg: '0.000',
    movementDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const canManage = hasPermission('inventory.manage');

  const summaryQuery = useQuery({
    queryKey: ['inventory-summary'],
    queryFn: () => apiRequest<{ items: InventorySummaryItem[] }>('/inventory/summary'),
  });

  const movementsQuery = useQuery({
    queryKey: ['inventory-movements', page, productFilter],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '25' });
      if (productFilter) p.set('productId', productFilter);
      return apiRequest<PaginatedResult<InventoryMovementRow>>(`/inventory/movements?${p.toString()}`);
    },
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      apiRequest('/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          productId: form.productId,
          direction: form.direction,
          crateDelta: Number(form.crateDelta) || 0,
          weightDeltaKg: form.weightDeltaKg || '0.000',
          movementDate: form.movementDate,
          notes: form.notes,
        }),
      }),
    onSuccess: () => {
      showToast('Inventory adjustment recorded.', 'success');
      setAdjustOpen(false);
      setForm({ ...form, crateDelta: '0', weightDeltaKg: '0.000', notes: '' });
      void qc.invalidateQueries({ queryKey: ['inventory-summary'] });
      void qc.invalidateQueries({ queryKey: ['inventory-movements'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to save adjustment.', 'error');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Inventory &amp; Stock Movements</h1>
          <p className="text-sm text-slate-600">
            Real-time crate and weight balances derived automatically from purchases, sales, cancellations, and manual adjustments.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              if (!form.productId && summaryQuery.data?.items[0]) {
                setForm({ ...form, productId: summaryQuery.data.items[0].productId });
              }
              setAdjustOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
          >
            <Plus className="h-4 w-4" />
            Stock Adjustment
          </button>
        )}
      </div>

      {summaryQuery.isLoading ? (
        <Spinner label="Loading stock summary..." />
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {summaryQuery.data?.items.map((item) => (
            <div key={item.productId} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-brand-50 p-2 text-brand-700">
                    <Boxes className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-slate-900">{item.name}</h2>
                    <p className="text-xs font-mono text-slate-500">{item.code}</p>
                  </div>
                </div>
                <Badge tone="slate">{item.measurementUnit}</Badge>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 border border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">Current Crates</div>
                  <div className={`text-lg font-bold ${item.currentCrates < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                    {item.currentCrates}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Current Weight</div>
                  <div className={`text-lg font-bold ${Number(item.currentWeightKg) < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                    {item.currentWeightKg} kg
                  </div>
                </div>
              </div>
              <div className="mt-2 text-xs text-slate-500">{item.movementCount} movement entries</div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 p-4">
          <h2 className="text-sm font-semibold text-slate-900">Movement Ledger</h2>
          <select
            value={productFilter}
            onChange={(e) => {
              setProductFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
          >
            <option value="">All Products</option>
            {summaryQuery.data?.items.map((p) => (
              <option key={p.productId} value={p.productId}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {movementsQuery.isLoading ? (
          <Spinner label="Loading movements..." />
        ) : movementsQuery.data && movementsQuery.data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No inventory movements recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Movement</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3 text-right">Crate Δ</th>
                  <th className="px-4 py-3 text-right">Weight Δ (kg)</th>
                  <th className="px-4 py-3">Notes / Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movementsQuery.data?.items.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{m.movementDate}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{m.product.name}</td>
                    <td className="px-4 py-3">
                      <Badge tone={m.crateDelta >= 0 && Number(m.weightDeltaKg) >= 0 ? 'green' : 'amber'}>
                        {m.movementType}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{m.referenceCode ?? m.referenceType}</td>
                    <td className={`px-4 py-3 text-right font-semibold ${m.crateDelta >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {m.crateDelta > 0 ? `+${m.crateDelta}` : m.crateDelta}
                    </td>
                    <td className={`px-4 py-3 text-right font-semibold ${Number(m.weightDeltaKg) >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {Number(m.weightDeltaKg) > 0 ? `+${m.weightDeltaKg}` : m.weightDeltaKg}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{m.notes ?? '—'}</div>
                      <div className="text-slate-400">by {m.createdBy.fullName}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adjustOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Manual Stock Adjustment</h2>
              <button type="button" onClick={() => setAdjustOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                adjustMutation.mutate();
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Product *</label>
                <select
                  required
                  value={form.productId}
                  onChange={(e) => setForm({ ...form, productId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select product...</option>
                  {summaryQuery.data?.items.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Direction *</label>
                  <select
                    value={form.direction}
                    onChange={(e) => setForm({ ...form, direction: e.target.value as 'IN' | 'OUT' })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="IN">Stock In (+)</option>
                    <option value="OUT">Stock Out / Spoilage (−)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={form.movementDate}
                    onChange={(e) => setForm({ ...form, movementDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Crates</label>
                  <input
                    type="number"
                    min={0}
                    value={form.crateDelta}
                    onChange={(e) => setForm({ ...form, crateDelta: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Weight (kg)</label>
                  <input
                    value={form.weightDeltaKg}
                    onChange={(e) => setForm({ ...form, weightDeltaKg: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason / Notes *</label>
                <textarea
                  required
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Opening balance, grading loss, physical recount..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAdjustOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustMutation.isPending}
                  className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
                >
                  {adjustMutation.isPending ? 'Saving...' : 'Save Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
