import { Router } from 'express';
import {
  assignUserRolesHandler,
  createUserHandler,
  listAuditLogsHandler,
  listProductsHandler,
  listRolesHandler,
  listUsersHandler,
  updateProductRatesHandler,
  updateUserStatusHandler,
} from '../controllers/admin.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  assignRolesSchema,
  auditQuerySchema,
  createUserSchema,
  idParamSchema,
  paginationQuerySchema,
  updateProductRatesSchema,
  updateUserStatusSchema,
} from '../validators/admin.validator';

export function createAdminRouter(): Router {
  const router = Router();

  router.use(authenticate);

  // User management
  router.get('/users', authorize('users.view'), validate({ query: paginationQuerySchema }), listUsersHandler);
  router.post('/users', authorize('users.create'), validate({ body: createUserSchema }), createUserHandler);
  router.patch(
    '/users/:id/status',
    authorize('users.update'),
    validate({ params: idParamSchema, body: updateUserStatusSchema }),
    updateUserStatusHandler
  );
  router.put(
    '/users/:id/roles',
    authorize('roles.manage'),
    validate({ params: idParamSchema, body: assignRolesSchema }),
    assignUserRolesHandler
  );

  // Roles & permissions catalog
  router.get('/roles', authorize('roles.manage'), listRolesHandler);

  // Append-only audit logs
  router.get('/audit-logs', authorize('audit.view'), validate({ query: auditQuerySchema }), listAuditLogsHandler);

  // Configurable products foundation
  router.get('/products', authorize('products.view'), listProductsHandler);
  router.patch(
    '/products/:id/rates',
    authorize('products.manage'),
    validate({ params: idParamSchema, body: updateProductRatesSchema }),
    updateProductRatesHandler
  );

  return router;
}
