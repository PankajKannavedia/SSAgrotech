import { Prisma, UserStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import { hashPassword } from '../utils/password';
import { recordAudit } from './audit.service';
import type { RequestMeta } from './auth.service';

export async function listUsers(organizationId: string, page: number, limit: number, search?: string) {
  const where: Prisma.UserWhereInput = {
    organizationId,
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { fullName: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        status: true,
        mfaEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { select: { role: { select: { code: true, name: true } } } },
      },
    }),
  ]);

  return {
    items: users.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      status: u.status,
      mfaEnabled: u.mfaEnabled,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      roles: u.userRoles.map((ur) => ({ code: ur.role.code, name: ur.role.name })),
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createUserAccount(
  actor: { userId: string; organizationId: string; roles: string[] },
  input: { email: string; fullName: string; phone?: string; password: string; roleCodes: string[] },
  meta: RequestMeta
) {
  const actorIsSuperAdmin = actor.roles.includes('SUPER_ADMIN');
  const uniqueRoleCodes = Array.from(new Set(input.roleCodes.map((c) => c.toUpperCase())));

  if (!actorIsSuperAdmin && uniqueRoleCodes.includes('SUPER_ADMIN')) {
    throw ApiError.forbidden('Only a Super Admin can assign the SUPER_ADMIN role.');
  }

  const roles = await prisma.role.findMany({
    where: { organizationId: actor.organizationId, code: { in: uniqueRoleCodes } },
    select: { id: true, code: true },
  });
  if (roles.length !== uniqueRoleCodes.length) {
    throw ApiError.badRequest('One or more supplied roles do not exist.', 'INVALID_ROLE');
  }

  const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists.', 'EMAIL_EXISTS');
  }

  const passwordHash = await hashPassword(input.password);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        organizationId: actor.organizationId,
        email: input.email.toLowerCase(),
        fullName: input.fullName,
        phone: input.phone ?? null,
        passwordHash,
        status: UserStatus.ACTIVE,
        userRoles: {
          create: roles.map((role) => ({ roleId: role.id })),
        },
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        status: true,
        createdAt: true,
      },
    });

    await recordAudit(
      {
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        action: 'USER_CREATED',
        resourceType: 'user',
        resourceId: user.id,
        afterState: { email: user.email, fullName: user.fullName, roles: uniqueRoleCodes },
        ...meta,
      },
      tx
    );

    return user;
  });

  return { ...created, roles: uniqueRoleCodes };
}

export async function updateUserStatus(
  actor: { userId: string; organizationId: string; roles: string[] },
  targetUserId: string,
  status: UserStatus,
  meta: RequestMeta
) {
  const target = await prisma.user.findFirst({
    where: { id: targetUserId, organizationId: actor.organizationId },
    select: {
      id: true,
      status: true,
      email: true,
      userRoles: { select: { role: { select: { code: true } } } },
    },
  });
  if (!target) {
    throw ApiError.notFound('User not found.');
  }

  const targetIsSuperAdmin = target.userRoles.some((ur) => ur.role.code === 'SUPER_ADMIN');
  if (targetIsSuperAdmin && !actor.roles.includes('SUPER_ADMIN')) {
    throw ApiError.forbidden('Only a Super Admin can modify a Super Admin account.');
  }

  if (target.id === actor.userId && status !== UserStatus.ACTIVE) {
    throw ApiError.badRequest('You cannot deactivate your own account.', 'SELF_DEACTIVATION_BLOCKED');
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: {
        status,
        ...(status !== UserStatus.ACTIVE ? { tokenVersion: { increment: 1 } } : {}),
      },
    });

    if (status !== UserStatus.ACTIVE) {
      await tx.session.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: `ACCOUNT_${status}` },
      });
    }

    await recordAudit(
      {
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        action: status === UserStatus.ACTIVE ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        resourceType: 'user',
        resourceId: target.id,
        beforeState: { status: target.status },
        afterState: { status },
        ...meta,
      },
      tx
    );
  });

  return { id: target.id, email: target.email, status };
}

export async function assignUserRoles(
  actor: { userId: string; organizationId: string; roles: string[] },
  targetUserId: string,
  roleCodes: string[],
  meta: RequestMeta
) {
  const target = await prisma.user.findFirst({
    where: { id: targetUserId, organizationId: actor.organizationId },
    include: { userRoles: { include: { role: true } } },
  });
  if (!target) throw ApiError.notFound('User not found.');

  const uniqueCodes = Array.from(new Set(roleCodes.map((c) => c.toUpperCase())));
  const newRoles = await prisma.role.findMany({
    where: { organizationId: actor.organizationId, code: { in: uniqueCodes } },
  });
  if (newRoles.length !== uniqueCodes.length) {
    throw ApiError.badRequest('One or more roles do not exist.', 'INVALID_ROLE');
  }

  const prevCodes = target.userRoles.map((ur) => ur.role.code).sort();

  await prisma.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId: target.id } });
    await tx.userRole.createMany({
      data: newRoles.map((role) => ({ userId: target.id, roleId: role.id })),
    });
    await recordAudit(
      {
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        action: 'USER_ROLES_UPDATED',
        resourceType: 'user',
        resourceId: target.id,
        beforeState: { roles: prevCodes },
        afterState: { roles: uniqueCodes.sort() },
        ...meta,
      },
      tx
    );
  });

  return { id: target.id, roles: uniqueCodes.sort() };
}

export async function listRolesAndPermissions(organizationId: string) {
  const [roles, permissions] = await prisma.$transaction([
    prisma.role.findMany({
      where: { organizationId },
      orderBy: { code: 'asc' },
      include: {
        rolePermissions: { select: { permission: { select: { code: true, module: true } } } },
        _count: { select: { userRoles: true } },
      },
    }),
    prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] }),
  ]);

  return {
    roles: roles.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      userCount: r._count.userRoles,
      permissions: r.rolePermissions.map((rp) => rp.permission.code),
    })),
    permissions,
  };
}

export async function listAuditLogs(
  organizationId: string,
  page: number,
  limit: number,
  action?: string,
  resourceType?: string
) {
  const where: Prisma.AuditLogWhereInput = {
    organizationId,
    ...(action ? { action } : {}),
    ...(resourceType ? { resourceType } : {}),
  };

  const [total, logs] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, email: true, fullName: true } },
      },
    }),
  ]);

  return {
    items: logs,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function listProducts(organizationId: string) {
  const products = await prisma.product.findMany({
    where: { organizationId },
    orderBy: { name: 'asc' },
  });
  return products.map((p) => ({
    ...p,
    defaultPurchaseRate: p.defaultPurchaseRate.toFixed(2),
    defaultSellingRate: p.defaultSellingRate.toFixed(2),
  }));
}

export async function updateProductRates(
  actor: { userId: string; organizationId: string },
  productId: string,
  input: { defaultPurchaseRate: string; defaultSellingRate: string; reason?: string },
  meta: RequestMeta
) {
  const existing = await prisma.product.findFirst({
    where: { id: productId, organizationId: actor.organizationId },
  });
  if (!existing) throw ApiError.notFound('Product not found.');

  const updated = await prisma.$transaction(async (tx) => {
    const product = await tx.product.update({
      where: { id: existing.id },
      data: {
        defaultPurchaseRate: new Prisma.Decimal(input.defaultPurchaseRate),
        defaultSellingRate: new Prisma.Decimal(input.defaultSellingRate),
      },
    });
    await tx.productPriceHistory.create({
      data: {
        productId: existing.id,
        purchaseRate: new Prisma.Decimal(input.defaultPurchaseRate),
        sellingRate: new Prisma.Decimal(input.defaultSellingRate),
        changedById: actor.userId,
        reason: input.reason ?? null,
      },
    });
    await recordAudit(
      {
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        action: 'PRODUCT_RATES_UPDATED',
        resourceType: 'product',
        resourceId: existing.id,
        beforeState: {
          defaultPurchaseRate: existing.defaultPurchaseRate.toFixed(2),
          defaultSellingRate: existing.defaultSellingRate.toFixed(2),
        },
        afterState: {
          defaultPurchaseRate: input.defaultPurchaseRate,
          defaultSellingRate: input.defaultSellingRate,
          reason: input.reason ?? null,
        },
        ...meta,
      },
      tx
    );
    return product;
  });

  return {
    ...updated,
    defaultPurchaseRate: updated.defaultPurchaseRate.toFixed(2),
    defaultSellingRate: updated.defaultSellingRate.toFixed(2),
  };
}
