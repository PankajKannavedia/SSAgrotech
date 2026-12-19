import type { Request, Response, NextFunction } from 'express';
import {
  assignUserRoles,
  createUserAccount,
  listAuditLogs,
  listProducts,
  listRolesAndPermissions,
  listUsers,
  updateProductRates,
  updateUserStatus,
} from '../services/admin.service';

function getMeta(req: Request) {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
    requestId: req.requestId,
  };
}

export async function listUsersHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search } = req.query as unknown as { page: number; limit: number; search?: string };
    const result = await listUsers(req.auth!.organizationId, page, limit, search);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createUserHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await createUserAccount(req.auth!, req.body, getMeta(req));
    res.status(201).json({ ok: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function updateUserStatusHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await updateUserStatus(req.auth!, req.params.id!, req.body.status, getMeta(req));
    res.status(200).json({ ok: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function assignUserRolesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await assignUserRoles(req.auth!, req.params.id!, req.body.roleCodes, getMeta(req));
    res.status(200).json({ ok: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function listRolesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await listRolesAndPermissions(req.auth!.organizationId);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listAuditLogsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, action, resourceType } = req.query as unknown as {
      page: number;
      limit: number;
      action?: string;
      resourceType?: string;
    };
    const result = await listAuditLogs(req.auth!.organizationId, page, limit, action, resourceType);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listProductsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const products = await listProducts(req.auth!.organizationId);
    res.status(200).json({ ok: true, data: { items: products } });
  } catch (err) {
    next(err);
  }
}

export async function updateProductRatesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const product = await updateProductRates(req.auth!, req.params.id!, req.body, getMeta(req));
    res.status(200).json({ ok: true, data: { product } });
  } catch (err) {
    next(err);
  }
}
