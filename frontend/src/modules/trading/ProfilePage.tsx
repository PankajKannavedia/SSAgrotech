import { useQuery } from '@tanstack/react-query';
import { Landmark, UserCircle } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../services/api';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { formatDateTimeIST, formatINR, formatRoleLabel } from '../../utils/format';

interface SelfProfileResponse {
  user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    lastLoginAt: string | null;
    createdAt: string;
  };
  roles: string[];
  farmerProfile: {
    id: string;
    farmerCode: string;
    fullName: string;
    phone: string | null;
    village: string | null;
    district: string | null;
    state: string | null;
    pincode: string | null;
    address: string | null;
    bankSummary: {
      accountHolderName: string;
      bankName: string;
      accountNumberMasked: string;
      ifscCode: string;
      upiId: string | null;
    } | null;
    purchaseCount: number;
    totalPurchased: string;
    totalPaid: string;
    outstandingBalance: string;
  } | null;
  vendorProfile: {
    id: string;
    vendorCode: string;
    businessName: string;
    contactPerson: string | null;
    phone: string | null;
    gstNumber: string | null;
    city: string | null;
    state: string | null;
    address: string | null;
    saleCount: number;
    totalSold: string;
    totalPaid: string;
    outstandingBalance: string;
  } | null;
}

export function ProfilePage() {
  const query = useQuery({
    queryKey: ['self-profile'],
    queryFn: () => apiRequest<SelfProfileResponse>('/me/profile'),
  });

  if (query.isLoading) return <Spinner label="Loading profile..." />;
  if (query.isError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {query.error instanceof ApiClientError ? query.error.message : 'Unable to load profile.'}
      </div>
    );
  }

  const data = query.data!;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm flex items-start gap-4">
        <div className="rounded-full bg-brand-50 p-3 text-brand-700">
          <UserCircle className="h-8 w-8" />
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-900">{data.user.fullName}</h1>
          <p className="text-sm text-slate-600">{data.user.email}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {data.roles.map((r) => (
              <Badge key={r} tone="blue">{formatRoleLabel(r)}</Badge>
            ))}
          </div>
          <p className="text-xs text-slate-400 pt-1">Last login: {formatDateTimeIST(data.user.lastLoginAt)}</p>
        </div>
      </div>

      {data.farmerProfile && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Farmer Account Details</h2>
              <p className="text-xs font-mono text-slate-500">{data.farmerProfile.farmerCode}</p>
            </div>
            <Badge tone="green">{data.farmerProfile.purchaseCount} Deliveries</Badge>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg bg-slate-50 p-4 border border-slate-100">
            <div>
              <div className="text-xs text-slate-500">Total Delivered Value</div>
              <div className="text-lg font-bold text-slate-900">{formatINR(data.farmerProfile.totalPurchased)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Payments Received</div>
              <div className="text-lg font-bold text-emerald-700">{formatINR(data.farmerProfile.totalPaid)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Balance Receivable</div>
              <div className="text-lg font-bold text-amber-700">{formatINR(data.farmerProfile.outstandingBalance)}</div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
            <div><span className="text-slate-500">Phone:</span> {data.farmerProfile.phone ?? '—'}</div>
            <div><span className="text-slate-500">Village:</span> {data.farmerProfile.village ?? '—'}</div>
            <div><span className="text-slate-500">District / State:</span> {[data.farmerProfile.district, data.farmerProfile.state].filter(Boolean).join(', ') || '—'}</div>
            <div><span className="text-slate-500">Address:</span> {data.farmerProfile.address ?? '—'}</div>
          </div>
          {data.farmerProfile.bankSummary && (
            <div className="border-t border-slate-200 pt-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-2">
                <Landmark className="h-4 w-4 text-brand-700" />
                Linked Bank Account (Masked)
              </div>
              <div className="text-xs text-slate-600 space-y-1">
                <div>{data.farmerProfile.bankSummary.bankName} — {data.farmerProfile.bankSummary.accountNumberMasked}</div>
                <div>IFSC: <span className="font-mono">{data.farmerProfile.bankSummary.ifscCode}</span></div>
              </div>
            </div>
          )}
        </div>
      )}

      {data.vendorProfile && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{data.vendorProfile.businessName}</h2>
              <p className="text-xs font-mono text-slate-500">{data.vendorProfile.vendorCode}</p>
            </div>
            <Badge tone="blue">{data.vendorProfile.saleCount} Orders</Badge>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg bg-slate-50 p-4 border border-slate-100">
            <div>
              <div className="text-xs text-slate-500">Total Billed</div>
              <div className="text-lg font-bold text-slate-900">{formatINR(data.vendorProfile.totalSold)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Payments Made</div>
              <div className="text-lg font-bold text-emerald-700">{formatINR(data.vendorProfile.totalPaid)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Outstanding Payable</div>
              <div className="text-lg font-bold text-sky-700">{formatINR(data.vendorProfile.outstandingBalance)}</div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
            <div><span className="text-slate-500">Contact:</span> {data.vendorProfile.contactPerson ?? '—'}</div>
            <div><span className="text-slate-500">Phone:</span> {data.vendorProfile.phone ?? '—'}</div>
            <div><span className="text-slate-500">GST:</span> {data.vendorProfile.gstNumber ?? '—'}</div>
            <div><span className="text-slate-500">City / State:</span> {[data.vendorProfile.city, data.vendorProfile.state].filter(Boolean).join(', ') || '—'}</div>
          </div>
        </div>
      )}
    </div>
  );
}
