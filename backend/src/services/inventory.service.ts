import Decimal from 'decimal.js';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import { recordAudit } from './audit.service';
import type { RequestMeta } from './auth.service';
import type { AuthContext } from '../types/express';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export async function getInventorySummary(organizationId: string) {
  const [products, aggregates] = await Promise.all([
    prisma.product.findMany({
      where: { organizationId },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        measurementUnit: true,
        calculationStrategy: true,
        isActive: true,
      },
    }),
    prisma.inventoryMovement.groupBy({
      by: ['productId'],
      where: { organizationId },
      _sum: { crateDelta: true, weightDeltaKg: true },
      _count: { id: true },
    }),
  ]);

  const map = new Map(aggregates.map((a) => [a.productId, a]));

  return products.map((p) => {
    const agg = map.get(p.id);
    return {
      productId: p.id,
      code: p.code,
      name: p.name,
      category: p.category,
      measurementUnit: p.measurementUnit,
      calculationStrategy: p.calculationStrategy,
      isActive: p.isActive,
      currentCrates: agg?._sum.crateDelta ?? 0,
      currentWeightKg: new Decimal(agg?._sum.weightDeltaKg?.toString() ?? '0').toFixed(3),
      movementCount: agg?._count.id ?? 0,
    };
  });
}

export async function listInventoryMovements(
  organizationId: string,
  query: {
    page: number;
    limit: number;
    productId?: string;
    movementType?: InventoryMovementType;
  }
) {
  const where: Prisma.InventoryMovementWhereInput = {
    organizationId,
    ...(query.productId ? { productId: query.productId } : {}),
    ...(query.movementType ? { movementType: query.movementType } : {}),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.inventoryMovement.count({ where }),
    prisma.inventoryMovement.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ movementDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        product: { select: { id: true, code: true, name: true, measurementUnit: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
    }),
  ]);

  return {
    items: rows.map((r) => ({
      id: r.id,
      product: r.product,
      movementType: r.movementType,
      crateDelta: r.crateDelta,
      weightDeltaKg: r.weightDeltaKg.toFixed(3),
      referenceType: r.referenceType,
      referenceId: r.referenceId,
      referenceCode: r.referenceCode,
      notes: r.notes,
      movementDate: r.movementDate.toISOString().slice(0, 10),
      createdBy: r.createdBy,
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

export async function createInventoryAdjustment(
  auth: AuthContext,
  input: {
    productId: string;
    direction: 'IN' | 'OUT';
    crateDelta: number;
    weightDeltaKg: string;
    movementDate: string;
    notes: string;
  },
  meta: RequestMeta
) {
  const product = await prisma.product.findFirst({
    where: { id: input.productId, organizationId: auth.organizationId },
  });
  if (!product) throw ApiError.badRequest('Product not found.', 'INVALID_PRODUCT');

  const sign = input.direction === 'IN' ? 1 : -1;
  const crateDelta = input.crateDelta * sign;
  const weightDelta = new Decimal(input.weightDeltaKg).mul(sign).toDecimalPlaces(3);
  const movementType =
    input.direction === 'IN' ? InventoryMovementType.ADJUSTMENT_IN : InventoryMovementType.ADJUSTMENT_OUT;

  return prisma.$transaction(async (tx) => {
    const created = await tx.inventoryMovement.create({
      data: {
        organizationId: auth.organizationId,
        productId: product.id,
        movementType,
        crateDelta,
        weightDeltaKg: new Prisma.Decimal(weightDelta.toFixed(3)),
        referenceType: 'ADJUSTMENT',
        referenceCode: `ADJ-${Date.now().toString().slice(-6)}`,
        notes: input.notes,
        movementDate: new Date(`${input.movementDate}T00:00:00.000Z`),
        createdById: auth.userId,
      },
      include: {
        product: { select: { id: true, code: true, name: true, measurementUnit: true } },
      },
    });

    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'INVENTORY_ADJUSTED',
        resourceType: 'inventory_movement',
        resourceId: created.id,
        afterState: {
          productCode: product.code,
          movementType,
          crateDelta,
          weightDeltaKg: weightDelta.toFixed(3),
          notes: input.notes,
        },
        ...meta,
      },
      tx
    );

    return {
      ...created,
      weightDeltaKg: created.weightDeltaKg.toFixed(3),
      movementDate: created.movementDate.toISOString().slice(0, 10),
    };
  });
}
