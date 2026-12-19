import Decimal from 'decimal.js';
import { InventoryMovementType, PaymentStatus, Prisma, TransactionStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import { calculateProduceLine } from '../utils/calculations';
import { nextPurchaseRef } from '../utils/refGenerator';
import { recordAudit } from './audit.service';
import type { RequestMeta } from './auth.service';
import type { AuthContext } from '../types/express';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

function isFarmerPortalOnly(auth: AuthContext): boolean {
  return (
    auth.roles.includes('FARMER') &&
    !auth.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'ORG_STAFF'].includes(r))
  );
}

function serializePurchase(row: {
  id: string;
  purchaseRef: string;
  farmerId: string;
  transactionDate: Date;
  subtotal: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  additionalCharges: Prisma.Decimal;
  deductions: Prisma.Decimal;
  netAmount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  balanceAmount: Prisma.Decimal;
  paymentStatus: PaymentStatus;
  status: TransactionStatus;
  remarks: string | null;
  createdAt: Date;
  farmer?: { id: string; farmerCode: string; fullName: string; village: string | null };
  createdBy?: { id: string; fullName: string };
  items?: Array<{
    id: string;
    productId: string;
    productNameSnapshot: string;
    calculationStrategy: string;
    crateCount: number | null;
    weightPerCrateKg: Prisma.Decimal | null;
    grossWeightKg: Prisma.Decimal | null;
    tareWeightKg: Prisma.Decimal | null;
    netWeightKg: Prisma.Decimal | null;
    ratePerUnit: Prisma.Decimal;
    lineTotal: Prisma.Decimal;
    calculationBreakdown: Prisma.JsonValue;
  }>;
}) {
  return {
    id: row.id,
    purchaseRef: row.purchaseRef,
    farmerId: row.farmerId,
    farmer: row.farmer,
    transactionDate: row.transactionDate.toISOString().slice(0, 10),
    subtotal: row.subtotal.toFixed(2),
    discountAmount: row.discountAmount.toFixed(2),
    additionalCharges: row.additionalCharges.toFixed(2),
    deductions: row.deductions.toFixed(2),
    netAmount: row.netAmount.toFixed(2),
    paidAmount: row.paidAmount.toFixed(2),
    balanceAmount: row.balanceAmount.toFixed(2),
    paymentStatus: row.paymentStatus,
    status: row.status,
    remarks: row.remarks,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    items: row.items?.map((item) => ({
      id: item.id,
      productId: item.productId,
      productNameSnapshot: item.productNameSnapshot,
      calculationStrategy: item.calculationStrategy,
      crateCount: item.crateCount,
      weightPerCrateKg: item.weightPerCrateKg?.toFixed(3) ?? null,
      grossWeightKg: item.grossWeightKg?.toFixed(3) ?? null,
      tareWeightKg: item.tareWeightKg?.toFixed(3) ?? null,
      netWeightKg: item.netWeightKg?.toFixed(3) ?? null,
      ratePerUnit: item.ratePerUnit.toFixed(2),
      lineTotal: item.lineTotal.toFixed(2),
      calculationBreakdown: item.calculationBreakdown,
    })),
  };
}

export async function listPurchases(
  auth: AuthContext,
  query: {
    page: number;
    limit: number;
    search?: string;
    partyId?: string;
    paymentStatus?: PaymentStatus;
    status?: TransactionStatus;
    startDate?: string;
    endDate?: string;
  }
) {
  const farmerOnly = isFarmerPortalOnly(auth);
  if (farmerOnly && !auth.farmerId) {
    return { items: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 1 } };
  }

  const where: Prisma.PurchaseWhereInput = {
    organizationId: auth.organizationId,
    ...(farmerOnly ? { farmerId: auth.farmerId! } : query.partyId ? { farmerId: query.partyId } : {}),
    ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.startDate || query.endDate
      ? {
          transactionDate: {
            ...(query.startDate ? { gte: new Date(`${query.startDate}T00:00:00.000Z`) } : {}),
            ...(query.endDate ? { lte: new Date(`${query.endDate}T00:00:00.000Z`) } : {}),
          },
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { purchaseRef: { contains: query.search, mode: 'insensitive' } },
            { farmer: { fullName: { contains: query.search, mode: 'insensitive' } } },
            { farmer: { farmerCode: { contains: query.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.purchase.count({ where }),
    prisma.purchase.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        farmer: { select: { id: true, farmerCode: true, fullName: true, village: true } },
        createdBy: { select: { id: true, fullName: true } },
        items: true,
      },
    }),
  ]);

  return {
    items: rows.map(serializePurchase),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getPurchaseById(auth: AuthContext, id: string) {
  const farmerOnly = isFarmerPortalOnly(auth);
  const row = await prisma.purchase.findFirst({
    where: {
      id,
      organizationId: auth.organizationId,
      ...(farmerOnly ? { farmerId: auth.farmerId ?? '__none__' } : {}),
    },
    include: {
      farmer: { select: { id: true, farmerCode: true, fullName: true, village: true } },
      createdBy: { select: { id: true, fullName: true } },
      items: true,
    },
  });
  if (!row) throw ApiError.notFound('Purchase record not found.');
  return serializePurchase(row);
}

export async function createPurchase(
  auth: AuthContext,
  input: {
    farmerId: string;
    transactionDate: string;
    items: Array<{
      productId: string;
      crateCount: number;
      weightPerCrateKg?: string;
      grossWeightKg?: string;
      tareWeightKg?: string;
      netWeightKg?: string;
      ratePerUnit: string;
    }>;
    discountAmount: string;
    additionalCharges: string;
    deductions: string;
    remarks?: string;
    idempotencyKey?: string;
  },
  meta: RequestMeta
) {
  if (input.idempotencyKey) {
    const existing = await prisma.purchase.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: {
        farmer: { select: { id: true, farmerCode: true, fullName: true, village: true } },
        createdBy: { select: { id: true, fullName: true } },
        items: true,
      },
    });
    if (existing) {
      if (existing.organizationId !== auth.organizationId) {
        throw ApiError.conflict('Duplicate idempotency key.');
      }
      return serializePurchase(existing);
    }
  }

  const farmer = await prisma.farmer.findFirst({
    where: { id: input.farmerId, organizationId: auth.organizationId, isActive: true },
  });
  if (!farmer) throw ApiError.badRequest('Selected farmer not found or inactive.', 'INVALID_FARMER');

  const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, organizationId: auth.organizationId, isActive: true },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  let subtotal = new Decimal(0);
  const computedItems = input.items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw ApiError.badRequest('Selected product not found or inactive.', 'INVALID_PRODUCT');
    }
    const calc = calculateProduceLine(
      product.calculationStrategy === 'PER_CRATE'
        ? { strategy: 'PER_CRATE', crateCount: item.crateCount, ratePerUnit: item.ratePerUnit }
        : product.calculationStrategy === 'CRATE_WEIGHT_KG'
          ? {
              strategy: 'CRATE_WEIGHT_KG',
              crateCount: item.crateCount,
              weightPerCrateKg: item.weightPerCrateKg,
              grossWeightKg: item.grossWeightKg,
              tareWeightKg: item.tareWeightKg,
              netWeightKg: item.netWeightKg,
              ratePerUnit: item.ratePerUnit,
            }
          : { strategy: 'CUSTOM_PENDING' }
    );
    subtotal = subtotal.plus(calc.lineTotal);
    return { product, calc };
  });

  const discount = new Decimal(input.discountAmount);
  const charges = new Decimal(input.additionalCharges);
  const deductions = new Decimal(input.deductions);
  const netAmount = subtotal.minus(discount).plus(charges).minus(deductions).toDecimalPlaces(2);

  if (netAmount.isNegative()) {
    throw ApiError.badRequest('Net purchase amount cannot be negative.', 'INVALID_TOTAL');
  }

  const txDate = new Date(`${input.transactionDate}T00:00:00.000Z`);
  const year = txDate.getUTCFullYear();

  const created = await prisma.$transaction(async (tx) => {
    const purchaseRef = await nextPurchaseRef(auth.organizationId, year, tx);
    const row = await tx.purchase.create({
      data: {
        organizationId: auth.organizationId,
        purchaseRef,
        farmerId: farmer.id,
        transactionDate: txDate,
        subtotal: new Prisma.Decimal(subtotal.toFixed(2)),
        discountAmount: new Prisma.Decimal(discount.toFixed(2)),
        additionalCharges: new Prisma.Decimal(charges.toFixed(2)),
        deductions: new Prisma.Decimal(deductions.toFixed(2)),
        netAmount: new Prisma.Decimal(netAmount.toFixed(2)),
        paidAmount: new Prisma.Decimal('0.00'),
        balanceAmount: new Prisma.Decimal(netAmount.toFixed(2)),
        paymentStatus: netAmount.isZero() ? PaymentStatus.PAID : PaymentStatus.UNPAID,
        status: TransactionStatus.CONFIRMED,
        remarks: input.remarks || null,
        idempotencyKey: input.idempotencyKey || null,
        createdById: auth.userId,
        items: {
          create: computedItems.map(({ product, calc }) => ({
            productId: product.id,
            productNameSnapshot: product.name,
            calculationStrategy: product.calculationStrategy,
            crateCount: calc.crateCount,
            weightPerCrateKg: calc.weightPerCrateKg ? new Prisma.Decimal(calc.weightPerCrateKg) : null,
            grossWeightKg: calc.grossWeightKg ? new Prisma.Decimal(calc.grossWeightKg) : null,
            tareWeightKg: calc.tareWeightKg ? new Prisma.Decimal(calc.tareWeightKg) : null,
            netWeightKg: calc.netWeightKg ? new Prisma.Decimal(calc.netWeightKg) : null,
            ratePerUnit: new Prisma.Decimal(calc.ratePerUnit),
            lineTotal: new Prisma.Decimal(calc.lineTotal),
            calculationBreakdown: calc.breakdown as Prisma.InputJsonValue,
          })),
        },
      },
      include: {
        farmer: { select: { id: true, farmerCode: true, fullName: true, village: true } },
        createdBy: { select: { id: true, fullName: true } },
        items: true,
      },
    });

    if (computedItems.length > 0) {
      await tx.inventoryMovement.createMany({
        data: computedItems.map(({ product, calc }) => ({
          organizationId: auth.organizationId,
          productId: product.id,
          movementType: InventoryMovementType.PURCHASE_IN,
          crateDelta: calc.crateCount ?? 0,
          weightDeltaKg: new Prisma.Decimal(calc.netWeightKg ?? '0.000'),
          referenceType: 'PURCHASE',
          referenceId: row.id,
          referenceCode: row.purchaseRef,
          movementDate: txDate,
          createdById: auth.userId,
        })),
      });
    }

    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'PURCHASE_CREATED',
        resourceType: 'purchase',
        resourceId: row.id,
        afterState: {
          purchaseRef: row.purchaseRef,
          farmerId: row.farmerId,
          netAmount: row.netAmount.toFixed(2),
          itemCount: row.items.length,
        },
        ...meta,
      },
      tx
    );

    return row;
  });

  return serializePurchase(created);
}

export async function cancelPurchase(
  auth: AuthContext,
  id: string,
  reason: string,
  meta: RequestMeta
) {
  const existing = await prisma.purchase.findFirst({
    where: { id, organizationId: auth.organizationId },
  });
  if (!existing) throw ApiError.notFound('Purchase record not found.');
  if (existing.status === TransactionStatus.CANCELLED || existing.status === TransactionStatus.REVERSED) {
    throw ApiError.conflict('This purchase is already cancelled or reversed.');
  }
  if (new Decimal(existing.paidAmount.toString()).gt(0)) {
    throw ApiError.conflict(
      'Cannot cancel a purchase that already has posted payments. Reverse payments first.',
      'HAS_POSTED_PAYMENTS'
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.purchase.update({
      where: { id: existing.id },
      data: {
        status: TransactionStatus.CANCELLED,
        balanceAmount: new Prisma.Decimal('0.00'),
        updatedById: auth.userId,
        remarks: existing.remarks ? `${existing.remarks} | CANCELLED: ${reason}` : `CANCELLED: ${reason}`,
      },
      include: {
        farmer: { select: { id: true, farmerCode: true, fullName: true, village: true } },
        createdBy: { select: { id: true, fullName: true } },
        items: true,
      },
    });
    if (row.items.length > 0) {
      await tx.inventoryMovement.createMany({
        data: row.items.map((item) => ({
          organizationId: auth.organizationId,
          productId: item.productId,
          movementType: InventoryMovementType.PURCHASE_CANCEL_OUT,
          crateDelta: -(item.crateCount ?? 0),
          weightDeltaKg: new Prisma.Decimal(
            new Decimal(item.netWeightKg?.toString() ?? '0').negated().toFixed(3)
          ),
          referenceType: 'PURCHASE_CANCEL',
          referenceId: row.id,
          referenceCode: row.purchaseRef,
          notes: reason,
          movementDate: row.transactionDate,
          createdById: auth.userId,
        })),
      });
    }

    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'PURCHASE_CANCELLED',
        resourceType: 'purchase',
        resourceId: row.id,
        beforeState: { status: existing.status, balanceAmount: existing.balanceAmount.toFixed(2) },
        afterState: { status: row.status, reason },
        ...meta,
      },
      tx
    );
    return row;
  });

  return serializePurchase(updated);
}
