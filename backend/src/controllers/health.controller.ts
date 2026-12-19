import type { Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { getEnv } from '../config/env';

export async function healthCheck(_req: Request, res: Response): Promise<void> {
  const env = getEnv();
  let dbStatus: 'connected' | 'unavailable' = 'unavailable';

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = 'connected';
  } catch {
    dbStatus = 'unavailable';
  }

  const healthy = dbStatus === 'connected';
  res.status(healthy ? 200 : 503).json({
    ok: healthy,
    service: env.APP_NAME,
    organization: env.ORG_NAME,
    timestamp: new Date().toISOString(),
    database: dbStatus,
  });
}
