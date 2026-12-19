import { UserStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { getEnv } from '../config/env';
import { ApiError } from '../utils/apiError';
import { hashPassword, verifyPassword } from '../utils/password';
import {
  generateFamilyId,
  generateOpaqueToken,
  hashOpaqueToken,
  signAccessToken,
} from '../utils/tokens';
import { resolveEffectivePermissions } from '../utils/permissions';
import { recordAudit } from './audit.service';

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export interface AuthUserDto {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  phone: string | null;
  roles: string[];
  permissions: string[];
  farmerId: string | null;
  vendorId: string | null;
  mfaEnabled: boolean;
}

function buildAuthUserDto(user: {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  phone: string | null;
  mfaEnabled: boolean;
  farmerProfile: { id: string } | null;
  vendorProfile: { id: string } | null;
  userRoles: Array<{
    role: {
      code: string;
      rolePermissions: Array<{ permission: { code: string } }>;
    };
  }>;
  permissionOverrides: Array<{ effect: 'ALLOW' | 'DENY'; permission: { code: string } }>;
}): AuthUserDto {
  const roles = user.userRoles.map((ur) => ur.role.code);
  const rolePerms = user.userRoles.flatMap((ur) =>
    ur.role.rolePermissions.map((rp) => rp.permission.code)
  );
  const permissions = resolveEffectivePermissions(
    rolePerms,
    user.permissionOverrides.map((ov) => ({ code: ov.permission.code, effect: ov.effect }))
  );

  return {
    id: user.id,
    organizationId: user.organizationId,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    roles,
    permissions,
    farmerId: user.farmerProfile?.id ?? null,
    vendorId: user.vendorProfile?.id ?? null,
    mfaEnabled: user.mfaEnabled,
  };
}

const USER_AUTH_SELECT = {
  id: true,
  organizationId: true,
  email: true,
  fullName: true,
  phone: true,
  passwordHash: true,
  status: true,
  failedLoginAttempts: true,
  lockedUntil: true,
  mfaEnabled: true,
  tokenVersion: true,
  farmerProfile: { select: { id: true } },
  vendorProfile: { select: { id: true } },
  userRoles: {
    select: {
      role: {
        select: {
          code: true,
          rolePermissions: { select: { permission: { select: { code: true } } } },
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
} as const;

export async function loginUser(email: string, password: string, meta: RequestMeta) {
  const env = getEnv();
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: USER_AUTH_SELECT,
  });

  if (!user) {
    throw ApiError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  if (user.status === UserStatus.INACTIVE) {
    await recordAudit({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'LOGIN_BLOCKED_INACTIVE',
      resourceType: 'user',
      resourceId: user.id,
      ...meta,
    });
    throw ApiError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw ApiError.tooManyRequests(
      'Account temporarily locked due to repeated failed attempts. Please try again later.',
      'ACCOUNT_LOCKED'
    );
  }

  const valid = await verifyPassword(user.passwordHash, password);
  if (!valid) {
    const nextAttempts = user.failedLoginAttempts + 1;
    const shouldLock = nextAttempts >= env.MAX_FAILED_LOGIN_ATTEMPTS;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: shouldLock ? 0 : nextAttempts,
        lockedUntil: shouldLock
          ? new Date(Date.now() + env.LOCKOUT_DURATION_MINUTES * 60 * 1000)
          : null,
      },
    });
    await recordAudit({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: shouldLock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
      resourceType: 'user',
      resourceId: user.id,
      afterState: { failedAttempts: nextAttempts, locked: shouldLock },
      ...meta,
    });
    throw ApiError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const rawRefreshToken = generateOpaqueToken(48);
  const refreshTokenHash = hashOpaqueToken(rawRefreshToken);
  const familyId = generateFamilyId();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  const session = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const created = await tx.session.create({
      data: {
        userId: user.id,
        familyId,
        refreshTokenHash,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
        expiresAt,
      },
    });

    await recordAudit(
      {
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: 'LOGIN_SUCCESS',
        resourceType: 'session',
        resourceId: created.id,
        ...meta,
      },
      tx
    );

    return created;
  });

  const accessToken = signAccessToken({
    sub: user.id,
    sid: session.id,
    orgId: user.organizationId,
    tv: user.tokenVersion,
  });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    refreshExpiresAt: expiresAt,
    user: buildAuthUserDto(user),
  };
}

export async function refreshSession(rawRefreshToken: string | undefined, meta: RequestMeta) {
  if (!rawRefreshToken) {
    throw ApiError.unauthorized('Refresh token missing.', 'REFRESH_MISSING');
  }

  const env = getEnv();
  const tokenHash = hashOpaqueToken(rawRefreshToken);

  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: tokenHash },
    include: {
      user: { select: USER_AUTH_SELECT },
    },
  });

  if (!session) {
    throw ApiError.unauthorized('Invalid refresh token.', 'REFRESH_INVALID');
  }

  // Reuse detection: if an already-rotated token is replayed, revoke the entire session family.
  if (session.rotatedAt) {
    await prisma.session.updateMany({
      where: { familyId: session.familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: 'REFRESH_TOKEN_REUSE_DETECTED' },
    });
    await recordAudit({
      organizationId: session.user.organizationId,
      actorUserId: session.userId,
      action: 'SECURITY_REFRESH_REUSE_DETECTED',
      resourceType: 'session',
      resourceId: session.id,
      ...meta,
    });
    throw ApiError.unauthorized('Session compromised. Please log in again.', 'SESSION_REVOKED');
  }

  if (session.revokedAt || session.expiresAt <= new Date() || session.user.status !== UserStatus.ACTIVE) {
    throw ApiError.unauthorized('Session expired or revoked.', 'SESSION_REVOKED');
  }

  const newRawRefreshToken = generateOpaqueToken(48);
  const newRefreshTokenHash = hashOpaqueToken(newRawRefreshToken);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  const nextSession = await prisma.$transaction(async (tx) => {
    await tx.session.update({
      where: { id: session.id },
      data: { rotatedAt: new Date(), revokedAt: new Date(), revokeReason: 'ROTATED' },
    });

    return tx.session.create({
      data: {
        userId: session.userId,
        familyId: session.familyId,
        refreshTokenHash: newRefreshTokenHash,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
        expiresAt,
      },
    });
  });

  const accessToken = signAccessToken({
    sub: session.user.id,
    sid: nextSession.id,
    orgId: session.user.organizationId,
    tv: session.user.tokenVersion,
  });

  return {
    accessToken,
    refreshToken: newRawRefreshToken,
    refreshExpiresAt: expiresAt,
    user: buildAuthUserDto(session.user),
  };
}

export async function logoutSession(rawRefreshToken: string | undefined, actorUserId: string | undefined, meta: RequestMeta) {
  if (!rawRefreshToken) return;
  const tokenHash = hashOpaqueToken(rawRefreshToken);
  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: tokenHash },
    select: { id: true, userId: true, familyId: true, user: { select: { organizationId: true } } },
  });
  if (!session) return;

  await prisma.session.updateMany({
    where: { familyId: session.familyId, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: 'LOGOUT' },
  });

  await recordAudit({
    organizationId: session.user.organizationId,
    actorUserId: actorUserId ?? session.userId,
    action: 'LOGOUT',
    resourceType: 'session',
    resourceId: session.id,
    ...meta,
  });
}

export async function logoutAllUserSessions(userId: string, organizationId: string, meta: RequestMeta) {
  await prisma.$transaction([
    prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: 'LOGOUT_ALL' },
    }),
    prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    }),
  ]);
  await recordAudit({
    organizationId,
    actorUserId: userId,
    action: 'LOGOUT_ALL_SESSIONS',
    resourceType: 'user',
    resourceId: userId,
    ...meta,
  });
}

export async function requestPasswordReset(email: string, meta: RequestMeta) {
  const env = getEnv();
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, organizationId: true, status: true },
  });

  // Always return silently to prevent user enumeration.
  if (!user || user.status !== UserStatus.ACTIVE) {
    return;
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash, expiresAt },
  });

  await recordAudit({
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: 'PASSWORD_RESET_REQUESTED',
    resourceType: 'user',
    resourceId: user.id,
    ...meta,
  });

  // Phase 4: wire rawToken to configured email/SMS provider (BullMQ job).
  // Never return or log rawToken in HTTP responses.
}

export async function confirmPasswordReset(rawToken: string, newPassword: string, meta: RequestMeta) {
  const tokenHash = hashOpaqueToken(rawToken);
  const resetRow = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { id: true, organizationId: true, status: true } } },
  });

  if (!resetRow || resetRow.usedAt || resetRow.expiresAt <= new Date() || resetRow.user.status !== UserStatus.ACTIVE) {
    throw ApiError.badRequest('Password reset token is invalid or has expired.', 'RESET_TOKEN_INVALID');
  }

  const passwordHash = await hashPassword(newPassword);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.update({
      where: { id: resetRow.id },
      data: { usedAt: new Date() },
    });
    await tx.user.update({
      where: { id: resetRow.userId },
      data: {
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: { increment: 1 },
      },
    });
    await tx.session.updateMany({
      where: { userId: resetRow.userId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: 'PASSWORD_RESET' },
    });
    await recordAudit(
      {
        organizationId: resetRow.user.organizationId,
        actorUserId: resetRow.userId,
        action: 'PASSWORD_RESET_COMPLETED',
        resourceType: 'user',
        resourceId: resetRow.userId,
        ...meta,
      },
      tx
    );
  });
}

export async function getUserProfile(userId: string): Promise<AuthUserDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_AUTH_SELECT,
  });
  if (!user) {
    throw ApiError.notFound('User not found.');
  }
  return buildAuthUserDto(user);
}
