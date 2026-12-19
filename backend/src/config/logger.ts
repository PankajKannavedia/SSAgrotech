import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.currentPassword',
      '*.newPassword',
      '*.refreshToken',
      '*.accessToken',
      '*.resetToken',
      '*.accountNumber',
      '*.accountNumberEnc',
      '*.mfaSecret',
    ],
    censor: '[REDACTED]',
  },
});
