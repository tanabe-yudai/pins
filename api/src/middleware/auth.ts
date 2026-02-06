/**
 * Authentication Middleware - Multi-tenant
 * JWT-based authentication using HttpOnly cookies
 * Verifies tokens against tenant-specific Keycloak realm
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { verifyAccessToken, refreshAccessToken } from '../services/oidc';
import { TokenUser } from '../types';

export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';
export const CSRF_TOKEN_COOKIE = 'csrf_token';

// Extend Express Request type to include user
declare global {
  namespace Express {
    interface Request {
      user?: TokenUser;
    }
  }
}

/**
 * Public routes that don't require authentication
 */
const PUBLIC_ROUTES = [
  '/health',
  '/auth/login',
  '/auth/register',
  '/auth/change-password',
  '/auth/oidc',
  '/auth/oidc/callback',
  '/auth/oidc/status',
  '/auth/tenant',
  '/keys/recover',
];

function isPublicRoute(path: string): boolean {
  return PUBLIC_ROUTES.some(route => path === route || path.startsWith(route + '/'));
}

/**
 * Set JWT tokens as HttpOnly cookies
 */
export function setTokenCookies(res: Response, accessToken: string, refreshToken: string): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const cookieBase = {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax' as const,
    path: '/',
  };

  res.cookie(ACCESS_TOKEN_COOKIE, accessToken, {
    ...cookieBase,
    maxAge: 30 * 60 * 1000, // 30 minutes
  });

  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    ...cookieBase,
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
}

/**
 * Main authentication middleware
 * Validates JWT from cookie against tenant's Keycloak realm
 */
export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (isPublicRoute(req.path)) {
    return next();
  }

  // Admin routes use separate auth
  if (req.path.startsWith('/admin')) {
    return next();
  }

  const accessToken = req.cookies?.[ACCESS_TOKEN_COOKIE];
  const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];

  if (!accessToken && !refreshToken) {
    return next(new AppError('認証が必要です', 401));
  }

  // Get tenant's Keycloak realm (if available)
  const realm = req.tenant?.keycloak_realm;

  // 1. Validate access_token
  if (accessToken) {
    try {
      const payload = await verifyAccessToken(accessToken, realm);
      req.user = {
        sub: payload.sub as string,
        email: payload.email as string,
        name: payload.name as string | undefined,
      };
      return next();
    } catch {
      // access_token invalid/expired, try refresh
    }
  }

  // 2. Try refresh
  if (refreshToken) {
    try {
      const result = await refreshAccessToken(refreshToken, realm);
      if (result) {
        setTokenCookies(res, result.accessToken, result.refreshToken);

        const payload = await verifyAccessToken(result.accessToken, realm);
        req.user = {
          sub: payload.sub as string,
          email: payload.email as string,
          name: payload.name as string | undefined,
        };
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

  // Admin routes use Bearer token auth, no CSRF needed
  if (req.path.startsWith('/admin')) {
    return next();
  }

  const csrfCookie = req.cookies?.[CSRF_TOKEN_COOKIE];
  const csrfHeader = req.headers['x-csrf-token'];

  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    return next(new AppError('無効なCSRFトークンです', 403));
  }

  next();
}

export default authMiddleware;
