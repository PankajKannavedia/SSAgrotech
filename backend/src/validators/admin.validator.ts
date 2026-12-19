import { z } from 'zod';

export const paginationQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export const createUserSchema = z
  .object({
    email: z.string().trim().email().max(255).toLowerCase(),
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().max(20).optional(),
    password: z
      .string()
      .min(12, 'Password must be at least 12 characters')
      .max(128)
      .regex(/[A-Z]/, 'Must contain an uppercase letter')
      .regex(/[a-z]/, 'Must contain a lowercase letter')
      .regex(/[0-9]/, 'Must contain a number'),
    roleCodes: z.array(z.string().trim().min(2).max(50)).min(1, 'Assign at least one role'),
  })
  .strict();

export const updateUserStatusSchema = z
  .object({
    status: z.enum(['ACTIVE', 'INACTIVE', 'LOCKED']),
  })
  .strict();

export const assignRolesSchema = z
  .object({
    roleCodes: z.array(z.string().trim().min(2).max(50)).min(1),
  })
  .strict();

export const setPermissionOverridesSchema = z
  .object({
    overrides: z
      .array(
        z
          .object({
            permissionCode: z.string().trim().min(2).max(80),
            effect: z.enum(['ALLOW', 'DENY']),
            reason: z.string().trim().max(250).optional(),
          })
          .strict()
      )
      .max(100),
  })
  .strict();

export const idParamSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
  })
  .strict();

export const auditQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    action: z.string().trim().max(80).optional(),
    resourceType: z.string().trim().max(80).optional(),
  })
  .strict();

export const updateProductRatesSchema = z
  .object({
    defaultPurchaseRate: z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/, 'Purchase rate must be a non-negative decimal with up to 2 places'),
    defaultSellingRate: z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/, 'Selling rate must be a non-negative decimal with up to 2 places'),
    reason: z.string().trim().max(250).optional(),
  })
  .strict();
