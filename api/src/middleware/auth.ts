/**
 * Authentication Middleware
 * Session-based authentication using an HttpOnly cookie
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { CSRF_TOKEN_COOKIE, SESSION_COOKIE, getSessionUser } from '../services/session';
import { CurrentUser } from '../types';
import { asyncHandler } from '../utils/asyncHandler';

declare module 'express-serve-static-core' {
  interface Request {
    user?: CurrentUser;
  }
}

/**
 * Public routes that don't require authentication
 */
const PUBLIC_ROUTES = ['/health', '/auth/oidc', '/auth/oidc/callback', '/auth/oidc/status'];

function isPublicRoute(path: string): boolean {
  return PUBLIC_ROUTES.some(route => path === route || path.startsWith(route + '/'));
}

/**
 * Looks up the session from the cookie and attaches its user to the request.
 * Rejects nothing, so that the rate limit also counts requests without a valid session.
 */
export const sessionMiddleware = asyncHandler(async (req, _res, next) => {
  const sessionId = req.cookies?.[SESSION_COOKIE];
  if (sessionId && !isPublicRoute(req.path)) {
    req.user = (await getSessionUser(sessionId)) ?? undefined;
  }
  next();
});

/**
 * Let only logged-in users through, except on public routes
 */
export function authMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.user || isPublicRoute(req.path)) return next();

  const hasSession = Boolean(req.cookies?.[SESSION_COOKIE]);
  next(new AppError(hasSession ? 'セッションが無効または期限切れです' : '認証が必要です', 401));
}

/**
 * Let only administrators through
 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'admin') {
    return next(new AppError('管理者だけが利用できます', 403));
  }
  next();
}

/**
 * CSRF protection middleware (double-submit cookie pattern)
 */
export function csrfMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || isPublicRoute(req.path)) {
    return next();
  }

  const csrfCookie = req.cookies?.[CSRF_TOKEN_COOKIE];
  const csrfHeader = req.headers['x-csrf-token'];

  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    return next(new AppError('無効なCSRFトークンです', 403));
  }

  next();
}
