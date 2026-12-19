import { Router } from 'express';
import {
  createFarmerHandler,
  createVendorHandler,
  getFarmerBankHandler,
  getFarmerHandler,
  getVendorHandler,
  listFarmersHandler,
  listVendorsHandler,
  updateFarmerHandler,
  updateVendorHandler,
  upsertFarmerBankHandler,
} from '../controllers/party.controller';
import {
  cancelPurchaseHandler,
  cancelSaleHandler,
  createPaymentHandler,
  createPurchaseHandler,
  createSaleHandler,
  getPurchaseHandler,
  getSaleHandler,
  listPaymentModesHandler,
  listPaymentsHandler,
  listPurchasesHandler,
  listSalesHandler,
  reversePaymentHandler,
} from '../controllers/trading.controller';
import { listProductsHandler } from '../controllers/admin.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/admin.validator';
import {
  cancelTransactionSchema,
  createFarmerSchema,
  createPaymentSchema,
  createPurchaseSchema,
  createSaleSchema,
  createVendorSchema,
  listPartyQuerySchema,
  listPaymentsQuerySchema,
  listTransactionsQuerySchema,
  reversePaymentSchema,
  updateFarmerSchema,
  updateVendorSchema,
  upsertFarmerBankSchema,
} from '../validators/trading.validator';

export function createTradingRouter(): Router {
  const router = Router();

  // Shared read-only product list for trading screens
  router.get('/products', authenticate, authorize('products.view'), listProductsHandler);

  // Farmers
  router.get('/farmers', authenticate, authorize('farmers.view'), validate({ query: listPartyQuerySchema }), listFarmersHandler);
  router.get('/farmers/:id', authenticate, authorize('farmers.view'), validate({ params: idParamSchema }), getFarmerHandler);
  router.post('/farmers', authenticate, authorize('farmers.create'), validate({ body: createFarmerSchema }), createFarmerHandler);
  router.patch(
    '/farmers/:id',
    authenticate,
    authorize('farmers.update'),
    validate({ params: idParamSchema, body: updateFarmerSchema }),
    updateFarmerHandler
  );
  // Restricted bank endpoints (service also allows owning farmer read-only).
  router.get('/farmers/:id/bank', authenticate, validate({ params: idParamSchema }), getFarmerBankHandler);
  router.put(
    '/farmers/:id/bank',
    authenticate,
    authorize('farmers.bank.update'),
    validate({ params: idParamSchema, body: upsertFarmerBankSchema }),
    upsertFarmerBankHandler
  );

  // Vendors
  router.get('/vendors', authenticate, authorize('vendors.view'), validate({ query: listPartyQuerySchema }), listVendorsHandler);
  router.get('/vendors/:id', authenticate, authorize('vendors.view'), validate({ params: idParamSchema }), getVendorHandler);
  router.post('/vendors', authenticate, authorize('vendors.create'), validate({ body: createVendorSchema }), createVendorHandler);
  router.patch(
    '/vendors/:id',
    authenticate,
    authorize('vendors.update'),
    validate({ params: idParamSchema, body: updateVendorSchema }),
    updateVendorHandler
  );

  // Purchases (strictly scoped for FARMER portal users inside service layer)
  router.get(
    '/purchases',
    authenticate,
    authorize('purchases.view'),
    validate({ query: listTransactionsQuerySchema }),
    listPurchasesHandler
  );
  router.get('/purchases/:id', authenticate, authorize('purchases.view'), validate({ params: idParamSchema }), getPurchaseHandler);
  router.post('/purchases', authenticate, authorize('purchases.create'), validate({ body: createPurchaseSchema }), createPurchaseHandler);
  router.post(
    '/purchases/:id/cancel',
    authenticate,
    authorize('purchases.approve'),
    validate({ params: idParamSchema, body: cancelTransactionSchema }),
    cancelPurchaseHandler
  );

  // Sales (strictly scoped for VENDOR portal users inside service layer)
  router.get('/sales', authenticate, authorize('sales.view'), validate({ query: listTransactionsQuerySchema }), listSalesHandler);
  router.get('/sales/:id', authenticate, authorize('sales.view'), validate({ params: idParamSchema }), getSaleHandler);
  router.post('/sales', authenticate, authorize('sales.create'), validate({ body: createSaleSchema }), createSaleHandler);
  router.post(
    '/sales/:id/cancel',
    authenticate,
    authorize('sales.approve'),
    validate({ params: idParamSchema, body: cancelTransactionSchema }),
    cancelSaleHandler
  );

  // Payments & allocations
  router.get('/payment-modes', authenticate, authorize('payments.view'), listPaymentModesHandler);
  router.get('/payments', authenticate, authorize('payments.view'), validate({ query: listPaymentsQuerySchema }), listPaymentsHandler);
  router.post('/payments', authenticate, authorize('payments.manage'), validate({ body: createPaymentSchema }), createPaymentHandler);
  router.post(
    '/payments/:id/reverse',
    authenticate,
    authorize('payments.manage'),
    validate({ params: idParamSchema, body: reversePaymentSchema }),
    reversePaymentHandler
  );

  return router;
}
