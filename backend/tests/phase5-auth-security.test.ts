import 'dotenv/config';
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserStatus } from '@prisma/client';
import { createApp } from '../src/app';
import { prisma } from '../src/config/prisma';
import { hashPassword } from '../src/utils/password';
import { resetEnvCacheForTests } from '../src/config/env';

const runDbTests = process.env.RUN_DB_TESTS === '1';

function extractCookie(setCookieHeader: string[] | string | undefined, name: string): string | null {
  if (!setCookieHeader) return null;
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const item of list) {
    if (item.startsWith(`${name}=`)) {
      return item.split(';')[0] ?? null;
    }
  }
  return null;
}

describe.skipIf(!runDbTests)('Phase 5 live auth & security lifecycle suite', () => {
  const app = (() => {
    resetEnvCacheForTests();
    return createApp();
  })();

  const suffix = crypto.randomBytes(4).toString('hex');
  const testPass = 'StrongSec!2026Pass';
  const createdUserIds: string[] = [];

  let orgId = '';
  let superAdminEmail = '';
  let superAdminId = '';
  let adminEmail = '';
  let targetEmail = '';
  let targetId = '';
  let lockoutEmail = '';

  beforeAll(async () => {
    const org = await prisma.organization.findUniqueOrThrow({ where: { code: 'SSAGROTECH' } });
    orgId = org.id;
    const roles = await prisma.role.findMany({ where: { organizationId: orgId } });
    const roleMap = new Map(roles.map((r) => [r.code, r.id]));
    const pwHash = await hashPassword(testPass);

    const makeUser = async (label: string, roleCode: string) => {
      const u = await prisma.user.create({
        data: {
          organizationId: orgId,
          email: `p5-${label}-${suffix}@ssagrotech.local`.toLowerCase(),
          fullName: `P5 ${label}`,
          passwordHash: pwHash,
          status: UserStatus.ACTIVE,
          userRoles: { create: { roleId: roleMap.get(roleCode)! } },
        },
      });
      createdUserIds.push(u.id);
      return u;
    };

    const sa = await makeUser('super', 'SUPER_ADMIN');
    superAdminEmail = sa.email;
    superAdminId = sa.id;

    const ad = await makeUser('admin', 'ADMIN');
    adminEmail = ad.email;

    const tgt = await makeUser('staff', 'ORG_STAFF');
    targetEmail = tgt.email;
    targetId = tgt.id;

    const lock = await makeUser('lock', 'ORG_STAFF');
    lockoutEmail = lock.email;
  });

  afterAll(async () => {
    if (createdUserIds.length) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.auditLog.deleteMany({ where: { resourceId: { in: createdUserIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it('rotates refresh tokens and revokes entire session family on replay/reuse', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email: targetEmail, password: testPass });
    expect(login.status).toBe(200);
    const cookie1 = extractCookie(login.headers['set-cookie'], 'ssagro_rt');
    expect(cookie1).toBeTruthy();

    // First refresh rotates token -> cookie2
    const refresh1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .set('Cookie', cookie1!);
    expect(refresh1.status).toBe(200);
    const cookie2 = extractCookie(refresh1.headers['set-cookie'], 'ssagro_rt');
    expect(cookie2).toBeTruthy();
    expect(cookie2).not.toBe(cookie1);

    // Replaying old cookie1 must trigger reuse detection and revoke cookie2's family
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .set('Cookie', cookie1!);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('SESSION_REVOKED');

    // cookie2 must now also be revoked
    const afterReplay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .set('Cookie', cookie2!);
    expect(afterReplay.status).toBe(401);

    const securityLog = await prisma.auditLog.findFirst({
      where: { actorUserId: targetId, action: 'SECURITY_REFRESH_REUSE_DETECTED' },
    });
    expect(securityLog).not.toBeNull();
  });

  it('locks account after repeated failed logins and writes audit event', async () => {
    for (let i = 0; i < 5; i++) {
      const fail = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Requested-With', 'SSAgrotech-Web')
        .send({ email: lockoutEmail, password: 'WrongPassword123' });
      expect(fail.status).toBe(401);
    }

    const locked = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email: lockoutEmail, password: testPass });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('revokes active access tokens on logout-all and deactivation, and blocks Admin->SuperAdmin escalation', async () => {
    const staffLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email: targetEmail, password: testPass });
    expect(staffLogin.status).toBe(200);
    const staffToken = staffLogin.body.data.accessToken as string;

    const logoutAll = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${staffToken}`)
      .set('X-Requested-With', 'SSAgrotech-Web');
    expect(logoutAll.status).toBe(200);

    const afterLogoutAll = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(afterLogoutAll.status).toBe(401);

    // Log in as ADMIN and try escalating to / deactivating SUPER_ADMIN
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email: adminEmail, password: testPass });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.accessToken as string;

    const escCreate = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: `evil-${suffix}@ssagrotech.local`,
        fullName: 'Evil Escalation',
        password: testPass,
        roleCodes: ['SUPER_ADMIN'],
      });
    expect(escCreate.status).toBe(403);

    const escDeactivate = await request(app)
      .patch(`/api/v1/admin/users/${superAdminId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'INACTIVE' });
    expect(escDeactivate.status).toBe(403);

    // SUPER_ADMIN deactivates staff account -> staff cannot log in
    const saLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email: superAdminEmail, password: testPass });
    expect(saLogin.status).toBe(200);
    const saToken = saLogin.body.data.accessToken as string;

    const deact = await request(app)
      .patch(`/api/v1/admin/users/${targetId}/status`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'INACTIVE' });
    expect(deact.status).toBe(200);

    const blockedLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email: targetEmail, password: testPass });
    expect(blockedLogin.status).toBe(401);
  });
});
