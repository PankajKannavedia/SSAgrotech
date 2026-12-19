import { z } from 'zod';

export const loginSchema = z
  .object({
    email: z.string().trim().email('Enter a valid email address').max(255).toLowerCase(),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export const passwordResetRequestSchema = z
  .object({
    email: z.string().trim().email('Enter a valid email address').max(255).toLowerCase(),
  })
  .strict();

export const passwordResetConfirmSchema = z
  .object({
    token: z.string().min(20, 'Invalid reset token').max(256),
    newPassword: z
      .string()
      .min(12, 'Password must be at least 12 characters')
      .max(128)
      .regex(/[A-Z]/, 'Password must include an uppercase letter')
      .regex(/[a-z]/, 'Password must include a lowercase letter')
      .regex(/[0-9]/, 'Password must include a number'),
  })
  .strict();
