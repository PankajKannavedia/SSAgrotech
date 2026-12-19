import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_NAME: z.string().default('SSAgrotech'),
  ORG_NAME: z.string().default('Sawariya Seth Agrotech'),
  DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:5173'),
  COOKIE_DOMAIN: z.string().optional().default(''),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('strict'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().max(30).default(7),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().max(120).default(30),
  MAX_FAILED_LOGIN_ATTEMPTS: z.coerce.number().int().positive().max(20).default(5),
  LOCKOUT_DURATION_MINUTES: z.coerce.number().int().positive().max(1440).default(15),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX_GENERAL: z.coerce.number().int().positive().default(120),
  RATE_LIMIT_MAX_AUTH: z.coerce.number().int().positive().default(15),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const value = parsed.data;
  if (value.NODE_ENV === 'production' && !value.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE must be true in production.');
  }
  cachedEnv = value;
  return cachedEnv;
}

export function getAllowedOrigins(env: AppEnv = getEnv()): string[] {
  return env.CORS_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}
