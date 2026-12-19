import Decimal from 'decimal.js';
import {
  PartyType,
  PaymentDirection,
  PaymentRecordStatus,
  PaymentStatus,
  Prisma,
  TransactionStatus,
} from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import { nextPaymentRef } from '../utils/refGenerator';
import { recordAudit } from './audit.service';
import type { RequestMeta } from './auth.service';
import type { AuthContext } from '../types/express';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

function computePaymentStatus(netAmount: Decimal, paidAmount: Decimal): PaymentStatus {
  if (paidAmount.lte(0)) return PaymentStatus.UNPAID;
  if (paidAmount.gte(netAmount)) return PaymentStatus.PAID;
  return PaymentStatus.PARTIAL;
}

export async function listPaymentModes(organizationId: string) {
  return prisma.paymentMode.findMany({
    where: { organizationId, isActive: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  });
}

export async function listPayments(
  auth: AuthContext,
  query: {
    page: number;
    limit: number;
    partyType?: PartyType;
    partyId?: string;
    status?: PaymentRecordStatus;
    startDate?: string;
    endDate?: string;
  }
) {
  const isStaffOrAdmin = auth.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'ORG_STAFF'].includes(r));
  let ownershipFilter: Prisma.PaymentWhereInput = {};

  if (!isStaffOrAdmin) {
    if (auth.roles.includes('FARMER') && auth.farmerId) {
      ownershipFilter = { partyType: PartyType.FARMER, partyId: auth.farmerId };
    } else if (auth.roles.includes('VENDOR') && auth.vendorId) {
      ownershipFilter = { partyType: PartyType.VENDOR, partyId: auth.vendorId };
    } else {
      return { items: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 1 } };
    }
  }

  const where: Prisma.PaymentWhereInput = {
    organizationId: auth.organizationId,
    ...ownershipFilter,
    ...(isStaffOrAdmin && query.partyType ? { partyType: query.partyType } : {}),
    ...(isStaffOrAdmin && query.partyId ? { partyId: query.partyId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.startDate || query.endDate
      ? {
          paymentDate: {
            ...(query.startDate ? { gte: new Date(`${query.startDate}T00:00:00.000Z`) } : {}),
            ...(query.endDate ? { lte: new Date(`${query.endDate}T00:00:00.000Z`) } : {}),
          },
        }
      : {}),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        paymentMode: { select: { id: true, name: true } },
        createdBy: { select: { id: true, fullName: true } },
        allocations: {
          include: {
            purchase: { select: { id: true, purchaseRef: true } },
            sale: { select: { id: true, saleRef: true } },
          },
        },
      },
    }),
  ]);

  const farmerIds = rows.filter((r) => r.partyType === PartyType.FARMER).map((r) => r.partyId);
  const vendorIds = rows.filter((r) => r.partyType === PartyType.VENDOR).map((r) => r.partyId);
  const [farmers, vendors] = await Promise.all([
    farmerIds.length
      ? prisma.farmer.findMany({
          where: { id: { in: farmerIds } },
          select: { id: true, farmerCode: true, fullName: true },
        })
      : [],
    vendorIds.length
      ? prisma.vendor.findMany({
          where: { id: { in: vendorIds } },
          select: { id: true, vendorCode: true, businessName: true },
        })
      : [],
  ]);

  const farmerMap = new Map(farmers.map((f) => [f.id, `${f.fullName} (${f.farmerCode})`]));
  const vendorMap = new Map(vendors.map((v) => [v.id, `${v.businessName} (${v.vendorCode})`]));

  return {
    items: rows.map((r) => ({
      id: r.id,
      paymentRef: r.paymentRef,
      direction: r.direction,
      partyType: r.partyType,
      partyId: r.partyId,
      partyLabel:
        r.partyType === PartyType.FARMER
          ? farmerMap.get(r.partyId) ?? r.partyId
          : vendorMap.get(r.partyId) ?? r.partyId,
      paymentMode: r.paymentMode,
      amount: r.amount.toFixed(2),
      paymentDate: r.paymentDate.toISOString().slice(0, 10),
      transactionReference: r.transactionReference,
      remarks: r.remarks,
      status: r.status,
      createdBy: r.createdBy,
      allocations: r.allocations.map((a) => ({
        id: a.id,
        allocatedAmount: a.allocatedAmount.toFixed(2),
        purchaseRef: a.purchase?.purchaseRef ?? null,
        saleRef: a.sale?.saleRef ?? null,
      })),
      createdAt: r.createdAt,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function recordPayment(
  auth: AuthContext,
  input: {
    partyType: PartyType;
    partyId: string;
    paymentModeId?: string;
    amount: string;
    paymentDate: string;
    transactionReference?: string;
    remarks?: string;
    purchaseId?: string;
    saleId?: string;
    idempotencyKey?: string;
  },
  meta: RequestMeta
) {
  if (input.purchaseId && input.saleId) {
    throw ApiError.badRequest('Allocate a payment to either a purchase or a sale, not both.');
  }

  if (input.idempotencyKey) {
    const existing = await prisma.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) {
      if (existing.organizationId !== auth.organizationId) {
        throw ApiError.conflict('Duplicate idempotency key.');
      }
      return {
        id: existing.id,
        paymentRef: existing.paymentRef,
        amount: existing.amount.toFixed(2),
        status: existing.status,
      };
    }
  }

  const amount = new Decimal(input.amount).toDecimalPlaces(2);
  if (amount.lte(0)) {
    throw ApiError.badRequest('Payment amount must be greater than zero.');
  }

  if (input.partyType === PartyType.FARMER && input.saleId) {
    throw ApiError.badRequest('Cannot allocate a farmer payment to a vendor sale.');
  }
  if (input.partyType === PartyType.VENDOR && input.purchaseId) {
    throw ApiError.badRequest('Cannot allocate a vendor payment to a farmer purchase.');
  }

  const direction =
    input.partyType === PartyType.FARMER
      ? PaymentDirection.OUTBOUND_TO_FARMER
      : PaymentDirection.INBOUND_FROM_VENDOR;

  const payDate = new Date(`${input.paymentDate}T00:00:00.000Z`);
  const year = payDate.getUTCFullYear();

  return prisma.$transaction(async (tx) => {
    if (input.partyType === PartyType.FARMER) {
      const farmer = await tx.farmer.findFirst({
        where: { id: input.partyId, organizationId: auth.organizationId },
      });
      if (!farmer) throw ApiError.badRequest('Farmer not found.', 'INVALID_PARTY');
    } else {
      const vendor = await tx.vendor.findFirst({
        where: { id: input.partyId, organizationId: auth.organizationId },
      });
      if (!vendor) throw ApiError.badRequest('Vendor not found.', 'INVALID_PARTY');
    }

    if (input.paymentModeId) {
      const mode = await tx.paymentMode.findFirst({
        where: { id: input.paymentModeId, organizationId: auth.organizationId, isActive: true },
      });
      if (!mode) throw ApiError.badRequest('Invalid payment mode.');
    }

    const paymentRef = await nextPaymentRef(auth.organizationId, year, tx);
    const payment = await tx.payment.create({
      data: {
        organizationId: auth.organizationId,
        paymentRef,
        direction,
        partyType: input.partyType,
        partyId: input.partyId,
        paymentModeId: input.paymentModeId || null,
        amount: new Prisma.Decimal(amount.toFixed(2)),
        paymentDate: payDate,
        transactionReference: input.transactionReference || null,
        remarks: input.remarks || null,
        status: PaymentRecordStatus.POSTED,
        idempotencyKey: input.idempotencyKey || null,
        createdById: auth.userId,
      },
    });

    if (input.purchaseId) {
      const purchase = await tx.purchase.findFirst({
        where: {
          id: input.purchaseId,
          organizationId: auth.organizationId,
          farmerId: input.partyId,
          status: TransactionStatus.CONFIRMED,
        },
      });
      if (!purchase) {
        throw ApiError.badRequest('Referenced purchase not found for this farmer or not active.');
      }
      const balance = new Decimal(purchase.balanceAmount.toString());
      if (amount.gt(balance)) {
        throw ApiError.badRequest(
          `Payment amount (${amount.toFixed(2)}) exceeds purchase balance (${balance.toFixed(2)}).`,
          'OVERPAYMENT_BLOCKED'
        );
      }
      const newPaid = new Decimal(purchase.paidAmount.toString()).plus(amount).toDecimalPlaces(2);
      const newBalance = new Decimal(purchase.netAmount.toString()).minus(newPaid).toDecimalPlaces(2);
      await tx.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          purchaseId: purchase.id,
          allocatedAmount: new Prisma.Decimal(amount.toFixed(2)),
        },
      });
      await tx.purchase.update({
        where: { id: purchase.id },
        data: {
          paidAmount: new Prisma.Decimal(newPaid.toFixed(2)),
          balanceAmount: new Prisma.Decimal(newBalance.toFixed(2)),
          paymentStatus: computePaymentStatus(new Decimal(purchase.netAmount.toString()), newPaid),
        },
      });
    }

    if (input.saleId) {
      const sale = await tx.sale.findFirst({
        where: {
          id: input.saleId,
          organizationId: auth.organizationId,
          vendorId: input.partyId,
          status: TransactionStatus.CONFIRMED,
        },
      });
      if (!sale) {
        throw ApiError.badRequest('Referenced sale not found for this vendor or not active.');
      }
      const balance = new Decimal(sale.balanceAmount.toString());
      if (amount.gt(balance)) {
        throw ApiError.badRequest(
          `Payment amount (${amount.toFixed(2)}) exceeds sale balance (${balance.toFixed(2)}).`,
          'OVERPAYMENT_BLOCKED'
        );
      }
      const newPaid = new Decimal(sale.paidAmount.toString()).plus(amount).toDecimalPlaces(2);
      const newBalance = new Decimal(sale.netAmount.toString()).minus(newPaid).toDecimalPlaces(2);
      await tx.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          saleId: sale.id,
          allocatedAmount: new Prisma.Decimal(amount.toFixed(2)),
        },
      });
      await tx.sale.update({
        where: { id: sale.id },
        data: {
          paidAmount: new Prisma.Decimal(newPaid.toFixed(2)),
          balanceAmount: new Prisma.Decimal(newBalance.toFixed(2)),
          paymentStatus: computePaymentStatus(new Decimal(sale.netAmount.toString()), newPaid),
        },
      });
    }

    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'PAYMENT_RECORDED',
        resourceType: 'payment',
        resourceId: payment.id,
        afterState: {
          paymentRef: payment.paymentRef,
          partyType: payment.partyType,
          partyId: payment.partyId,
          amount: amount.toFixed(2),
          purchaseId: input.purchaseId ?? null,
          saleId: input.saleId ?? null,
        },
        ...meta,
      },
      tx
    );

    return {
      id: payment.id,
      paymentRef: payment.paymentRef,
      amount: payment.amount.toFixed(2),
      status: payment.status,
    };
  });
}

export async function reversePayment(
  auth: AuthContext,
  paymentId: string,
  reason: string,
  meta: RequestMeta
) {
  const existing = await prisma.payment.findFirst({
    where: { id: paymentId, organizationId: auth.organizationId },
    include: { allocations: true },
  });
  if (!existing) throw ApiError.notFound('Payment record not found.');
  if (existing.status === PaymentRecordStatus.REVERSED) {
    throw ApiError.conflict('This payment has already been reversed.');
  }

  return prisma.$transaction(async (tx) => {
    for (const alloc of existing.allocations) {
      const allocAmt = new Decimal(alloc.allocatedAmount.toString());
      if (alloc.purchaseId) {
        const purchase = await tx.purchase.findUniqueOrThrow({ where: { id: alloc.purchaseId } });
        const newPaid = Decimal.max(0, new Decimal(purchase.paidAmount.toString()).minus(allocAmt));
        const newBalance = new Decimal(purchase.netAmount.toString()).minus(newPaid).toDecimalPlaces(2);
        await tx.purchase.update({
          where: { id: purchase.id },
          data: {
            paidAmount: new Prisma.Decimal(newPaid.toFixed(2)),
            balanceAmount: new Prisma.Decimal(newBalance.toFixed(2)),
            paymentStatus: computePaymentStatus(new Decimal(purchase.netAmount.toString()), newPaid),
          },
        });
      }
      if (alloc.saleId) {
        const sale = await tx.sale.findUniqueOrThrow({ where: { id: alloc.saleId } });
        const newPaid = Decimal.max(0, new Decimal(sale.paidAmount.toString()).minus(allocAmt));
        const newBalance = new Decimal(sale.netAmount.toString()).minus(newPaid).toDecimalPlaces(2);
        await tx.sale.update({
          where: { id: sale.id },
          data: {
            paidAmount: new Prisma.Decimal(newPaid.toFixed(2)),
            balanceAmount: new Prisma.Decimal(newBalance.toFixed(2)),
            paymentStatus: computePaymentStatus(new Decimal(sale.netAmount.toString()), newPaid),
          },
        });
      }
    }

    const updated = await tx.payment.update({
      where: { id: existing.id },
      data: {
        status: PaymentRecordStatus.REVERSED,
        remarks: existing.remarks ? `${existing.remarks} | REVERSED: ${reason}` : `REVERSED: ${reason}`,
      },
    });

    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'PAYMENT_REVERSED',
        resourceType: 'payment',
        resourceId: existing.id,
        beforeState: { status: existing.status, amount: existing.amount.toFixed(2) },
        afterState: { status: updated.status, reason },
        ...meta,
      },
      tx
    );

    return { id: updated.id, paymentRef: updated.paymentRef, status: updated.status };
  });
}
