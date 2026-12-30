/**
 * Tenant Middleware
 * Decides which tenant a request belongs to. Must run after authMiddleware.
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { findTenantBySlug } from '../repositories/tenants';
import { Tenant } from '../types';

declare module 'express-serve-static-core' {
  interface Request {
    tenant?: Tenant;
  }
}

/** Users have no tenant membership yet, so everyone works in this tenant */
const DEFAULT_TENANT_SLUG = 'default';

export async function tenantMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const tenant = await findTenantBySlug(DEFAULT_TENANT_SLUG);
    if (tenant?.status !== 'active') {
      throw new AppError('利用できるテナントがありません', 403);
    }
    req.tenant = tenant;
    next();
  } catch (error) {
    next(error);
  }
}

/** Refuse to store encrypted data before the store key is registered */
export function storeKeyMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (!requireTenant(req).key_id) {
    throw new AppError('店舗キーが設定されていません', 409);
  }
  next();
}

/** Tenant of the request. Throws when tenantMiddleware is not mounted on the route */
export function requireTenant(req: Request): Tenant {
  if (!req.tenant) {
    throw new Error('tenantMiddleware is not mounted on this route');
  }
  return req.tenant;
}
