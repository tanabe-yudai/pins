/**
 * Setup shared by all pages that require authentication
 */
import * as api from './api';
import { auth } from './auth';
import { requireAuth } from './authGuard';
import { initSiteTitle } from './config';
import { html } from './html';
import { icon, renderIcons } from './icons';
import { requireStoreKey, takeLinkParams } from './keyGate';
import { loadPlugins, plugins, type UseCase, type WebCore } from './plugin';
import { setSanitizedContent } from './sanitize';
import { initTheme, toggleTheme } from './theme';
import { toast } from './toast';
import { getUseCase, setUseCase } from './useCase';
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

/** Show the title and the links of the use case */
function showUseCase(title: string | ((useCase: UseCase) => string)): void {
  const useCase = getUseCase();
  if (typeof title === 'function') initSiteTitle(title(useCase));

  getElementById('listLink').textContent = `${useCase.words.item}一覧`;
  const links = (useCase.links ?? []).map(({ href, label, icon: name = 'mapPin' }) => {
    const link = document.createElement('a');
    link.href = href;
    setSanitizedContent(link, html`${icon(name)}${label}`);
    if (window.location.pathname.endsWith(`/${href}`)) link.className = 'active';
    return link;
  });
  getElementById('membersLink').before(...links);
}

/**
 * Initialize theme, title, plugins, use case and navbar, and unlock the store key.
 * @param title - Title, or how to get it from the use case
 * Rejects after redirecting to the login page if the user is not authenticated.
 */
export async function initPage(
  title: string | ((useCase: UseCase) => string),
  { needsStoreKey = true, needsStore = true }: PageOptions = {}
): Promise<WebCore> {
  initTheme();
  renderIcons();
  initSiteTitle(typeof title === 'string' ? title : '');
  getElementById('themeToggle').addEventListener('click', toggleTheme);

  const user = await requireAuth();
  getElementById('userDisplay').textContent = user.name || user.email;
  getElementById('logoutBtn').addEventListener('click', async () => {
    await auth.logout();
    window.location.href = '/login.html';
  });

  const core = { user, request: api.request, toast, linkParams: takeLinkParams(), html };
  await loadPlugins().catch(showFatalError);
  for (const plugin of plugins) await plugin.init?.(core);

  if (needsStore) {
    const store = await api.getStore().catch(showFatalError);
    try {
      setUseCase(store.use_case);
    } catch (error) {
      showFatalError(error as Error);
    }
    showUseCase(title);
    getElementById('membersLink').hidden = store.role !== 'admin';
    if (needsStoreKey) await requireStoreKey(store, core.linkParams.get('key'));
  }
  return core;
}
