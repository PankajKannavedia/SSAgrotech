import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { formatINR } from '../../utils/format';
import type { PaginatedResult, VendorRow } from '../../types/api';

const emptyForm = {
  businessName: '',
  contactPerson: '',
  phone: '',
  email: '',
  gstNumber: '',
  city: '',
  state: '',
  pincode: '',
  address: '',
};

export function VendorsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VendorRow | null>(null);
  const [form, setForm] = useState(emptyForm);

  const canCreate = hasPermission('vendors.create');
  const canUpdate = hasPermission('vendors.update');

  const query = useQuery({
    queryKey: ['vendors', page, search],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), limit: '20' });
      if (search.trim()) p.set('search', search.trim());
      return apiRequest<PaginatedResult<VendorRow>>(`/vendors?${p.toString()}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? apiRequest(`/vendors/${editing.id}`, { method: 'PATCH', body: JSON.stringify(form) })
        : apiRequest('/vendors', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      showToast(editing ? 'Vendor updated.' : 'Vendor registered.', 'success');
      setModalOpen(false);
      setEditing(null);
      setForm(emptyForm);
      void qc.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to save vendor.', 'error');
    },
  });

  const openEdit = (v: VendorRow) => {
    setEditing(v);
    setForm({
      businessName: v.businessName,
      contactPerson: v.contactPerson ?? '',
      phone: v.phone ?? '',
      email: v.email ?? '',
      gstNumber: v.gstNumber ?? '',
      city: v.city ?? '',
      state: v.state ?? '',
      pincode: v.pincode ?? '',
      address: v.address ?? '',
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Vendors</h1>
          <p className="text-sm text-slate-600">
            Buyer business accounts, sales totals, and outstanding receivable balances.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setForm(emptyForm);
              setModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
          >
            <Plus className="h-4 w-4" />
            Register Vendor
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
            placeholder="Search by code, business, contact, phone, or city..."
            className="w-full max-w-md text-sm focus:outline-none"
          />
        </div>

        {query.isLoading ? (
          <Spinner label="Loading vendors..." />
        ) : query.isError ? (
          <div className="p-6 text-sm text-red-700">
            {query.error instanceof ApiClientError ? query.error.message : 'Unable to load vendors.'}
          </div>
        ) : query.data && query.data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No vendors registered yet. Click &ldquo;Register Vendor&rdquo; to add your first buyer.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Business</th>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3 text-right">Total Sales</th>
                  <th className="px-4 py-3 text-right">Received</th>
                  <th className="px-4 py-3 text-right">Receivable</th>
                  <th className="px-4 py-3">Status</th>
                  {canUpdate && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data?.items.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{v.vendorCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{v.businessName}</div>
                      <div className="text-xs text-slate-500">{v.contactPerson ?? v.phone ?? '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{v.city ?? '—'}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">{formatINR(v.totalSold)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">{formatINR(v.totalPaid)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-sky-700">
                      {formatINR(v.outstandingBalance)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={v.isActive ? 'green' : 'red'}>{v.isActive ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    {canUpdate && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(v)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editing ? `Edit Vendor (${editing.vendorCode})` : 'Register Vendor'}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Business Name *</label>
                <input
                  required
                  value={form.businessName}
                  onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person</label>
                <input
                  value={form.contactPerson}
                  onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">GST Number</label>
                <input
                  value={form.gstNumber}
                  onChange={(e) => setForm({ ...form, gstNumber: e.target.value.toUpperCase() })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                <input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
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
                  {saveMutation.isPending ? 'Saving...' : 'Save Vendor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
