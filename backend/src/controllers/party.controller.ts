import type { Request, Response, NextFunction } from 'express';
import {
  createFarmer,
  getFarmerBankDetail,
  getFarmerById,
  listFarmers,
  updateFarmer,
  upsertFarmerBankDetail,
} from '../services/farmer.service';
import {
  createVendor,
  getVendorById,
  listVendors,
  updateVendor,
} from '../services/vendor.service';

function getMeta(req: Request) {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
    requestId: req.requestId,
  };
}

export async function listFarmersHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await listFarmers(req.auth!, req.query as never);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getFarmerHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const farmer = await getFarmerById(req.auth!, req.params.id!);
    res.status(200).json({ ok: true, data: { farmer } });
  } catch (err) {
    next(err);
  }
}

export async function createFarmerHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const farmer = await createFarmer(req.auth!, req.body, getMeta(req));
    res.status(201).json({ ok: true, data: { farmer } });
  } catch (err) {
    next(err);
  }
}

export async function updateFarmerHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const farmer = await updateFarmer(req.auth!, req.params.id!, req.body, getMeta(req));
    res.status(200).json({ ok: true, data: { farmer } });
  } catch (err) {
    next(err);
  }
}

export async function getFarmerBankHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const bankDetail = await getFarmerBankDetail(req.auth!, req.params.id!, getMeta(req));
    res.status(200).json({ ok: true, data: { bankDetail } });
  } catch (err) {
    next(err);
  }
}

export async function upsertFarmerBankHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const bankDetail = await upsertFarmerBankDetail(req.auth!, req.params.id!, req.body, getMeta(req));
    res.status(200).json({ ok: true, data: { bankDetail } });
  } catch (err) {
    next(err);
  }
}

export async function listVendorsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await listVendors(req.auth!, req.query as never);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getVendorHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const vendor = await getVendorById(req.auth!, req.params.id!);
    res.status(200).json({ ok: true, data: { vendor } });
  } catch (err) {
    next(err);
  }
}

export async function createVendorHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const vendor = await createVendor(req.auth!, req.body, getMeta(req));
    res.status(201).json({ ok: true, data: { vendor } });
  } catch (err) {
    next(err);
  }
}

export async function updateVendorHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const vendor = await updateVendor(req.auth!, req.params.id!, req.body, getMeta(req));
    res.status(200).json({ ok: true, data: { vendor } });
  } catch (err) {
    next(err);
  }
}
