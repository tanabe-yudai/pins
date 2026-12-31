/**
 * Extension points for plugins (see also api/src/plugin.ts).
 *
 * "pluginScript" in /config.json names ES modules of the same origin, separated by commas,
 * whose default export is a WebPlugin. A plugin gets what it needs from the app as an
 * argument, so it only has to import types from here.
 */
import type { request } from './api';
import type { User } from './auth';
import { getRuntimeConfig } from './config';
import type { toast } from './toast';

/** What the app offers to a plugin */
export interface WebCore {
  user: User;
  request: typeof request;
  toast: typeof toast;
  /** Parameters after the # of a member link */
  linkParams: URLSearchParams;
}

export interface WebPlugin {
  /** Runs on every page after login, before anything about the store is loaded */
  init?(core: WebCore): Promise<void> | void;
  /** Added to every API request */
  requestHeaders?(): Record<string, string>;
  /** Added to the link that invites members to the store */
  memberLinkParams?(): Record<string, string>;
  /** Content of plugin.html */
  page?: { title: string; render(container: HTMLElement, core: WebCore): Promise<void> | void };
}

/** All plugins. Where only one can apply, the first that provides it does */
export const plugins: WebPlugin[] = [];

/** Load the plugins. Rejects if one cannot be loaded: the app needs it then */
export async function loadPlugins(): Promise<void> {
  const { pluginScript } = await getRuntimeConfig();
  const scripts = (pluginScript ?? '').split(',').filter(Boolean);
  const modules = await Promise.all(scripts.map(script => import(/* @vite-ignore */ script)));
  plugins.push(...modules.map(module => module.default));
}

/** Headers that the plugins add to every API request */
export function pluginRequestHeaders(): Record<string, string> {
  return Object.assign({}, ...plugins.map(plugin => plugin.requestHeaders?.()));
}

/** What the plugins add to the link that invites members to the store */
export function pluginLinkParams(): Record<string, string> {
  return Object.assign({}, ...plugins.map(plugin => plugin.memberLinkParams?.()));
}
