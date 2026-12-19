import type { Request, Response, NextFunction } from 'express';
import { getAllowedOrigins, getEnv } from '../config/env';
import { ApiError } from '../utils/apiError';

/**
 * Defends cookie-authenticated state-changing endpoints against CSRF by validating
 * the Origin header against the strict allowlist and requiring a non-simple header.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  const env = getEnv();
  const allowed = new Set(getAllowedOrigins(env));
  const origin = req.header('origin');

  if (origin && !allowed.has(origin)) {
    return next(ApiError.forbidden('Invalid request origin.', 'CSRF_ORIGIN_MISMATCH'));
  }

  // Require X-Requested-With on browser requests so cross-site forms cannot submit silently.
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    const requestedWith = req.header('x-requested-with');
    if (requestedWith !== 'SSAgrotech-Web') {
      return next(ApiError.forbidden('Missing required anti-CSRF header.', 'CSRF_HEADER_MISSING'));
    }
  }

  next();
}
