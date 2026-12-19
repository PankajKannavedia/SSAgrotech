import { z } from 'zod';

export const loginFormSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
});

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const createUserFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().email('Enter a valid email address.'),
  phone: z.string().trim().max(20).optional(),
  password: z
    .string()
    .min(12, 'Minimum 12 characters.')
    .regex(/[A-Z]/, 'Include an uppercase letter.')
    .regex(/[a-z]/, 'Include a lowercase letter.')
    .regex(/[0-9]/, 'Include a number.'),
  roleCode: z.string().min(2, 'Select a role.'),
});

export type CreateUserFormValues = z.infer<typeof createUserFormSchema>;

export const updateRatesFormSchema = z.object({
  defaultPurchaseRate: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Use a valid non-negative number (up to 2 decimals).'),
  defaultSellingRate: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Use a valid non-negative number (up to 2 decimals).'),
  reason: z.string().trim().max(250).optional(),
});

export type UpdateRatesFormValues = z.infer<typeof updateRatesFormSchema>;
