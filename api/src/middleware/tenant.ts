/**
 * Tenant Middleware
 * Decides which tenant a request belongs to. Must run after authMiddleware.
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { Membership } from '../types';

declare module 'express-serve-static-core' {
  interface Request {
    tenant?: Membership;
  }
}

/**
 * The page names its tenant in the X-Tenant-Id header. It is not kept in a cookie or the
 * session: those are shared by all tabs, so switching in one tab would make another tab
 * store orders in the wrong tenant.
 */
export function tenantMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const memberships = req.user?.memberships ?? [];
  const requested = req.get('x-tenant-id');
  const tenant =
    requested === undefined ? memberships[0] : memberships.find(m => String(m.id) === requested);

  if (!tenant) {
    throw new AppError('この店舗のメンバーではありません', 403);
  }
  if (tenant.status !== 'active') {
    throw new AppError('この店舗は利用停止中です', 403);
  }
  req.tenant = tenant;
  next();
}

/** Tenant of the request. Throws when tenantMiddleware is not mounted on the route */
export function requireTenant(req: Request): Membership {
  if (!req.tenant) {
    throw new Error('tenantMiddleware is not mounted on this route');
  }
  return req.tenant;
}

/** Let only administrators of the tenant through */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (requireTenant(req).role !== 'admin') {
    throw new AppError('管理者だけが利用できます', 403);
  }
  next();
}

/** Refuse to store encrypted data before the store key is registered */
export function storeKeyMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (!requireTenant(req).key_id) {
    throw new AppError('店舗キーが設定されていません', 409);
  }
  next();
}
