import { Router } from 'express';
import {
  inventoryAdjustHandler,
  inventoryMovementsHandler,
  inventorySummaryHandler,
  partyLedgerCsvHandler,
  partyLedgerHandler,
  reportsOverviewHandler,
  selfProfileHandler,
} from '../controllers/phase4.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  createInventoryAdjustmentSchema,
  listInventoryMovementsSchema,
  partyLedgerQuerySchema,
  reportOverviewQuerySchema,
} from '../validators/phase4.validator';

export function createPhase4Router(): Router {
  const router = Router();

  // Inventory (resource-level auth so unknown routes still return 404)
  router.get('/inventory/summary', authenticate, authorize('inventory.view'), inventorySummaryHandler);
  router.get(
    '/inventory/movements',
    authenticate,
    authorize('inventory.view'),
    validate({ query: listInventoryMovementsSchema }),
    inventoryMovementsHandler
  );
  router.post(
    '/inventory/adjustments',
    authenticate,
    authorize('inventory.manage'),
    validate({ body: createInventoryAdjustmentSchema }),
    inventoryAdjustHandler
  );

  // Reports & Statements
  router.get(
    '/reports/overview',
    authenticate,
    authorize('reports.view'),
    validate({ query: reportOverviewQuerySchema }),
    reportsOverviewHandler
  );
  router.get(
    '/reports/party-ledger',
    authenticate,
    authorize('reports.view'),
    validate({ query: partyLedgerQuerySchema }),
    partyLedgerHandler
  );
  router.get(
    '/reports/party-ledger/export',
    authenticate,
    authorize('reports.view'),
    validate({ query: partyLedgerQuerySchema }),
    partyLedgerCsvHandler
  );

  // Self-service profile (Farmer / Vendor / Staff / Admin)
  router.get('/me/profile', authenticate, selfProfileHandler);

  return router;
}
