import { z } from 'zod';

const decimalMoneySchema = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, 'Enter a non-negative amount with up to 2 decimals');

const decimalWeightSchema = z
  .string()
  .regex(/^\d+(\.\d{1,3})?$/, 'Enter a non-negative weight with up to 3 decimals');

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

// ---------- FARMERS ----------

export const listPartyQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(120).optional(),
    activeOnly: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
  })
  .strict();

export const createFarmerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().max(20).optional(),
    email: z.string().trim().email().max(255).toLowerCase().optional().or(z.literal('')),
    village: z.string().trim().max(100).optional(),
    district: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    pincode: z.string().trim().max(12).optional(),
    address: z.string().trim().max(400).optional(),
  })
  .strict();

export const updateFarmerSchema = createFarmerSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .strict();

export const upsertFarmerBankSchema = z
  .object({
    accountHolderName: z.string().trim().min(2).max(120),
    bankName: z.string().trim().min(2).max(120),
    accountNumber: z.string().trim().min(6).max(30).regex(/^[0-9A-Za-z]+$/, 'Invalid account number'),
    ifscCode: z.string().trim().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code (e.g., SBIN0001234)'),
    upiId: z.string().trim().max(100).optional(),
  })
  .strict();

// ---------- VENDORS ----------

export const createVendorSchema = z
  .object({
    businessName: z.string().trim().min(2).max(150),
    contactPerson: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(20).optional(),
    email: z.string().trim().email().max(255).toLowerCase().optional().or(z.literal('')),
    gstNumber: z.string().trim().max(20).optional(),
    address: z.string().trim().max(400).optional(),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    pincode: z.string().trim().max(12).optional(),
  })
  .strict();

export const updateVendorSchema = createVendorSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .strict();

// ---------- PRODUCTS ----------

export const createProductSchema = z
  .object({
    code: z.string().trim().min(2).max(40).regex(/^[A-Z0-9_]+$/, 'Use uppercase letters, digits, or _'),
    name: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(80),
    measurementUnit: z.enum(['CRATE', 'KG', 'CUSTOM']),
    calculationStrategy: z.enum(['PER_CRATE', 'CRATE_WEIGHT_KG', 'CUSTOM_PENDING']),
    defaultPurchaseRate: decimalMoneySchema,
    defaultSellingRate: decimalMoneySchema,
    metadata: z.record(z.unknown()).optional(),
  })
  .strict();

export const updateProductStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

// ---------- PURCHASES & SALES ----------

export const tradeLineItemSchema = z
  .object({
    productId: z.string().trim().min(1).max(64),
    crateCount: z.number().int().positive().max(1_000_000),
    weightPerCrateKg: decimalWeightSchema.optional(),
    grossWeightKg: decimalWeightSchema.optional(),
    tareWeightKg: decimalWeightSchema.optional(),
    netWeightKg: decimalWeightSchema.optional(),
    ratePerUnit: decimalMoneySchema,
  })
  .strict();

export const listTransactionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(120).optional(),
    partyId: z.string().trim().max(64).optional(),
    paymentStatus: z.enum(['UNPAID', 'PARTIAL', 'PAID']).optional(),
    status: z.enum(['DRAFT', 'CONFIRMED', 'CANCELLED', 'REVERSED']).optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
  })
  .strict();

export const createPurchaseSchema = z
  .object({
    farmerId: z.string().trim().min(1).max(64),
    transactionDate: isoDateSchema,
    items: z.array(tradeLineItemSchema).min(1, 'Add at least one product line').max(50),
    discountAmount: decimalMoneySchema.optional().default('0.00'),
    additionalCharges: decimalMoneySchema.optional().default('0.00'),
    deductions: decimalMoneySchema.optional().default('0.00'),
    remarks: z.string().trim().max(500).optional(),
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
  })
  .strict();

export const createSaleSchema = z
  .object({
    vendorId: z.string().trim().min(1).max(64),
    transactionDate: isoDateSchema,
    items: z.array(tradeLineItemSchema).min(1, 'Add at least one product line').max(50),
    discountAmount: decimalMoneySchema.optional().default('0.00'),
    additionalCharges: decimalMoneySchema.optional().default('0.00'),
    deductions: decimalMoneySchema.optional().default('0.00'),
    remarks: z.string().trim().max(500).optional(),
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
  })
  .strict();

export const cancelTransactionSchema = z
  .object({
    reason: z.string().trim().min(3, 'Provide a cancellation reason').max(300),
  })
  .strict();

// ---------- PAYMENTS ----------

export const listPaymentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    partyType: z.enum(['FARMER', 'VENDOR']).optional(),
    partyId: z.string().trim().max(64).optional(),
    status: z.enum(['POSTED', 'REVERSED']).optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
  })
  .strict();

export const createPaymentSchema = z
  .object({
    partyType: z.enum(['FARMER', 'VENDOR']),
    partyId: z.string().trim().min(1).max(64),
    paymentModeId: z.string().trim().min(1).max(64).optional(),
    amount: z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/, 'Enter a valid amount')
      .refine((v) => Number(v) > 0, 'Amount must be greater than zero'),
    paymentDate: isoDateSchema,
    transactionReference: z.string().trim().max(120).optional(),
    remarks: z.string().trim().max(500).optional(),
    purchaseId: z.string().trim().min(1).max(64).optional(),
    saleId: z.string().trim().min(1).max(64).optional(),
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
  })
  .strict();

export const reversePaymentSchema = z
  .object({
    reason: z.string().trim().min(3, 'Provide a reversal reason').max(300),
  })
  .strict();
