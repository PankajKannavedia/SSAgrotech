import { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { formatINR } from '../../utils/format';
import type { ProductItem } from '../../types/api';

export interface TradeFormLine {
  productId: string;
  crateCount: string;
  weightMode: 'PER_CRATE' | 'GROSS_TARE';
  weightPerCrateKg: string;
  grossWeightKg: string;
  tareWeightKg: string;
  ratePerUnit: string;
}

interface PartyOption {
  id: string;
  label: string;
}

interface TradeFormModalProps {
  open: boolean;
  mode: 'PURCHASE' | 'SALE';
  partyLabel: string;
  parties: PartyOption[];
  products: ProductItem[];
  submitting: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    partyId: string;
    transactionDate: string;
    items: Array<{
      productId: string;
      crateCount: number;
      weightPerCrateKg?: string;
      grossWeightKg?: string;
      tareWeightKg?: string;
      ratePerUnit: string;
    }>;
    discountAmount: string;
    additionalCharges: string;
    deductions: string;
    remarks?: string;
    idempotencyKey: string;
  }) => void;
}

function previewLineTotal(line: TradeFormLine, product?: ProductItem): { netWeightKg: number | null; total: number | null; error?: string } {
  if (!product) return { netWeightKg: null, total: null };
  if (product.calculationStrategy === 'CUSTOM_PENDING') {
    return { netWeightKg: null, total: null, error: 'Pricing rules pending specification.' };
  }
  const crates = Number(line.crateCount);
  const rate = Number(line.ratePerUnit);
  if (!Number.isInteger(crates) || crates <= 0 || !Number.isFinite(rate) || rate < 0) {
    return { netWeightKg: null, total: null };
  }
  if (product.calculationStrategy === 'PER_CRATE') {
    return { netWeightKg: null, total: Math.round(crates * rate * 100) / 100 };
  }
  if (line.weightMode === 'GROSS_TARE') {
    const gross = Number(line.grossWeightKg);
    const tare = Number(line.tareWeightKg);
    if (!Number.isFinite(gross) || !Number.isFinite(tare) || gross <= 0 || tare < 0) {
      return { netWeightKg: null, total: null };
    }
    if (tare > gross) return { netWeightKg: null, total: null, error: 'Tare cannot exceed gross.' };
    const net = Math.round((gross - tare) * 1000) / 1000;
    return { netWeightKg: net, total: Math.round(net * rate * 100) / 100 };
  }
  const wpc = Number(line.weightPerCrateKg);
  if (!Number.isFinite(wpc) || wpc <= 0) return { netWeightKg: null, total: null };
  const net = Math.round(crates * wpc * 1000) / 1000;
  return { netWeightKg: net, total: Math.round(net * rate * 100) / 100 };
}

export function TradeFormModal({
  open,
  mode,
  partyLabel,
  parties,
  products,
  submitting,
  onClose,
  onSubmit,
}: TradeFormModalProps) {
  const defaultProduct = products.find((p) => p.calculationStrategy !== 'CUSTOM_PENDING') ?? products[0];
  const today = new Date().toISOString().slice(0, 10);

  const [partyId, setPartyId] = useState('');
  const [transactionDate, setTransactionDate] = useState(today);
  const [discountAmount, setDiscountAmount] = useState('0.00');
  const [additionalCharges, setAdditionalCharges] = useState('0.00');
  const [deductions, setDeductions] = useState('0.00');
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState<TradeFormLine[]>(() => [
    {
      productId: defaultProduct?.id ?? '',
      crateCount: '1',
      weightMode: 'PER_CRATE',
      weightPerCrateKg: '25',
      grossWeightKg: '',
      tareWeightKg: '0',
      ratePerUnit: defaultProduct
        ? mode === 'PURCHASE'
          ? defaultProduct.defaultPurchaseRate
          : defaultProduct.defaultSellingRate
        : '0.00',
    },
  ]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const summary = useMemo(() => {
    const subtotal = lines.reduce((acc, line) => {
      const p = productMap.get(line.productId);
      const preview = previewLineTotal(line, p);
      return acc + (preview.total ?? 0);
    }, 0);
    const net =
      subtotal - (Number(discountAmount) || 0) + (Number(additionalCharges) || 0) - (Number(deductions) || 0);
    return { subtotal, net };
  }, [lines, productMap, discountAmount, additionalCharges, deductions]);

  if (!open) return null;

  const updateLine = (idx: number, patch: Partial<TradeFormLine>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.productId) {
          const prod = productMap.get(patch.productId);
          if (prod) {
            next.ratePerUnit = mode === 'PURCHASE' ? prod.defaultPurchaseRate : prod.defaultSellingRate;
          }
        }
        return next;
      })
    );
  };

  const addLine = () => {
    const p = defaultProduct;
    setLines((prev) => [
      ...prev,
      {
        productId: p?.id ?? '',
        crateCount: '1',
        weightMode: 'PER_CRATE',
        weightPerCrateKg: '25',
        grossWeightKg: '',
        tareWeightKg: '0',
        ratePerUnit: p ? (mode === 'PURCHASE' ? p.defaultPurchaseRate : p.defaultSellingRate) : '0.00',
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const idempotencyKey =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${mode}-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    onSubmit({
      partyId,
      transactionDate,
      items: lines.map((line) => {
        const prod = productMap.get(line.productId);
        const base = {
          productId: line.productId,
          crateCount: Number(line.crateCount),
          ratePerUnit: line.ratePerUnit || '0.00',
        };
        if (prod?.calculationStrategy === 'CRATE_WEIGHT_KG') {
          if (line.weightMode === 'GROSS_TARE') {
            return {
              ...base,
              grossWeightKg: line.grossWeightKg,
              tareWeightKg: line.tareWeightKg || '0',
            };
          }
          return { ...base, weightPerCrateKg: line.weightPerCrateKg };
        }
        return base;
      }),
      discountAmount: discountAmount || '0.00',
      additionalCharges: additionalCharges || '0.00',
      deductions: deductions || '0.00',
      remarks: remarks || undefined,
      idempotencyKey,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-3xl rounded-xl bg-white p-6 shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {mode === 'PURCHASE' ? 'Record Produce Purchase' : 'Record Produce Sale'}
            </h2>
            <p className="text-xs text-slate-500">
              Preview only — authoritative decimal calculation is enforced on the server inside a PostgreSQL transaction.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{partyLabel} *</label>
              <select
                required
                value={partyId}
                onChange={(e) => setPartyId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select {partyLabel.toLowerCase()}...</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Transaction Date *</label>
              <input
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Produce Line Items</h3>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product Line
              </button>
            </div>

            {lines.map((line, idx) => {
              const product = productMap.get(line.productId);
              const preview = previewLineTotal(line, product);
              return (
                <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Product *</label>
                      <select
                        required
                        value={line.productId}
                        onChange={(e) => updateLine(idx, { productId: e.target.value })}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.measurementUnit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Crates *</label>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        required
                        value={line.crateCount}
                        onChange={(e) => updateLine(idx, { crateCount: e.target.value })}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Rate ({product?.calculationStrategy === 'CRATE_WEIGHT_KG' ? '₹/kg' : '₹/crate'}) *
                      </label>
                      <input
                        required
                        value={line.ratePerUnit}
                        onChange={(e) => updateLine(idx, { ratePerUnit: e.target.value })}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2 text-right">
                      <div className="text-[11px] text-slate-500">Est. Total</div>
                      <div className="text-sm font-semibold text-slate-900">
                        {preview.total !== null ? formatINR(preview.total) : '—'}
                      </div>
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        disabled={lines.length === 1}
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                        title="Remove line"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {product?.calculationStrategy === 'CRATE_WEIGHT_KG' && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-200">
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Weight Entry Mode</label>
                        <select
                          value={line.weightMode}
                          onChange={(e) =>
                            updateLine(idx, { weightMode: e.target.value as 'PER_CRATE' | 'GROSS_TARE' })
                          }
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                        >
                          <option value="PER_CRATE">Crates × Avg Weight/Crate (kg)</option>
                          <option value="GROSS_TARE">Gross − Tare Weight (kg)</option>
                        </select>
                      </div>
                      {line.weightMode === 'PER_CRATE' ? (
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">Weight per Crate (kg) *</label>
                          <input
                            required
                            value={line.weightPerCrateKg}
                            onChange={(e) => updateLine(idx, { weightPerCrateKg: e.target.value })}
                            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                          />
                        </div>
                      ) : (
                        <>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">Gross Wt (kg) *</label>
                            <input
                              required
                              value={line.grossWeightKg}
                              onChange={(e) => updateLine(idx, { grossWeightKg: e.target.value })}
                              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">Tare Wt (kg)</label>
                            <input
                              value={line.tareWeightKg}
                              onChange={(e) => updateLine(idx, { tareWeightKg: e.target.value })}
                              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                            />
                          </div>
                        </>
                      )}
                      <div className="sm:col-span-2 flex items-end justify-end">
                        <div className="text-right">
                          <div className="text-[11px] text-slate-500">Net Wt</div>
                          <div className="text-xs font-semibold text-slate-800">
                            {preview.netWeightKg !== null ? `${preview.netWeightKg} kg` : '—'}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {preview.error && (
                    <div className="rounded bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-800">
                      {preview.error}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Discount (₹)</label>
              <input
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Additional Charges (₹)</label>
              <input
                value={additionalCharges}
                onChange={(e) => setAdditionalCharges(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Deductions (₹)</label>
              <input
                value={deductions}
                onChange={(e) => setDeductions(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Remarks (optional)</label>
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg bg-brand-50 border border-brand-100 p-4">
            <div className="text-xs text-slate-600">
              Subtotal: <span className="font-semibold text-slate-900">{formatINR(summary.subtotal)}</span>
            </div>
            <div className="text-base font-bold text-brand-900">
              Est. Net Total: {formatINR(summary.net)}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : mode === 'PURCHASE' ? 'Save Purchase' : 'Save Sale'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
