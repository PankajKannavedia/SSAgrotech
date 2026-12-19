import { describe, expect, it, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { resetEnvCacheForTests } from '../src/config/env';

let app: ReturnType<typeof createApp>;

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/ssagrotech_test';
  process.env.JWT_ACCESS_SECRET = 'test_only_secret_value_with_at_least_48_characters_long_12345';
  process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:5173';
  process.env.COOKIE_SECURE = 'false';
  resetEnvCacheForTests();
  app = createApp();
});

describe('API security boundaries', () => {
  it('blocks unauthenticated access to protected admin routes', async () => {
    const res = await request(app).get('/api/v1/admin/users');
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
    expect(res.body.error.code).toBe('TOKEN_MISSING');
  });

  it('blocks unauthenticated access to /auth/me', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('rejects login without anti-CSRF header', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@example.com', password: 'SomePassword123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_HEADER_MISSING');
  });

  it('rejects login from disallowed CORS origin', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example.com')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email: 'user@example.com', password: 'SomePassword123' });
    expect(res.status).toBe(403);
  });

  it('rejects mass-assignment / unexpected fields on login', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email: 'user@example.com', password: 'SomePassword123', role: 'SUPER_ADMIN' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('sets Helmet security headers and hides x-powered-by', async () => {
    const res = await request(app).get('/api/v1/nonexistent');
    expect(res.status).toBe(404);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toBeDefined();
  });
});
