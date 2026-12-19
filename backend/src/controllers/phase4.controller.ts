import type { Request, Response, NextFunction } from 'express';
import {
  createInventoryAdjustment,
  getInventorySummary,
  listInventoryMovements,
} from '../services/inventory.service';
import {
  getPartyLedger,
  getReportsOverview,
  sanitizeCsvCell,
} from '../services/reports.service';
import { getSelfProfile } from '../services/profile.service';

function getMeta(req: Request) {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
    requestId: req.requestId,
  };
}

export async function inventorySummaryHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const items = await getInventorySummary(req.auth!.organizationId);
    res.status(200).json({ ok: true, data: { items } });
  } catch (err) {
    next(err);
  }
}

export async function inventoryMovementsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await listInventoryMovements(req.auth!.organizationId, req.query as never);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function inventoryAdjustHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const movement = await createInventoryAdjustment(req.auth!, req.body, getMeta(req));
    res.status(201).json({ ok: true, data: { movement } });
  } catch (err) {
    next(err);
  }
}

export async function reportsOverviewHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const overview = await getReportsOverview(req.auth!, req.query as never);
    res.status(200).json({ ok: true, data: overview });
  } catch (err) {
    next(err);
  }
}

export async function partyLedgerHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const ledger = await getPartyLedger(req.auth!, req.query as never);
    res.status(200).json({ ok: true, data: ledger });
  } catch (err) {
    next(err);
  }
}

export async function partyLedgerCsvHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const ledger = await getPartyLedger(req.auth!, req.query as never);
    const header = ['Date', 'Reference', 'Type', 'Description', 'Debit (INR)', 'Credit (INR)', 'Running Balance (INR)'];
    const rows = ledger.lines.map((line) => [
      line.date,
      line.reference,
      line.type,
      line.description,
      line.debit,
      line.credit,
      line.runningBalance,
    ]);
    const csv = [
      header.map(sanitizeCsvCell).join(','),
      [
        ledger.period.startDate ?? 'Opening',
        'OPENING',
        'BALANCE',
        'Opening Balance',
        '0.00',
        '0.00',
        ledger.openingBalance,
      ]
        .map(sanitizeCsvCell)
        .join(','),
      ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ssagrotech-ledger-${ledger.party.partyCode}.csv"`
    );
    res.status(200).send(csv);
  } catch (err) {
    next(err);
  }
}

export async function selfProfileHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const profile = await getSelfProfile(req.auth!);
    res.status(200).json({ ok: true, data: profile });
  } catch (err) {
    next(err);
  }
}
