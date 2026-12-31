/**
 * Setup shared by all pages that require authentication
 */
import * as api from './api';
import { auth } from './auth';
import { requireAuth } from './authGuard';
import { initSiteTitle } from './config';
import { requireStoreKey, takeLinkParams } from './keyGate';
import { loadPlugins, plugins, type WebCore } from './plugin';
import { initTheme, toggleTheme } from './theme';
import { toast } from './toast';
import { getElementById } from './utils';

interface PageOptions {
  /** Whether the page shows or stores orders. Default: true */
  needsStoreKey?: boolean;
  /** Whether the page works with the store at all. Default: true */
  needsStore?: boolean;
}

/** Show an error that the page cannot recover from */
function showFatalError(error: Error): never {
  toast.error(error.message, 0);
  throw error;
}

/**
 * Initialize theme, title, plugins and navbar, and unlock the store key.
 * Rejects after redirecting to the login page if the user is not authenticated.
 */
export async function initPage(
  title: string,
  { needsStoreKey = true, needsStore = true }: PageOptions = {}
): Promise<WebCore> {
  initTheme();
  initSiteTitle(title);
  getElementById('themeToggle').addEventListener('click', toggleTheme);

  const user = await requireAuth();
  getElementById('userDisplay').textContent = user.name || user.email;
  getElementById('logoutBtn').addEventListener('click', async () => {
    await auth.logout();
    window.location.href = '/login.html';
  });

  const core = { user, request: api.request, toast, linkParams: takeLinkParams() };
  await loadPlugins().catch(showFatalError);
  for (const plugin of plugins) await plugin.init?.(core);

  if (needsStore) {
    const store = await api.getStore().catch(showFatalError);
    getElementById('membersLink').hidden = store.role !== 'admin';
    if (needsStoreKey) await requireStoreKey(store, core.linkParams.get('key'));
  }
  return core;
}
