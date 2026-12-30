/**
 * Setup shared by all pages that require authentication
 */
import { auth } from './auth';
import { requireAuth } from './authGuard';
import { initSiteTitle } from './config';
import { requireStoreKey } from './keyGate';
import { initTheme, toggleTheme } from './theme';
import { getElementById } from './utils';

/**
 * Initialize theme, title and navbar, and unlock the store key.
 * Rejects after redirecting to the login page if the user is not authenticated.
 */
export async function initPage(title: string): Promise<void> {
  initTheme();
  initSiteTitle(title);
  getElementById('themeToggle').addEventListener('click', toggleTheme);

  const user = await requireAuth();
  getElementById('userDisplay').textContent = user.name || user.email;
  getElementById('logoutBtn').addEventListener('click', async () => {
    await auth.logout();
    window.location.href = '/login.html';
  });

  await requireStoreKey();
}
