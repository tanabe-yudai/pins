/**
 * Store Middleware
 * Finds out what the user may do in the store. Must run after authMiddleware.
 */
import { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from './errorHandler';
import { plugins } from '../plugin';
import { findKeyId } from '../repositories/store';
import { getRole } from '../services/access';
import { Role } from '../types';
import { asyncHandler } from '../utils/asyncHandler';

declare module 'express-serve-static-core' {
  interface Request {
    role?: Role;
  }
}

/** Looks up the role each time, so that it takes effect at once when someone loses access */
const roleMiddleware = asyncHandler(async (req, _res, next) => {
  const role = req.user && (await getRole(req.user));
  if (!role) {
    throw new AppError('この店舗のメンバーではありません', 403);
  }
  req.role = role;
  next();
});

/** For all routes that work with the store */
export const storeMiddleware: RequestHandler[] = [
  ...plugins.flatMap(plugin => plugin.storeMiddleware ?? []),
  roleMiddleware,
];

/** Let only administrators through */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.role !== 'admin') {
    throw new AppError('管理者だけが利用できます', 403);
  }
  next();
}

/** Refuse to store encrypted data before the store key is registered */
export const requireStoreKey = asyncHandler(async (_req, _res, next) => {
  if (!(await findKeyId())) {
    throw new AppError('店舗キーが設定されていません', 409);
  }
  next();
});
