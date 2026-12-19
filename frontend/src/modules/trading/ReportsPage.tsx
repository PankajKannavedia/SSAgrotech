import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, TrendingUp } from 'lucide-react';
import { apiRequest, ApiClientError, getAccessToken } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Spinner } from '../../components/Spinner';
import { formatINR } from '../../utils/format';
import type { FarmerRow, PaginatedResult, VendorRow } from '../../types/api';

interface OverviewResponse {
  totals: {
    purchaseCount: number;
    totalPurchases: string;
    purchasePaid: string;
    saleCount: number;
    totalSales: string;
    saleReceived: string;
    grossMargin: string;
    payablesToFarmers: string;
    receivablesFromVendors: string;
  };
  productBreakdown: Array<{
    productName: string;
    purchaseCrates: number;
    purchaseWeightKg: string;
    purchaseAmount: string;
    saleCrates: number;
    saleWeightKg: string;
    saleAmount: string;
    grossMargin: string;
  }>;
  paymentsByMode: Array<{
    partyType: string;
    modeName: string;
    count: number;
    amount: string;
  }>;
}

interface LedgerResponse {
  party: { partyType: string; partyId: string; partyCode: string; partyName: string };
  openingBalance: string;
  totalDebit: string;
  totalCredit: string;
  closingBalance: string;
  lines: Array<{
    date: string;
    reference: string;
    type: string;
    description: string;
    debit: string;
    credit: string;
    runningBalance: string;
  }>;
}

export function ReportsPage() {
  const { showToast } = useToast();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [partyType, setPartyType] = useState<'FARMER' | 'VENDOR'>('FARMER');
  const [partyId, setPartyId] = useState('');

  const overviewQuery = useQuery({
    queryKey: ['reports-overview', startDate, endDate],
    queryFn: () => {
      const p = new URLSearchParams();
      if (startDate) p.set('startDate', startDate);
      if (endDate) p.set('endDate', endDate);
      return apiRequest<OverviewResponse>(`/reports/overview?${p.toString()}`);
    },
  });

  const farmersQuery = useQuery({
    queryKey: ['farmers-rep'],
    enabled: partyType === 'FARMER',
    queryFn: () => apiRequest<PaginatedResult<FarmerRow>>('/farmers?page=1&limit=100'),
  });

  const vendorsQuery = useQuery({
    queryKey: ['vendors-rep'],
    enabled: partyType === 'VENDOR',
    queryFn: () => apiRequest<PaginatedResult<VendorRow>>('/vendors?page=1&limit=100'),
  });

  const ledgerQuery = useQuery({
    queryKey: ['party-ledger', partyType, partyId, startDate, endDate],
    enabled: Boolean(partyId),
    queryFn: () => {
      const p = new URLSearchParams({ partyType, partyId });
      if (startDate) p.set('startDate', startDate);
      if (endDate) p.set('endDate', endDate);
      return apiRequest<LedgerResponse>(`/reports/party-ledger?${p.toString()}`);
    },
  });

  const handleExportCsv = async () => {
    if (!partyId) return;
    try {
      const p = new URLSearchParams({ partyType, partyId });
      if (startDate) p.set('startDate', startDate);
      if (endDate) p.set('endDate', endDate);
      const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';
      const token = getAccessToken();
      const res = await fetch(`${base}/reports/party-ledger/export?${p.toString()}`, {
        headers: {
          'X-Requested-With': 'SSAgrotech-Web',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ssagrotech-ledger-${partyType.toLowerCase()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast('Unable to export CSV statement.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Financial Reports &amp; Statements</h1>
          <p className="text-sm text-slate-600">
            Live decimal-accurate trading totals, product margins, and Tally-style party account statements.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
            aria-label="Start date"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
            aria-label="End date"
          />
        </div>
      </div>

      {overviewQuery.isLoading ? (
        <Spinner label="Calculating live financial overview..." />
      ) : overviewQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {overviewQuery.error instanceof ApiClientError ? overviewQuery.error.message : 'Unable to load reports.'}
        </div>
      ) : overviewQuery.data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Total Purchases ({overviewQuery.data.totals.purchaseCount})</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{formatINR(overviewQuery.data.totals.totalPurchases)}</div>
              <div className="mt-1 text-xs text-amber-700">Payable: {formatINR(overviewQuery.data.totals.payablesToFarmers)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Total Sales ({overviewQuery.data.totals.saleCount})</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{formatINR(overviewQuery.data.totals.totalSales)}</div>
              <div className="mt-1 text-xs text-sky-700">Receivable: {formatINR(overviewQuery.data.totals.receivablesFromVendors)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Gross Trading Margin</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <div className={`mt-1 text-2xl font-bold ${Number(overviewQuery.data.totals.grossMargin) >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {formatINR(overviewQuery.data.totals.grossMargin)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Sales minus purchases</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Net Open Position</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {formatINR(
                  Number(overviewQuery.data.totals.receivablesFromVendors) -
                    Number(overviewQuery.data.totals.payablesToFarmers)
                )}
              </div>
              <div className="mt-1 text-xs text-slate-500">Receivable − payable</div>
            </div>
          </div>

          {overviewQuery.data.productBreakdown.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3.5 text-sm font-semibold text-slate-900">
                Product-Wise Margin Summary
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3 text-right">Bought Crates</th>
                      <th className="px-4 py-3 text-right">Purchase Value</th>
                      <th className="px-4 py-3 text-right">Sold Crates</th>
                      <th className="px-4 py-3 text-right">Sales Value</th>
                      <th className="px-4 py-3 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overviewQuery.data.productBreakdown.map((p) => (
                      <tr key={p.productName}>
                        <td className="px-4 py-3 font-medium text-slate-900">{p.productName}</td>
                        <td className="px-4 py-3 text-right">{p.purchaseCrates}</td>
                        <td className="px-4 py-3 text-right">{formatINR(p.purchaseAmount)}</td>
                        <td className="px-4 py-3 text-right">{p.saleCrates}</td>
                        <td className="px-4 py-3 text-right">{formatINR(p.saleAmount)}</td>
                        <td className={`px-4 py-3 text-right font-semibold ${Number(p.grossMargin) >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                          {formatINR(p.grossMargin)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* Party Statement / Tally-Style Ledger */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-200 p-4">
          <h2 className="text-sm font-semibold text-slate-900">Party Statement of Account (Ledger)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={partyType}
              onChange={(e) => {
                setPartyType(e.target.value as 'FARMER' | 'VENDOR');
                setPartyId('');
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
            >
              <option value="FARMER">Farmer</option>
              <option value="VENDOR">Vendor</option>
            </select>
            <select
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white min-w-[200px]"
            >
              <option value="">Select {partyType.toLowerCase()}...</option>
              {partyType === 'FARMER'
                ? farmersQuery.data?.items.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fullName} ({f.farmerCode})
                    </option>
                  ))
                : vendorsQuery.data?.items.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.businessName} ({v.vendorCode})
                    </option>
                  ))}
            </select>
            {partyId && (
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            )}
          </div>
        </div>

        {!partyId ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Select a farmer or vendor above to view their chronological ledger with opening and running balances.
          </div>
        ) : ledgerQuery.isLoading ? (
          <Spinner label="Loading statement..." />
        ) : ledgerQuery.data ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border-b border-slate-200 text-sm">
              <div>
                <div className="text-xs text-slate-500">Opening Balance</div>
                <div className="font-semibold text-slate-900">{formatINR(ledgerQuery.data.openingBalance)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Period Debits / Credits</div>
                <div className="font-medium text-slate-800">
                  {formatINR(ledgerQuery.data.totalDebit)} / {formatINR(ledgerQuery.data.totalCredit)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Closing Outstanding</div>
                <div className="font-bold text-brand-700">{formatINR(ledgerQuery.data.closingBalance)}</div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-right">Debit</th>
                    <th className="px-4 py-2.5 text-right">Credit</th>
                    <th className="px-4 py-2.5 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerQuery.data.lines.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No transactions in the selected period.
                      </td>
                    </tr>
                  ) : (
                    ledgerQuery.data.lines.map((line, i) => (
                      <tr key={`${line.reference}-${i}`} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{line.date}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{line.reference}</td>
                        <td className="px-4 py-2.5">
                          <Badge tone={line.type === 'PAYMENT' ? 'green' : 'blue'}>{line.type}</Badge>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600">{line.description}</td>
                        <td className="px-4 py-2.5 text-right">{Number(line.debit) > 0 ? formatINR(line.debit) : '—'}</td>
                        <td className="px-4 py-2.5 text-right text-emerald-700">
                          {Number(line.credit) > 0 ? formatINR(line.credit) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
                          {formatINR(line.runningBalance)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
