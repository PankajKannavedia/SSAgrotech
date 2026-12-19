import type { Request, Response, NextFunction } from 'express';
import {
  cancelPurchase,
  createPurchase,
  getPurchaseById,
  listPurchases,
} from '../services/purchase.service';
import { cancelSale, createSale, getSaleById, listSales } from '../services/sale.service';
import {
  listPaymentModes,
  listPayments,
  recordPayment,
  reversePayment,
} from '../services/payment.service';

function getMeta(req: Request) {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
    requestId: req.requestId,
  };
}

export async function listPurchasesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await listPurchases(req.auth!, req.query as never);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getPurchaseHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const purchase = await getPurchaseById(req.auth!, req.params.id!);
    res.status(200).json({ ok: true, data: { purchase } });
  } catch (err) {
    next(err);
  }
}

export async function createPurchaseHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const purchase = await createPurchase(req.auth!, req.body, getMeta(req));
    res.status(201).json({ ok: true, data: { purchase } });
  } catch (err) {
    next(err);
  }
}

export async function cancelPurchaseHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const purchase = await cancelPurchase(req.auth!, req.params.id!, req.body.reason, getMeta(req));
    res.status(200).json({ ok: true, data: { purchase } });
  } catch (err) {
    next(err);
  }
}

export async function listSalesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await listSales(req.auth!, req.query as never);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getSaleHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const sale = await getSaleById(req.auth!, req.params.id!);
    res.status(200).json({ ok: true, data: { sale } });
  } catch (err) {
    next(err);
  }
}

export async function createSaleHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const sale = await createSale(req.auth!, req.body, getMeta(req));
    res.status(201).json({ ok: true, data: { sale } });
  } catch (err) {
    next(err);
  }
}

export async function cancelSaleHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const sale = await cancelSale(req.auth!, req.params.id!, req.body.reason, getMeta(req));
    res.status(200).json({ ok: true, data: { sale } });
  } catch (err) {
    next(err);
  }
}

export async function listPaymentModesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const items = await listPaymentModes(req.auth!.organizationId);
    res.status(200).json({ ok: true, data: { items } });
  } catch (err) {
    next(err);
  }
}

export async function listPaymentsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await listPayments(req.auth!, req.query as never);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createPaymentHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const payment = await recordPayment(req.auth!, req.body, getMeta(req));
    res.status(201).json({ ok: true, data: { payment } });
  } catch (err) {
    next(err);
  }
}

export async function reversePaymentHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const payment = await reversePayment(req.auth!, req.params.id!, req.body.reason, getMeta(req));
    res.status(200).json({ ok: true, data: { payment } });
  } catch (err) {
    next(err);
  }
}
