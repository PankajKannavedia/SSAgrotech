import Decimal from 'decimal.js';
import { Prisma, TransactionStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import { nextVendorCode } from '../utils/refGenerator';
import { recordAudit } from './audit.service';
import type { RequestMeta } from './auth.service';
import type { AuthContext } from '../types/express';

export async function listVendors(
  auth: AuthContext,
  query: { page: number; limit: number; search?: string; activeOnly?: boolean }
) {
  const isVendorPortalOnly =
    auth.roles.includes('VENDOR') &&
    !auth.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'ORG_STAFF'].includes(r));

  if (isVendorPortalOnly && !auth.vendorId) {
    return { items: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 1 } };
  }

  const where: Prisma.VendorWhereInput = {
    organizationId: auth.organizationId,
    ...(isVendorPortalOnly ? { id: auth.vendorId! } : {}),
    ...(query.activeOnly !== undefined ? { isActive: query.activeOnly } : {}),
    ...(query.search
      ? {
          OR: [
            { vendorCode: { contains: query.search, mode: 'insensitive' } },
            { businessName: { contains: query.search, mode: 'insensitive' } },
            { contactPerson: { contains: query.search, mode: 'insensitive' } },
            { phone: { contains: query.search, mode: 'insensitive' } },
            { city: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [total, vendors] = await prisma.$transaction([
    prisma.vendor.count({ where }),
    prisma.vendor.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { sales: true } } },
    }),
  ]);

  const vendorIds = vendors.map((v) => v.id);
  const totals = vendorIds.length
    ? await prisma.sale.groupBy({
        by: ['vendorId'],
        where: {
          organizationId: auth.organizationId,
          vendorId: { in: vendorIds },
          status: { in: [TransactionStatus.CONFIRMED, TransactionStatus.DRAFT] },
        },
        _sum: { netAmount: true, paidAmount: true, balanceAmount: true },
      })
    : [];
  const totalMap = new Map(totals.map((t) => [t.vendorId, t._sum]));

  return {
    items: vendors.map((v) => {
      const sum = totalMap.get(v.id);
      return {
        id: v.id,
        vendorCode: v.vendorCode,
        businessName: v.businessName,
        contactPerson: v.contactPerson,
        phone: v.phone,
        email: v.email,
        gstNumber: v.gstNumber,
        address: v.address,
        city: v.city,
        state: v.state,
        pincode: v.pincode,
        isActive: v.isActive,
        saleCount: v._count.sales,
        totalSold: new Decimal(sum?.netAmount?.toString() ?? '0').toFixed(2),
        totalPaid: new Decimal(sum?.paidAmount?.toString() ?? '0').toFixed(2),
        outstandingBalance: new Decimal(sum?.balanceAmount?.toString() ?? '0').toFixed(2),
        createdAt: v.createdAt,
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

export async function getVendorById(auth: AuthContext, vendorId: string) {
  const isVendorPortalOnly =
    auth.roles.includes('VENDOR') &&
    !auth.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'ORG_STAFF'].includes(r));

  if (isVendorPortalOnly && auth.vendorId !== vendorId) {
    throw ApiError.forbidden('You can only access your own vendor profile.');
  }

  const vendor = await prisma.vendor.findFirst({
    where: { id: vendorId, organizationId: auth.organizationId },
  });
  if (!vendor) throw ApiError.notFound('Vendor not found.');

  const summary = await prisma.sale.aggregate({
    where: {
      organizationId: auth.organizationId,
      vendorId: vendor.id,
      status: { in: [TransactionStatus.CONFIRMED, TransactionStatus.DRAFT] },
    },
    _sum: { netAmount: true, paidAmount: true, balanceAmount: true },
    _count: { id: true },
  });

  return {
    ...vendor,
    saleCount: summary._count.id,
    totalSold: new Decimal(summary._sum.netAmount?.toString() ?? '0').toFixed(2),
    totalPaid: new Decimal(summary._sum.paidAmount?.toString() ?? '0').toFixed(2),
    outstandingBalance: new Decimal(summary._sum.balanceAmount?.toString() ?? '0').toFixed(2),
  };
}

export async function createVendor(
  auth: AuthContext,
  input: {
    businessName: string;
    contactPerson?: string;
    phone?: string;
    email?: string;
    gstNumber?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
  },
  meta: RequestMeta
) {
  return prisma.$transaction(async (tx) => {
    const vendorCode = await nextVendorCode(auth.organizationId, tx);
    const created = await tx.vendor.create({
      data: {
        organizationId: auth.organizationId,
        vendorCode,
        businessName: input.businessName,
        contactPerson: input.contactPerson || null,
        phone: input.phone || null,
        email: input.email ? input.email.toLowerCase() : null,
        gstNumber: input.gstNumber || null,
        address: input.address || null,
        city: input.city || null,
        state: input.state || null,
        pincode: input.pincode || null,
      },
    });
    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'VENDOR_CREATED',
        resourceType: 'vendor',
        resourceId: created.id,
        afterState: { vendorCode: created.vendorCode, businessName: created.businessName },
        ...meta,
      },
      tx
    );
    return created;
  });
}

export async function updateVendor(
  auth: AuthContext,
  vendorId: string,
  input: {
    businessName?: string;
    contactPerson?: string;
    phone?: string;
    email?: string;
    gstNumber?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    isActive?: boolean;
  },
  meta: RequestMeta
) {
  const existing = await prisma.vendor.findFirst({
    where: { id: vendorId, organizationId: auth.organizationId },
  });
  if (!existing) throw ApiError.notFound('Vendor not found.');

  return prisma.$transaction(async (tx) => {
    const row = await tx.vendor.update({
      where: { id: existing.id },
      data: {
        ...(input.businessName !== undefined ? { businessName: input.businessName } : {}),
        ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
        ...(input.email !== undefined ? { email: input.email ? input.email.toLowerCase() : null } : {}),
        ...(input.gstNumber !== undefined ? { gstNumber: input.gstNumber || null } : {}),
        ...(input.address !== undefined ? { address: input.address || null } : {}),
        ...(input.city !== undefined ? { city: input.city || null } : {}),
        ...(input.state !== undefined ? { state: input.state || null } : {}),
        ...(input.pincode !== undefined ? { pincode: input.pincode || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await recordAudit(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action: 'VENDOR_UPDATED',
        resourceType: 'vendor',
        resourceId: row.id,
        beforeState: { businessName: existing.businessName, isActive: existing.isActive },
        afterState: { businessName: row.businessName, isActive: row.isActive },
        ...meta,
      },
      tx
    );
    return row;
  });
}
