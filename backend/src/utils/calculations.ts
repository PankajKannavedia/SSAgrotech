import Decimal from 'decimal.js';
import { ApiError } from './apiError';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type StrategyInput =
  | {
      strategy: 'PER_CRATE';
      crateCount: number;
      ratePerUnit: string | number;
    }
  | {
      strategy: 'CRATE_WEIGHT_KG';
      crateCount: number;
      weightPerCrateKg?: string | number;
      grossWeightKg?: string | number;
      tareWeightKg?: string | number;
      netWeightKg?: string | number;
      ratePerUnit: string | number;
    }
  | {
      strategy: 'CUSTOM_PENDING';
    };

export interface CalculationResult {
  strategy: StrategyInput['strategy'];
  crateCount: number | null;
  weightPerCrateKg: string | null;
  grossWeightKg: string | null;
  tareWeightKg: string | null;
  netWeightKg: string | null;
  ratePerUnit: string;
  lineTotal: string;
  breakdown: Record<string, string | number | null>;
}

function toNonNegativeDecimal(value: string | number, label: string): Decimal {
  const d = new Decimal(value);
  if (!d.isFinite() || d.isNegative()) {
    throw ApiError.badRequest(`${label} must be a finite non-negative number.`, 'INVALID_CALCULATION_INPUT');
  }
  return d;
}

/**
 * Authoritative decimal-safe line calculation.
 * Never uses JavaScript floating-point arithmetic for monetary totals.
 */
export function calculateProduceLine(input: StrategyInput): CalculationResult {
  if (input.strategy === 'CUSTOM_PENDING') {
    throw ApiError.badRequest(
      'Pricing calculation rules for this product are not yet configured.',
      'CALCULATION_RULE_PENDING'
    );
  }

  if (input.strategy === 'PER_CRATE') {
    if (!Number.isInteger(input.crateCount) || input.crateCount <= 0) {
      throw ApiError.badRequest('Crate count must be a positive integer.', 'INVALID_CALCULATION_INPUT');
    }
    const crates = new Decimal(input.crateCount);
    const rate = toNonNegativeDecimal(input.ratePerUnit, 'Rate per crate');
    const lineTotal = crates.mul(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    return {
      strategy: 'PER_CRATE',
      crateCount: input.crateCount,
      weightPerCrateKg: null,
      grossWeightKg: null,
      tareWeightKg: null,
      netWeightKg: null,
      ratePerUnit: rate.toFixed(2),
      lineTotal: lineTotal.toFixed(2),
      breakdown: {
        formula: 'crateCount * ratePerCrate',
        crateCount: input.crateCount,
        ratePerCrate: rate.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
      },
    };
  }

  // CRATE_WEIGHT_KG (Cucumber / Kheera)
  if (!Number.isInteger(input.crateCount) || input.crateCount <= 0) {
    throw ApiError.badRequest('Crate count must be a positive integer.', 'INVALID_CALCULATION_INPUT');
  }
  const crates = new Decimal(input.crateCount);
  const rate = toNonNegativeDecimal(input.ratePerUnit, 'Rate per kg');

  let weightPerCrate: Decimal | null = null;
  let grossWeight: Decimal | null = null;
  let tareWeight: Decimal | null = null;
  let netWeight: Decimal;
  let formula: string;

  if (input.netWeightKg !== undefined) {
    netWeight = toNonNegativeDecimal(input.netWeightKg, 'Net weight (kg)');
    if (input.grossWeightKg !== undefined) {
      grossWeight = toNonNegativeDecimal(input.grossWeightKg, 'Gross weight (kg)');
    }
    if (input.tareWeightKg !== undefined) {
      tareWeight = toNonNegativeDecimal(input.tareWeightKg, 'Tare weight (kg)');
    }
    formula = 'netWeightKg * ratePerKg';
  } else if (input.grossWeightKg !== undefined && input.tareWeightKg !== undefined) {
    grossWeight = toNonNegativeDecimal(input.grossWeightKg, 'Gross weight (kg)');
    tareWeight = toNonNegativeDecimal(input.tareWeightKg, 'Tare weight (kg)');
    if (tareWeight.gt(grossWeight)) {
      throw ApiError.badRequest('Tare weight cannot exceed gross weight.', 'INVALID_CALCULATION_INPUT');
    }
    netWeight = grossWeight.minus(tareWeight);
    formula = '(grossWeightKg - tareWeightKg) * ratePerKg';
  } else if (input.weightPerCrateKg !== undefined) {
    weightPerCrate = toNonNegativeDecimal(input.weightPerCrateKg, 'Weight per crate (kg)');
    netWeight = crates.mul(weightPerCrate);
    formula = 'crateCount * weightPerCrateKg * ratePerKg';
  } else {
    throw ApiError.badRequest(
      'Provide weightPerCrateKg, netWeightKg, or both grossWeightKg and tareWeightKg.',
      'INVALID_CALCULATION_INPUT'
    );
  }

  const netWeightRounded = netWeight.toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
  const lineTotal = netWeightRounded.mul(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    strategy: 'CRATE_WEIGHT_KG',
    crateCount: input.crateCount,
    weightPerCrateKg: weightPerCrate ? weightPerCrate.toFixed(3) : null,
    grossWeightKg: grossWeight ? grossWeight.toFixed(3) : null,
    tareWeightKg: tareWeight ? tareWeight.toFixed(3) : null,
    netWeightKg: netWeightRounded.toFixed(3),
    ratePerUnit: rate.toFixed(2),
    lineTotal: lineTotal.toFixed(2),
    breakdown: {
      formula,
      crateCount: input.crateCount,
      weightPerCrateKg: weightPerCrate ? weightPerCrate.toFixed(3) : null,
      grossWeightKg: grossWeight ? grossWeight.toFixed(3) : null,
      tareWeightKg: tareWeight ? tareWeight.toFixed(3) : null,
      netWeightKg: netWeightRounded.toFixed(3),
      ratePerKg: rate.toFixed(2),
      lineTotal: lineTotal.toFixed(2),
    },
  };
}
