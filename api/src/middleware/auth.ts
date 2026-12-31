/**
 * Authentication Middleware
 * JWT-based authentication using HttpOnly cookies
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { verifyAccessToken, refreshAccessToken } from '../services/oidc';
import {
  ACCESS_TOKEN_COOKIE,
  CSRF_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  setTokenCookies,
} from '../services/session';
import { TokenUser } from '../types';

declare module 'express-serve-static-core' {
  interface Request {
    user?: TokenUser;
  }
}

/**
 * Public routes that don't require authentication
 */
const PUBLIC_ROUTES = [
  '/health',
  '/auth/login',
  '/auth/change-password',
  '/auth/oidc',
  '/auth/oidc/callback',
  '/auth/oidc/status',
];

function isPublicRoute(path: string): boolean {
  return PUBLIC_ROUTES.some(route => path === route || path.startsWith(route + '/'));
}

/**
 * Main authentication middleware
 * Validates JWT from cookie and attaches user to request
 */
export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (isPublicRoute(req.path)) {
    return next();
  }

  const accessToken = req.cookies?.[ACCESS_TOKEN_COOKIE];
  const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];

  if (!accessToken && !refreshToken) {
    return next(new AppError('認証が必要です', 401));
  }

  // 1. Validate access_token
  if (accessToken) {
    try {
      req.user = await verifyAccessToken(accessToken);
      return next();
    } catch {
      // access_token invalid/expired, try refresh
    }
  }

  // 2. Try refresh
  if (refreshToken) {
    try {
      const tokens = await refreshAccessToken(refreshToken);
      if (tokens) {
        setTokenCookies(res, tokens);
        req.user = await verifyAccessToken(tokens.accessToken);
        return next();
      }
    } catch (error) {
      console.error('Token refresh failed:', error);
    }
  }

  return next(new AppError('セッションが無効または期限切れです', 401));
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
