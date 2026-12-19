import { describe, expect, it } from 'vitest';
import { calculateProduceLine } from '../src/utils/calculations';

describe('calculateProduceLine (decimal-safe)', () => {
  it('calculates Tomato per crate accurately', () => {
    const result = calculateProduceLine({
      strategy: 'PER_CRATE',
      crateCount: 100,
      ratePerUnit: '250.00',
    });
    expect(result.lineTotal).toBe('25000.00');
    expect(result.crateCount).toBe(100);
    expect(result.ratePerUnit).toBe('250.00');
  });

  it('avoids floating-point drift on decimal rates', () => {
    const result = calculateProduceLine({
      strategy: 'PER_CRATE',
      crateCount: 3,
      ratePerUnit: '0.10',
    });
    expect(result.lineTotal).toBe('0.30');
  });

  it('calculates Cucumber by crates * weight per crate * rate per kg', () => {
    const result = calculateProduceLine({
      strategy: 'CRATE_WEIGHT_KG',
      crateCount: 20,
      weightPerCrateKg: '25',
      ratePerUnit: '30',
    });
    expect(result.netWeightKg).toBe('500.000');
    expect(result.lineTotal).toBe('15000.00');
  });

  it('calculates Cucumber using gross weight minus tare weight', () => {
    const result = calculateProduceLine({
      strategy: 'CRATE_WEIGHT_KG',
      crateCount: 10,
      grossWeightKg: '262.500',
      tareWeightKg: '12.500',
      ratePerUnit: '32.40',
    });
    expect(result.netWeightKg).toBe('250.000');
    expect(result.lineTotal).toBe('8100.00');
  });

  it('rejects tare weight greater than gross weight', () => {
    expect(() =>
      calculateProduceLine({
        strategy: 'CRATE_WEIGHT_KG',
        crateCount: 5,
        grossWeightKg: '10',
        tareWeightKg: '15',
        ratePerUnit: '30',
      })
    ).toThrow(/Tare weight/);
  });

  it('blocks Bamboo CUSTOM_PENDING until business rules are configured', () => {
    expect(() => calculateProduceLine({ strategy: 'CUSTOM_PENDING' })).toThrow(/not yet configured/i);
  });
});
