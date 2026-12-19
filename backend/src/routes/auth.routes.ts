import { Router } from 'express';
import {
  loginHandler,
  logoutAllHandler,
  logoutHandler,
  meHandler,
  passwordResetConfirmHandler,
  passwordResetRequestHandler,
  refreshHandler,
} from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { createAuthRateLimiter } from '../middleware/rateLimiter';
import { validate } from '../middleware/validate';
import {
  loginSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
} from '../validators/auth.validator';

export function createAuthRouter(): Router {
  const router = Router();
  const authLimiter = createAuthRateLimiter();

  router.post('/login', authLimiter, csrfProtection, validate({ body: loginSchema }), loginHandler);
  router.post('/refresh', authLimiter, csrfProtection, refreshHandler);
  router.post('/logout', csrfProtection, logoutHandler);
  router.post('/logout-all', authenticate, csrfProtection, logoutAllHandler);
  router.get('/me', authenticate, meHandler);
  router.post(
    '/password-reset/request',
    authLimiter,
    csrfProtection,
    validate({ body: passwordResetRequestSchema }),
    passwordResetRequestHandler
  );
  router.post(
    '/password-reset/confirm',
    authLimiter,
    csrfProtection,
    validate({ body: passwordResetConfirmSchema }),
    passwordResetConfirmHandler
  );

  return router;
}
