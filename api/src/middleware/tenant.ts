/**
 * Tenant Middleware
 * Decides which tenant a request belongs to. Must run after authMiddleware.
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { findTenantBySlug } from '../repositories/tenants';

declare module 'express-serve-static-core' {
  interface Request {
    tenantId?: number;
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
    req.tenantId = tenant.id;
    next();
  } catch (error) {
    next(error);
  }
}

/** Tenant of the request. Throws when tenantMiddleware is not mounted on the route */
export function requireTenantId(req: Request): number {
  if (req.tenantId === undefined) {
    throw new Error('tenantMiddleware is not mounted on this route');
  }
  return req.tenantId;
}
