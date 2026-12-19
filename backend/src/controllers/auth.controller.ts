import type { Request, Response, NextFunction } from 'express';
import { getEnv } from '../config/env';
import {
  confirmPasswordReset,
  getUserProfile,
  loginUser,
  logoutAllUserSessions,
  logoutSession,
  refreshSession,
  requestPasswordReset,
  type RequestMeta,
} from '../services/auth.service';

const REFRESH_COOKIE_NAME = 'ssagro_rt';

function getMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
    requestId: req.requestId,
  };
}

function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  const env = getEnv();
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    domain: env.COOKIE_DOMAIN || undefined,
    path: '/api/v1/auth',
    expires: expiresAt,
  });
}

function clearRefreshCookie(res: Response): void {
  const env = getEnv();
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    domain: env.COOKIE_DOMAIN || undefined,
    path: '/api/v1/auth',
  });
}

export async function loginHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await loginUser(req.body.email, req.body.password, getMeta(req));
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    res.status(200).json({
      ok: true,
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function refreshHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const result = await refreshSession(cookieToken, getMeta(req));
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    res.status(200).json({
      ok: true,
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
}

export async function logoutHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await logoutSession(cookieToken, req.auth?.userId, getMeta(req));
    clearRefreshCookie(res);
    res.status(200).json({ ok: true, data: { loggedOut: true } });
  } catch (err) {
    next(err);
  }
}

export async function logoutAllHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await logoutAllUserSessions(req.auth!.userId, req.auth!.organizationId, getMeta(req));
    clearRefreshCookie(res);
    res.status(200).json({ ok: true, data: { loggedOutAll: true } });
  } catch (err) {
    next(err);
  }
}

export async function meHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await getUserProfile(req.auth!.userId);
    res.status(200).json({ ok: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function passwordResetRequestHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await requestPasswordReset(req.body.email, getMeta(req));
    res.status(200).json({
      ok: true,
      data: { message: 'If an active account matches that email, reset instructions will be sent.' },
    });
  } catch (err) {
    next(err);
  }
}

export async function passwordResetConfirmHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await confirmPasswordReset(req.body.token, req.body.newPassword, getMeta(req));
    clearRefreshCookie(res);
    res.status(200).json({ ok: true, data: { message: 'Password updated. Please sign in.' } });
  } catch (err) {
    next(err);
  }
}
