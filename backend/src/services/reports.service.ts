import Decimal from 'decimal.js';
import { PartyType, PaymentRecordStatus, Prisma, TransactionStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import type { AuthContext } from '../types/express';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

function isStaffOrAdmin(auth: AuthContext): boolean {
  return auth.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'ORG_STAFF'].includes(r));
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  // Neutralize Excel/Sheets formula injection characters (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export async function getReportsOverview(
  auth: AuthContext,
  query: { startDate?: string; endDate?: string }
) {
  if (!isStaffOrAdmin(auth)) {
    throw ApiError.forbidden('Operational overview reports are restricted to organization staff and administrators.');
  }

  const dateFilter: Prisma.DateTimeFilter = {
    ...(query.startDate ? { gte: new Date(`${query.startDate}T00:00:00.000Z`) } : {}),
    ...(query.endDate ? { lte: new Date(`${query.endDate}T00:00:00.000Z`) } : {}),
  };
  const hasDateFilter = Boolean(query.startDate || query.endDate);

  const [purchaseAgg, saleAgg, farmerBalAgg, vendorBalAgg, paymentAgg, purchaseItems, saleItems] =
    await Promise.all([
      prisma.purchase.aggregate({
        where: {
          organizationId: auth.organizationId,
          status: TransactionStatus.CONFIRMED,
          ...(hasDateFilter ? { transactionDate: dateFilter } : {}),
        },
        _sum: { netAmount: true, paidAmount: true },
        _count: { id: true },
      }),
      prisma.sale.aggregate({
        where: {
          organizationId: auth.organizationId,
          status: TransactionStatus.CONFIRMED,
          ...(hasDateFilter ? { transactionDate: dateFilter } : {}),
        },
        _sum: { netAmount: true, paidAmount: true },
        _count: { id: true },
      }),
      prisma.purchase.aggregate({
        where: { organizationId: auth.organizationId, status: TransactionStatus.CONFIRMED },
        _sum: { balanceAmount: true },
      }),
      prisma.sale.aggregate({
        where: { organizationId: auth.organizationId, status: TransactionStatus.CONFIRMED },
        _sum: { balanceAmount: true },
      }),
      prisma.payment.groupBy({
        by: ['partyType', 'paymentModeId'],
        where: {
          organizationId: auth.organizationId,
          status: PaymentRecordStatus.POSTED,
          ...(hasDateFilter ? { paymentDate: dateFilter } : {}),
        },
        _sum: { amount: true },
        _count: { id: true },
      }),
      prisma.purchaseItem.groupBy({
        by: ['productNameSnapshot'],
        where: {
          purchase: {
            organizationId: auth.organizationId,
            status: TransactionStatus.CONFIRMED,
            ...(hasDateFilter ? { transactionDate: dateFilter } : {}),
          },
        },
        _sum: { lineTotal: true, crateCount: true, netWeightKg: true },
      }),
      prisma.saleItem.groupBy({
        by: ['productNameSnapshot'],
        where: {
          sale: {
            organizationId: auth.organizationId,
            status: TransactionStatus.CONFIRMED,
            ...(hasDateFilter ? { transactionDate: dateFilter } : {}),
          },
        },
        _sum: { lineTotal: true, crateCount: true, netWeightKg: true },
      }),
    ]);

  const modes = await prisma.paymentMode.findMany({
    where: { organizationId: auth.organizationId },
    select: { id: true, name: true },
  });
  const modeMap = new Map(modes.map((m) => [m.id, m.name]));

  const totalPurchases = new Decimal(purchaseAgg._sum.netAmount?.toString() ?? '0');
  const totalSales = new Decimal(saleAgg._sum.netAmount?.toString() ?? '0');
  const grossMargin = totalSales.minus(totalPurchases).toDecimalPlaces(2);

  const productNames = Array.from(
    new Set([
      ...purchaseItems.map((i) => i.productNameSnapshot),
      ...saleItems.map((i) => i.productNameSnapshot),
    ])
  ).sort();
  const pItemMap = new Map(purchaseItems.map((i) => [i.productNameSnapshot, i._sum]));
  const sItemMap = new Map(saleItems.map((i) => [i.productNameSnapshot, i._sum]));

  return {
    period: { startDate: query.startDate ?? null, endDate: query.endDate ?? null },
    totals: {
      purchaseCount: purchaseAgg._count.id,
      totalPurchases: totalPurchases.toFixed(2),
      purchasePaid: new Decimal(purchaseAgg._sum.paidAmount?.toString() ?? '0').toFixed(2),
      saleCount: saleAgg._count.id,
      totalSales: totalSales.toFixed(2),
      saleReceived: new Decimal(saleAgg._sum.paidAmount?.toString() ?? '0').toFixed(2),
      grossMargin: grossMargin.toFixed(2),
      payablesToFarmers: new Decimal(farmerBalAgg._sum.balanceAmount?.toString() ?? '0').toFixed(2),
      receivablesFromVendors: new Decimal(vendorBalAgg._sum.balanceAmount?.toString() ?? '0').toFixed(2),
    },
    productBreakdown: productNames.map((name) => {
      const p = pItemMap.get(name);
      const s = sItemMap.get(name);
      const pTotal = new Decimal(p?.lineTotal?.toString() ?? '0');
      const sTotal = new Decimal(s?.lineTotal?.toString() ?? '0');
      return {
        productName: name,
        purchaseCrates: p?.crateCount ?? 0,
        purchaseWeightKg: new Decimal(p?.netWeightKg?.toString() ?? '0').toFixed(3),
        purchaseAmount: pTotal.toFixed(2),
        saleCrates: s?.crateCount ?? 0,
        saleWeightKg: new Decimal(s?.netWeightKg?.toString() ?? '0').toFixed(3),
        saleAmount: sTotal.toFixed(2),
        grossMargin: sTotal.minus(pTotal).toFixed(2),
      };
    }),
    paymentsByMode: paymentAgg.map((row) => ({
      partyType: row.partyType,
      modeName: row.paymentModeId ? modeMap.get(row.paymentModeId) ?? 'Unknown' : 'Unspecified',
      count: row._count.id,
      amount: new Decimal(row._sum.amount?.toString() ?? '0').toFixed(2),
    })),
  };
}

export async function getPartyLedger(
  auth: AuthContext,
  query: {
    partyType: PartyType;
    partyId: string;
    startDate?: string;
    endDate?: string;
  }
) {
  // Strict ownership check for portal users (prevents IDOR on statements/exports).
  if (!isStaffOrAdmin(auth)) {
    const allowedFarmer = query.partyType === PartyType.FARMER && auth.farmerId === query.partyId;
    const allowedVendor = query.partyType === PartyType.VENDOR && auth.vendorId === query.partyId;
    if (!allowedFarmer && !allowedVendor) {
      throw ApiError.forbidden('You can only access your own statement of account.');
    }
  }

  let partyName = '';
  let partyCode = '';
  if (query.partyType === PartyType.FARMER) {
    const farmer = await prisma.farmer.findFirst({
      where: { id: query.partyId, organizationId: auth.organizationId },
      select: { fullName: true, farmerCode: true },
    });
    if (!farmer) throw ApiError.notFound('Farmer not found.');
    partyName = farmer.fullName;
    partyCode = farmer.farmerCode;
  } else {
    const vendor = await prisma.vendor.findFirst({
      where: { id: query.partyId, organizationId: auth.organizationId },
      select: { businessName: true, vendorCode: true },
    });
    if (!vendor) throw ApiError.notFound('Vendor not found.');
    partyName = vendor.businessName;
    partyCode = vendor.vendorCode;
  }

  const startDt = query.startDate ? new Date(`${query.startDate}T00:00:00.000Z`) : null;
  const endDt = query.endDate ? new Date(`${query.endDate}T00:00:00.000Z`) : null;

  const [txRows, payRows] = await Promise.all([
    query.partyType === PartyType.FARMER
      ? prisma.purchase.findMany({
          where: {
            organizationId: auth.organizationId,
            farmerId: query.partyId,
            status: TransactionStatus.CONFIRMED,
          },
          select: { id: true, purchaseRef: true, transactionDate: true, netAmount: true, remarks: true },
          orderBy: { transactionDate: 'asc' },
        })
      : prisma.sale.findMany({
          where: {
            organizationId: auth.organizationId,
            vendorId: query.partyId,
            status: TransactionStatus.CONFIRMED,
          },
          select: { id: true, saleRef: true, transactionDate: true, netAmount: true, remarks: true },
          orderBy: { transactionDate: 'asc' },
        }),
    prisma.payment.findMany({
      where: {
        organizationId: auth.organizationId,
        partyType: query.partyType,
        partyId: query.partyId,
        status: PaymentRecordStatus.POSTED,
      },
      include: { paymentMode: { select: { name: true } } },
      orderBy: { paymentDate: 'asc' },
    }),
  ]);

  interface RawEntry {
    date: Date;
    reference: string;
    type: string;
    description: string;
    debit: Decimal;
    credit: Decimal;
  }

  const allEntries: RawEntry[] = [];
  for (const row of txRows) {
    const ref = 'purchaseRef' in row ? row.purchaseRef : row.saleRef;
    allEntries.push({
      date: row.transactionDate,
      reference: ref,
      type: query.partyType === PartyType.FARMER ? 'PURCHASE' : 'SALE',
      description: row.remarks || (query.partyType === PartyType.FARMER ? 'Produce purchase' : 'Produce sale'),
      debit: new Decimal(row.netAmount.toString()),
      credit: new Decimal(0),
    });
  }
  for (const pay of payRows) {
    allEntries.push({
      date: pay.paymentDate,
      reference: pay.paymentRef,
      type: 'PAYMENT',
      description: `${pay.paymentMode?.name ?? 'Payment'}${pay.transactionReference ? ` (${pay.transactionReference})` : ''}`,
      debit: new Decimal(0),
      credit: new Decimal(pay.amount.toString()),
    });
  }

  allEntries.sort((a, b) => a.date.getTime() - b.date.getTime() || a.reference.localeCompare(b.reference));

  let openingBalance = new Decimal(0);
  const periodEntries: RawEntry[] = [];

  for (const entry of allEntries) {
    if (startDt && entry.date < startDt) {
      openingBalance = openingBalance.plus(entry.debit).minus(entry.credit);
    } else if (!endDt || entry.date <= endDt) {
      periodEntries.push(entry);
    }
  }

  let running = openingBalance;
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);

  const lines = periodEntries.map((entry) => {
    totalDebit = totalDebit.plus(entry.debit);
    totalCredit = totalCredit.plus(entry.credit);
    running = running.plus(entry.debit).minus(entry.credit);
    return {
      date: entry.date.toISOString().slice(0, 10),
      reference: entry.reference,
      type: entry.type,
      description: entry.description,
      debit: entry.debit.toFixed(2),
      credit: entry.credit.toFixed(2),
      runningBalance: running.toFixed(2),
    };
  });

  return {
    party: {
      partyType: query.partyType,
      partyId: query.partyId,
      partyCode,
      partyName,
    },
    period: { startDate: query.startDate ?? null, endDate: query.endDate ?? null },
    openingBalance: openingBalance.toFixed(2),
    totalDebit: totalDebit.toFixed(2),
    totalCredit: totalCredit.toFixed(2),
    closingBalance: running.toFixed(2),
    lines,
  };
}
