import { z } from 'zod';

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const listInventoryMovementsSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    productId: z.string().trim().max(64).optional(),
    movementType: z
      .enum([
        'PURCHASE_IN',
        'SALE_OUT',
        'ADJUSTMENT_IN',
        'ADJUSTMENT_OUT',
        'PURCHASE_CANCEL_OUT',
        'SALE_CANCEL_IN',
      ])
      .optional(),
  })
  .strict();

export const createInventoryAdjustmentSchema = z
  .object({
    productId: z.string().trim().min(1).max(64),
    direction: z.enum(['IN', 'OUT']),
    crateDelta: z.number().int().min(0).max(1_000_000).default(0),
    weightDeltaKg: z
      .string()
      .regex(/^\d+(\.\d{1,3})?$/, 'Enter a non-negative weight with up to 3 decimals')
      .default('0.000'),
    movementDate: isoDateSchema,
    notes: z.string().trim().min(3, 'Provide a reason/note for stock adjustment').max(300),
  })
  .strict()
  .refine((v) => v.crateDelta > 0 || Number(v.weightDeltaKg) > 0, {
    message: 'Adjustment must change crates or weight.',
  });

export const reportOverviewQuerySchema = z
  .object({
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
  })
  .strict();

export const partyLedgerQuerySchema = z
  .object({
    partyType: z.enum(['FARMER', 'VENDOR']),
    partyId: z.string().trim().min(1).max(64),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
  })
  .strict();
