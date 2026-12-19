import { describe, expect, it, beforeAll } from 'vitest';
import { hashPassword, verifyPassword } from '../src/utils/password';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  signAccessToken,
  verifyAccessToken,
} from '../src/utils/tokens';
import { resolveEffectivePermissions } from '../src/utils/permissions';
import { resetEnvCacheForTests } from '../src/config/env';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/ssagrotech_test';
  process.env.JWT_ACCESS_SECRET = 'test_only_secret_value_with_at_least_48_characters_long_12345';
  process.env.COOKIE_SECURE = 'false';
  resetEnvCacheForTests();
});

describe('Security primitives', () => {
  it('hashes and verifies passwords with Argon2id', async () => {
    const hash = await hashPassword('StrongPass!2026');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'StrongPass!2026')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPass!2026')).toBe(false);
  });

  it('signs and verifies short-lived JWT access tokens', () => {
    const token = signAccessToken({ sub: 'u1', sid: 's1', orgId: 'o1', tv: 2 });
    const verified = verifyAccessToken(token);
    expect(verified).toEqual({ sub: 'u1', sid: 's1', orgId: 'o1', tv: 2 });
  });

  it('hashes opaque refresh/reset tokens deterministically with SHA-256', () => {
    const raw = generateOpaqueToken(32);
    expect(raw.length).toBeGreaterThanOrEqual(40);
    expect(hashOpaqueToken(raw)).not.toBe(raw);
    expect(hashOpaqueToken(raw)).toHaveLength(64);
    expect(hashOpaqueToken(raw)).toBe(hashOpaqueToken(raw));
  });

  it('applies DENY and ALLOW permission overrides correctly', () => {
    const perms = resolveEffectivePermissions(
      ['purchases.view', 'purchases.create', 'sales.view'],
      [
        { code: 'purchases.create', effect: 'DENY' },
        { code: 'reports.view', effect: 'ALLOW' },
      ]
    );
    expect(perms).toEqual(['purchases.view', 'reports.view', 'sales.view']);
  });
});
