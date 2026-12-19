import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { getEnv } from '../config/env';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  orgId: string;
  tv: number;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  const env = getEnv();
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: env.JWT_ACCESS_TTL as SignOptions['expiresIn'],
    issuer: env.APP_NAME,
    audience: `${env.APP_NAME}-api`,
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const env = getEnv();
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    algorithms: ['HS256'],
    issuer: env.APP_NAME,
    audience: `${env.APP_NAME}-api`,
  });

  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.sid !== 'string' ||
    typeof decoded.orgId !== 'string' ||
    typeof decoded.tv !== 'number'
  ) {
    throw new Error('Malformed token payload');
  }

  return {
    sub: decoded.sub,
    sid: decoded.sid,
    orgId: decoded.orgId,
    tv: decoded.tv,
  };
}

export function generateOpaqueToken(bytes = 48): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateFamilyId(): string {
  return crypto.randomUUID();
}
