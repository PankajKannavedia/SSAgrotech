import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Package, Pencil, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { formatINR } from '../../utils/format';
import { updateRatesFormSchema, type UpdateRatesFormValues } from '../../validations/auth';
import type { ProductItem } from '../../types/api';

const strategyLabels: Record<ProductItem['calculationStrategy'], string> = {
  PER_CRATE: 'Per Crate (Crates × Rate/Crate)',
  CRATE_WEIGHT_KG: 'Weight per Crate (Weight in Kg × Rate/Kg)',
  CUSTOM_PENDING: 'Pending Specification (Configurable)',
};

export function ProductsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ProductItem | null>(null);

  const productsQuery = useQuery({
    queryKey: ['admin-products'],
    queryFn: () => apiRequest<{ items: ProductItem[] }>('/admin/products'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateRatesFormValues>({
    resolver: zodResolver(updateRatesFormSchema),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: UpdateRatesFormValues }) =>
      apiRequest(`/admin/products/${id}/rates`, {
        method: 'PATCH',
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      showToast('Product rates updated and logged to price history.', 'success');
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-products'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to update rates.', 'error');
    },
  });

  const openEdit = (product: ProductItem) => {
    setEditing(product);
    reset({
      defaultPurchaseRate: product.defaultPurchaseRate,
      defaultSellingRate: product.defaultSellingRate,
      reason: '',
    });
  };

  const canManage = hasPermission('products.manage');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Products &amp; Pricing Rules</h1>
        <p className="text-sm text-slate-600">
          Purchase and selling rates are configured independently. Updating default rates never mutates historical transactions.
        </p>
      </div>

      {productsQuery.isLoading ? (
        <Spinner label="Loading products..." />
      ) : productsQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {productsQuery.error instanceof ApiClientError
            ? productsQuery.error.message
            : 'Unable to load products.'}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {productsQuery.data?.items.map((product) => (
            <div key={product.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-brand-50 p-2 text-brand-700">
                    <Package className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-slate-900">{product.name}</h2>
                    <span className="text-xs font-mono text-slate-500">{product.code}</span>
                  </div>
                </div>
                <Badge tone={product.calculationStrategy === 'CUSTOM_PENDING' ? 'amber' : 'green'}>
                  {product.measurementUnit}
                </Badge>
              </div>

              <div className="mt-4 text-xs text-slate-600">
                <div className="font-medium text-slate-700">Calculation Rule</div>
                <div className="mt-0.5">{strategyLabels[product.calculationStrategy]}</div>
                {product.metadata?.note && (
                  <p className="mt-1.5 text-slate-500 italic">{product.metadata.note}</p>
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 border border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">Default Purchase</div>
                  <div className="text-sm font-semibold text-slate-900">{formatINR(product.defaultPurchaseRate)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Default Selling</div>
                  <div className="text-sm font-semibold text-slate-900">{formatINR(product.defaultSellingRate)}</div>
                </div>
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() => openEdit(product)}
                  className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Update Default Rates
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Update Rates: {editing.name}</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={handleSubmit((values) => updateMutation.mutate({ id: editing.id, values }))}
              className="space-y-4"
              noValidate
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Purchase Rate (₹)
                </label>
                <input {...register('defaultPurchaseRate')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.defaultPurchaseRate && (
                  <p className="text-xs text-red-600 mt-1">{errors.defaultPurchaseRate.message}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Selling Rate (₹)
                </label>
                <input {...register('defaultSellingRate')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.defaultSellingRate && (
                  <p className="text-xs text-red-600 mt-1">{errors.defaultSellingRate.message}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Change Reason (optional)
                </label>
                <input {...register('reason')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Daily mandi rate update" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
                >
                  {updateMutation.isPending ? 'Saving...' : 'Save Rates'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
