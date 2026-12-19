import type { Request, Response, NextFunction } from 'express';
import { UserStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/apiError';
import { verifyAccessToken } from '../utils/tokens';
import { resolveEffectivePermissions, hasPermission } from '../utils/permissions';

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw ApiError.unauthorized('Authentication token is required.', 'TOKEN_MISSING');
    }
    const rawToken = authHeader.slice(7).trim();
    if (!rawToken) {
      throw ApiError.unauthorized('Authentication token is required.', 'TOKEN_MISSING');
    }

    let payload;
    try {
      payload = verifyAccessToken(rawToken);
    } catch {
      throw ApiError.unauthorized('Invalid or expired access token.', 'TOKEN_INVALID');
    }

    const session = await prisma.session.findUnique({
      where: { id: payload.sid },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
        expiresAt: true,
      },
    });

    if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date()) {
      throw ApiError.unauthorized('Session is no longer active.', 'SESSION_REVOKED');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        organizationId: true,
        email: true,
        fullName: true,
        status: true,
        tokenVersion: true,
        farmerProfile: { select: { id: true } },
        vendorProfile: { select: { id: true } },
        userRoles: {
          select: {
            role: {
              select: {
                code: true,
                rolePermissions: {
                  select: { permission: { select: { code: true } } },
                },
              },
            },
          },
        },
        permissionOverrides: {
          select: {
            effect: true,
            permission: { select: { code: true } },
          },
        },
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE || user.tokenVersion !== payload.tv) {
      throw ApiError.unauthorized('Account is inactive or credentials changed.', 'ACCOUNT_INACTIVE');
    }

    const roles = user.userRoles.map((ur) => ur.role.code);
    const rolePermCodes = user.userRoles.flatMap((ur) =>
      ur.role.rolePermissions.map((rp) => rp.permission.code)
    );
    const overrides = user.permissionOverrides.map((ov) => ({
      code: ov.permission.code,
      effect: ov.effect,
    }));

    const permissions = new Set(resolveEffectivePermissions(rolePermCodes, overrides));

    req.auth = {
      userId: user.id,
      sessionId: session.id,
      organizationId: user.organizationId,
      email: user.email,
      fullName: user.fullName,
      roles,
      permissions,
      farmerId: user.farmerProfile?.id ?? null,
      vendorId: user.vendorProfile?.id ?? null,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(requiredPermission: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(ApiError.unauthorized());
    }
    if (!hasPermission(req.auth.permissions, requiredPermission)) {
      return next(ApiError.forbidden(`Missing required permission: ${requiredPermission}`));
    }
    next();
  };
}

export function requireAnyRole(allowedRoles: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(ApiError.unauthorized());
    }
    const allowed = new Set(allowedRoles);
    if (!req.auth.roles.some((r) => allowed.has(r))) {
      return next(ApiError.forbidden('Your role does not allow access to this resource.'));
    }
    next();
  };
}
