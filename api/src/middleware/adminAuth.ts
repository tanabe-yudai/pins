/**
 * SaaS Admin Authentication Middleware
 * Bearer token authentication for tenant management API
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';

const ADMIN_SECRET = process.env.SAAS_ADMIN_SECRET || 'dev-admin-secret';

/**
 * Validate SaaS admin Bearer token
 */
export function adminAuthMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('管理者認証が必要です', 401));
  }

  const token = authHeader.slice(7);

  if (token !== ADMIN_SECRET) {
    return next(new AppError('無効な管理者トークンです', 403));
  }

  next();
}
