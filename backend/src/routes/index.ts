import { Router } from 'express';
import { healthCheck } from '../controllers/health.controller';
import { createAuthRouter } from './auth.routes';
import { createAdminRouter } from './admin.routes';
import { createTradingRouter } from './trading.routes';
import { createPhase4Router } from './phase4.routes';

export function createApiRouter(): Router {
  const router = Router();

  router.get('/health', healthCheck);
  router.use('/auth', createAuthRouter());
  router.use('/admin', createAdminRouter());
  router.use('/', createTradingRouter());
  router.use('/', createPhase4Router());

  return router;
}
