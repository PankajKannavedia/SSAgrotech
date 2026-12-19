import crypto from 'node:crypto';
import { getEnv } from '../config/env';

const ALGORITHM = 'aes-256-gcm';

function deriveKey(): Buffer {
  const dedicated = process.env.BANK_ENCRYPTION_KEY?.trim();
  if (dedicated && /^[0-9a-fA-F]{64}$/.test(dedicated)) {
    return Buffer.from(dedicated, 'hex');
  }
  const env = getEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('BANK_ENCRYPTION_KEY (64 hex chars) is required in production.');
  }
  // Domain-separated key derivation strictly for local development/test.
  return crypto
    .createHash('sha256')
    .update(`ssagrotech-bank-v1:${env.JWT_ACCESS_SECRET}`)
    .digest();
}

export function encryptSensitiveValue(plaintext: string): string {
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitiveValue(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload format.');
  }
  const [ivHex, tagHex, dataHex] = parts as [string, string, string];
  const key = deriveKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskAccountNumber(accountNumber: string): string {
  const trimmed = accountNumber.trim();
  if (trimmed.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, trimmed.length - 4))}${trimmed.slice(-4)}`;
}
