/**
 * Store Middleware
 * Finds out what the user may do in the store. Must run after authMiddleware.
 */
import { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from './errorHandler';
import { getUseCase, plugins, UseCase } from '../plugin';
import { findStore, Store } from '../repositories/store';
import { getRole } from '../services/access';
import { Role } from '../types';
import { asyncHandler } from '../utils/asyncHandler';

declare module 'express-serve-static-core' {
  interface Request {
    role?: Role;
    store?: Store;
    /** What the pins of the store are for */
    useCase?: UseCase;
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

/** Loads the settings of the store */
const loadStore = asyncHandler(async (req, _res, next) => {
  req.store = await findStore();
  req.useCase = getUseCase(req.store.use_case);
  if (!req.useCase) {
    throw new Error(`No plugin provides the use case "${req.store.use_case}"`);
  }
  next();
});

/** For all routes that work with the store */
export const storeMiddleware: RequestHandler[] = [
  ...plugins.flatMap(plugin => plugin.storeMiddleware ?? []),
  roleMiddleware,
  loadStore,
];

/** Let only administrators through */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.role !== 'admin') {
    throw new AppError('管理者だけが利用できます', 403);
  }
  next();
}

/** Refuse to store encrypted data before the store key is registered */
export function requireStoreKey(req: Request, _res: Response, next: NextFunction): void {
  if (!req.store?.key_id) {
    throw new AppError('店舗キーが設定されていません', 409);
  }
  next();
}
