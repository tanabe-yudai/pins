/**
 * Extension points for plugins, which can turn this single-store app into something else,
 * for example a service with many stores. The app itself knows nothing about such features.
 *
 * PLUGIN_PATH names modules, separated by commas, whose default export is a PluginFactory.
 * A plugin gets what it needs from the app as an argument, so it only has to import types
 * from here.
 */
import { RequestHandler, Router } from 'express';
import db, { runInSchema, withTransaction } from './config/database';
import { env } from './config/env';
import { AppError } from './middleware/errorHandler';
import delivery from './plugins/delivery';
import nominatim from './plugins/nominatim';
import visits from './plugins/visits';
import { createInvitation } from './repositories/invitations';
import { User } from './types';
import { asyncHandler } from './utils/asyncHandler';

const core = {
  db,
  withTransaction,
  runInSchema,
  createInvitation,
  AppError,
  asyncHandler,
};

/** What the app offers to a plugin */
export type Core = typeof core;

/** What the pins of a store are for, such as deliveries */
export interface UseCase {
  /** Stored in the database, so it must never change */
  id: string;
  /** Statuses that a pin can have. New pins get the first one */
  statuses: readonly string[];
  /**
   * Statuses whose history entries can be corrected and deleted, because they are records
   * that people type in. By default none, so that the history is a reliable log
   */
  editableStatuses?: readonly string[];
}

export interface Plugin {
  /** Each store has one of these. The pages need its counterpart (see web/src/lib/plugin.ts) */
  useCases?: UseCase[];

  /**
   * Routes under /api for logged-in users. They do not belong to a store.
   * POST /geocode replaces the one that comes with the app.
   */
  routes?: Router;

  /**
   * Runs before every route that works with a store. To choose the store, call next
   * inside runInSchema().
   */
  storeMiddleware?: RequestHandler;

  /**
   * Decides whether someone may log in. joinStore() is what the app does without a plugin:
   * it accepts the user's invitation to the current store, and resolves to whether they
   * are a member. Runs in a transaction, which is rolled back when the login is refused.
   */
  admitLogin?: (user: User, joinStore: () => Promise<boolean>) => Promise<boolean>;
}

export type PluginFactory = (core: Core) => Plugin;

function loadPlugin(path: string): PluginFactory {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require(path) as { default: PluginFactory }).default;
}

/**
 * All plugins. Where only one can apply, the first that provides it does.
 * Those that come with the app are last, so that others can replace them.
 * A plugin that fails to load stops the server.
 */
export const plugins: Plugin[] = [
  ...env.pluginPaths.map(loadPlugin),
  delivery,
  visits,
  nominatim,
].map(create => create(core));

/** Get a use case by its ID */
export const getUseCase = (id: string): UseCase | undefined =>
  plugins.flatMap(plugin => plugin.useCases ?? []).find(useCase => useCase.id === id);
