import Decimal from 'decimal.js';
import { Prisma, TransactionStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import { nextFarmerCode } from '../utils/refGenerator';
import { decryptSensitiveValue, encryptSensitiveValue, maskAccountNumber } from '../utils/encryption';
import { recordAudit } from './audit.service';
import type { RequestMeta } from './auth.service';
import type { AuthContext } from '../types/express';

export async function listFarmers(
  auth: AuthContext,
  query: { page: number; limit: number; search?: string; activeOnly?: boolean }
) {
  const isFarmerPortalOnly =
    auth.roles.includes('FARMER') &&
    !auth.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'ORG_STAFF'].includes(r));

  if (isFarmerPortalOnly && !auth.farmerId) {
    return { items: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 1 } };
  }

  const where: Prisma.FarmerWhereInput = {
    organizationId: auth.organizationId,
    ...(isFarmerPortalOnly ? { id: auth.farmerId! } : {}),
    ...(query.activeOnly !== undefined ? { isActive: query.activeOnly } : {}),
    ...(query.search
      ? {
          OR: [
            { farmerCode: { contains: query.search, mode: 'insensitive' } },
            { fullName: { contains: query.search, mode: 'insensitive' } },
            { phone: { contains: query.search, mode: 'insensitive' } },
            { village: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [total, farmers] = await prisma.$transaction([
    prisma.farmer.count({ where }),
    prisma.farmer.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        bankDetail: { select: { bankName: true, ifscCode: true, upiId: true, id: true } },
        _count: { select: { purchases: true } },
      },
    }),
  ]);

  const farmerIds = farmers.map((f) => f.id);
  const totals = farmerIds.length
    ? await prisma.purchase.groupBy({
        by: ['farmerId'],
        where: {
          organizationId: auth.organizationId,
          farmerId: { in: farmerIds },
          status: { in: [TransactionStatus.CONFIRMED, TransactionStatus.DRAFT] },
        },
        _sum: { netAmount: true, paidAmount: true, balanceAmount: true },
      })
    : [];
  const totalMap = new Map(totals.map((t) => [t.farmerId, t._sum]));

  return {
    items: farmers.map((f) => {
      const sum = totalMap.get(f.id);
      return {
        id: f.id,
        farmerCode: f.farmerCode,
        fullName: f.fullName,
        phone: f.phone,
        email: f.email,
        village: f.village,
        district: f.district,
        state: f.state,
        pincode: f.pincode,
        address: f.address,
        isActive: f.isActive,
        hasBankDetail: Boolean(f.bankDetail),
        purchaseCount: f._count.purchases,
        totalPurchased: new Decimal(sum?.netAmount?.toString() ?? '0').toFixed(2),
        totalPaid: new Decimal(sum?.paidAmount?.toString() ?? '0').toFixed(2),
        outstandingBalance: new Decimal(sum?.balanceAmount?.toString() ?? '0').toFixed(2),
        createdAt: f.createdAt,
      };
    }),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getFarmerById(auth: AuthContext, farmerId: string) {
  const isFarmerPortalOnly =
    auth.roles.includes('FARMER') &&
    !auth.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'ORG_STAFF'].includes(r));

  if (isFarmerPortalOnly && auth.farmerId !== farmerId) {
    throw ApiError.forbidden('You can only access your own farmer profile.');
  }

  const farmer = await prisma.farmer.findFirst({
    where: { id: farmerId, organizationId: auth.organizationId },
    include: { bankDetail: { select: { bankName: true, ifscCode: true, upiId: true, accountHolderName: true } } },
  });
  if (!farmer) throw ApiError.notFound('Farmer not found.');

  const summary = await prisma.purchase.aggregate({
    where: {
      organizationId: auth.organizationId,
      farmerId: farmer.id,
      status: { in: [TransactionStatus.CONFIRMED, TransactionStatus.DRAFT] },
    },
    _sum: { netAmount: true, paidAmount: true, balanceAmount: true },
    _count: { id: true },
  });

  return {
    id: farmer.id,
    farmerCode: farmer.farmerCode,
    fullName: farmer.fullName,
    phone: farmer.phone,
    email: farmer.email,
    village: farmer.village,
    district: farmer.district,
    state: farmer.state,
    pincode: farmer.pincode,
    address: farmer.address,
    isActive: farmer.isActive,
    hasBankDetail: Boolean(farmer.bankDetail),
    purchaseCount: summary._count.id,
    totalPurchased: new Decimal(summary._sum.netAmount?.toString() ?? '0').toFixed(2),
    totalPaid: new Decimal(summary._sum.paidAmount?.toString() ?? '0').toFixed(2),
    outstandingBalance: new Decimal(summary._sum.balanceAmount?.toString() ?? '0').toFixed(2),
    createdAt: farmer.createdAt,
  };
}

export async function createFarmer(
  auth: AuthContext,
  input: {
    fullName: string;
    phone?: string;
    email?: string;
    village?: string;
    district?: string;
    state?: string;
    pincode?: string;
    address?: string;
  },
  meta: RequestMeta
) {
  return prisma.$transaction(async (tx) => {
    const farmerCode = await nextFarmerCode(auth.organizationId, tx);
    const created = await tx.farmer.create({
      data: {
        organizationId: auth.organizationId,
        farmerCode,
        fullName: input.fullName,
        phone: input.phone || null,
        email: input.email ? input.email.toLowerCase() : null,
        village: input.village || null,
        district: input.district || null,
        state: input.state || null,
        pincode: input.pincode || null,
        address: input.address || null,
      },
    });
    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'FARMER_CREATED',
        resourceType: 'farmer',
        resourceId: created.id,
        afterState: { farmerCode: created.farmerCode, fullName: created.fullName, village: created.village },
        ...meta,
      },
      tx
    );
    return created;
  });
}

export async function updateFarmer(
  auth: AuthContext,
  farmerId: string,
  input: {
    fullName?: string;
    phone?: string;
    email?: string;
    village?: string;
    district?: string;
    state?: string;
    pincode?: string;
    address?: string;
    isActive?: boolean;
  },
  meta: RequestMeta
) {
  const existing = await prisma.farmer.findFirst({
    where: { id: farmerId, organizationId: auth.organizationId },
  });
  if (!existing) throw ApiError.notFound('Farmer not found.');

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.farmer.update({
      where: { id: existing.id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
        ...(input.email !== undefined ? { email: input.email ? input.email.toLowerCase() : null } : {}),
        ...(input.village !== undefined ? { village: input.village || null } : {}),
        ...(input.district !== undefined ? { district: input.district || null } : {}),
        ...(input.state !== undefined ? { state: input.state || null } : {}),
        ...(input.pincode !== undefined ? { pincode: input.pincode || null } : {}),
        ...(input.address !== undefined ? { address: input.address || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'FARMER_UPDATED',
        resourceType: 'farmer',
        resourceId: row.id,
        beforeState: { fullName: existing.fullName, village: existing.village, isActive: existing.isActive },
        afterState: { fullName: row.fullName, village: row.village, isActive: row.isActive },
        ...meta,
      },
      tx
    );
    return row;
  });

  return updated;
}

export async function getFarmerBankDetail(auth: AuthContext, farmerId: string, meta: RequestMeta) {
  const isOwnerFarmer = auth.farmerId === farmerId;
  if (!isOwnerFarmer && !auth.permissions.has('farmers.bank.view')) {
    throw ApiError.forbidden('Missing permission to view farmer bank details.');
  }

  const farmer = await prisma.farmer.findFirst({
    where: { id: farmerId, organizationId: auth.organizationId },
    include: { bankDetail: true },
  });
  if (!farmer) throw ApiError.notFound('Farmer not found.');
  if (!farmer.bankDetail) return null;

  const accountNumber = decryptSensitiveValue(farmer.bankDetail.accountNumberEnc);
  await recordAudit({
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: 'FARMER_BANK_VIEWED',
    resourceType: 'farmer_bank_detail',
    resourceId: farmer.bankDetail.id,
    ...meta,
  });

  return {
    accountHolderName: farmer.bankDetail.accountHolderName,
    bankName: farmer.bankDetail.bankName,
    accountNumberMasked: maskAccountNumber(accountNumber),
    accountNumber,
    ifscCode: farmer.bankDetail.ifscCode,
    upiId: farmer.bankDetail.upiId,
    updatedAt: farmer.bankDetail.updatedAt,
  };
}

export async function upsertFarmerBankDetail(
  auth: AuthContext,
  farmerId: string,
  input: {
    accountHolderName: string;
    bankName: string;
    accountNumber: string;
    ifscCode: string;
    upiId?: string;
  },
  meta: RequestMeta
) {
  const farmer = await prisma.farmer.findFirst({
    where: { id: farmerId, organizationId: auth.organizationId },
  });
  if (!farmer) throw ApiError.notFound('Farmer not found.');

  const accountNumberEnc = encryptSensitiveValue(input.accountNumber);

  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.farmerBankDetail.upsert({
      where: { farmerId: farmer.id },
      update: {
        accountHolderName: input.accountHolderName,
        bankName: input.bankName,
        accountNumberEnc,
        ifscCode: input.ifscCode,
        upiId: input.upiId || null,
      },
      create: {
        farmerId: farmer.id,
        accountHolderName: input.accountHolderName,
        bankName: input.bankName,
        accountNumberEnc,
        ifscCode: input.ifscCode,
        upiId: input.upiId || null,
      },
    });
    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'FARMER_BANK_UPDATED',
        resourceType: 'farmer_bank_detail',
        resourceId: row.id,
        afterState: {
          bankName: row.bankName,
          ifscCode: row.ifscCode,
          accountNumberMasked: maskAccountNumber(input.accountNumber),
        },
        ...meta,
      },
      tx
    );
    return row;
  });

  return {
    accountHolderName: saved.accountHolderName,
    bankName: saved.bankName,
    accountNumberMasked: maskAccountNumber(input.accountNumber),
    ifscCode: saved.ifscCode,
    upiId: saved.upiId,
    updatedAt: saved.updatedAt,
  };
}
