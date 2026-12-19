import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Landmark, Pencil, Plus, Search, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { formatINR } from '../../utils/format';
import type { FarmerBankDetail, FarmerRow, PaginatedResult } from '../../types/api';

interface FarmerFormState {
  fullName: string;
  phone: string;
  email: string;
  village: string;
  district: string;
  state: string;
  pincode: string;
  address: string;
}

const emptyForm: FarmerFormState = {
  fullName: '',
  phone: '',
  email: '',
  village: '',
  district: '',
  state: '',
  pincode: '',
  address: '',
};

export function FarmersPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingFarmer, setEditingFarmer] = useState<FarmerRow | null>(null);
  const [form, setForm] = useState<FarmerFormState>(emptyForm);

  const [bankTarget, setBankTarget] = useState<FarmerRow | null>(null);
  const [bankForm, setBankForm] = useState({
    accountHolderName: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    upiId: '',
  });

  const canCreate = hasPermission('farmers.create');
  const canUpdate = hasPermission('farmers.update');
  const canViewBank = hasPermission('farmers.bank.view');
  const canUpdateBank = hasPermission('farmers.bank.update');

  const query = useQuery({
    queryKey: ['farmers', page, search],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (search.trim()) p.set('search', search.trim());
      return apiRequest<PaginatedResult<FarmerRow>>(`/farmers?${p.toString()}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editingFarmer
        ? apiRequest(`/farmers/${editingFarmer.id}`, {
            method: 'PATCH',
            body: JSON.stringify(form),
          })
        : apiRequest('/farmers', {
            method: 'POST',
            body: JSON.stringify(form),
          }),
    onSuccess: () => {
      showToast(editingFarmer ? 'Farmer updated.' : 'Farmer registered.', 'success');
      setModalOpen(false);
      setEditingFarmer(null);
      setForm(emptyForm);
      void qc.invalidateQueries({ queryKey: ['farmers'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to save farmer.', 'error');
    },
  });

  const bankMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/farmers/${bankTarget!.id}/bank`, {
        method: 'PUT',
        body: JSON.stringify({
          ...bankForm,
          ifscCode: bankForm.ifscCode.toUpperCase(),
          upiId: bankForm.upiId || undefined,
        }),
      }),
    onSuccess: () => {
      showToast('Farmer bank details saved (encrypted).', 'success');
      setBankTarget(null);
      void qc.invalidateQueries({ queryKey: ['farmers'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to save bank details.', 'error');
    },
  });

  const openBankModal = async (farmer: FarmerRow) => {
    setBankTarget(farmer);
    setBankForm({
      accountHolderName: farmer.fullName,
      bankName: '',
      accountNumber: '',
      ifscCode: '',
      upiId: '',
    });
    if (canViewBank && farmer.hasBankDetail) {
      try {
        const res = await apiRequest<{ bankDetail: FarmerBankDetail | null }>(`/farmers/${farmer.id}/bank`);
        if (res.bankDetail) {
          setBankForm({
            accountHolderName: res.bankDetail.accountHolderName,
            bankName: res.bankDetail.bankName,
            accountNumber: res.bankDetail.accountNumber ?? '',
            ifscCode: res.bankDetail.ifscCode,
            upiId: res.bankDetail.upiId ?? '',
          });
        }
      } catch (err) {
        showToast(err instanceof ApiClientError ? err.message : 'Restricted bank access.', 'error');
      }
    }
  };

  const openCreate = () => {
    setEditingFarmer(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (farmer: FarmerRow) => {
    setEditingFarmer(farmer);
    setForm({
      fullName: farmer.fullName,
      phone: farmer.phone ?? '',
      email: farmer.email ?? '',
      village: farmer.village ?? '',
      district: farmer.district ?? '',
      state: farmer.state ?? '',
      pincode: farmer.pincode ?? '',
      address: farmer.address ?? '',
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Farmers</h1>
          <p className="text-sm text-slate-600">
            Supplier profiles, purchase totals, and outstanding payable balances.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
          >
            <Plus className="h-4 w-4" />
            Register Farmer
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
            placeholder="Search by code, name, phone, or village..."
            className="w-full max-w-md text-sm focus:outline-none"
          />
        </div>

        {query.isLoading ? (
          <Spinner label="Loading farmers..." />
        ) : query.isError ? (
          <div className="p-6 text-sm text-red-700">
            {query.error instanceof ApiClientError ? query.error.message : 'Unable to load farmers.'}
          </div>
        ) : query.data && query.data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No farmers registered yet. Click &ldquo;Register Farmer&rdquo; to add your first supplier.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Farmer</th>
                  <th className="px-4 py-3">Village</th>
                  <th className="px-4 py-3 text-right">Total Purchased</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data?.items.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{f.farmerCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{f.fullName}</div>
                      <div className="text-xs text-slate-500">{f.phone ?? '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{f.village ?? '—'}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">{formatINR(f.totalPurchased)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">{formatINR(f.totalPaid)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-amber-700">
                      {formatINR(f.outstandingBalance)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={f.isActive ? 'green' : 'red'}>{f.isActive ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {(canViewBank || canUpdateBank) && (
                        <button
                          type="button"
                          onClick={() => void openBankModal(f)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                          title="Restricted Bank Details"
                        >
                          <Landmark className="h-3.5 w-3.5" />
                          Bank
                        </button>
                      )}
                      {canUpdate && (
                        <button
                          type="button"
                          onClick={() => openEdit(f)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      )}
                    </td>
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingFarmer ? `Edit Farmer (${editingFarmer.farmerCode})` : 'Register Farmer'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
            >
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Village</label>
                <input
                  value={form.village}
                  onChange={(e) => setForm({ ...form, village: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">District</label>
                <input
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                <input
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pincode</label>
                <input
                  value={form.pincode}
                  onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
                >
                  {saveMutation.isPending ? 'Saving...' : 'Save Farmer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {bankTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Restricted Bank Details</h2>
                <p className="text-xs text-slate-500">
                  {bankTarget.fullName} ({bankTarget.farmerCode}) — Encrypted at rest
                </p>
              </div>
              <button type="button" onClick={() => setBankTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                bankMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Account Holder Name *</label>
                <input
                  required
                  disabled={!canUpdateBank}
                  value={bankForm.accountHolderName}
                  onChange={(e) => setBankForm({ ...bankForm, accountHolderName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bank Name *</label>
                <input
                  required
                  disabled={!canUpdateBank}
                  value={bankForm.bankName}
                  onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Account Number *</label>
                <input
                  required
                  disabled={!canUpdateBank}
                  value={bankForm.accountNumber}
                  onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">IFSC Code *</label>
                <input
                  required
                  disabled={!canUpdateBank}
                  value={bankForm.ifscCode}
                  onChange={(e) => setBankForm({ ...bankForm, ifscCode: e.target.value.toUpperCase() })}
                  placeholder="SBIN0001234"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">UPI ID (optional)</label>
                <input
                  disabled={!canUpdateBank}
                  value={bankForm.upiId}
                  onChange={(e) => setBankForm({ ...bankForm, upiId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBankTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Close
                </button>
                {canUpdateBank && (
                  <button
                    type="submit"
                    disabled={bankMutation.isPending}
                    className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
                  >
                    {bankMutation.isPending ? 'Saving...' : 'Save Bank Details'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
