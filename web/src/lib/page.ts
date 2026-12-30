/**
 * Setup shared by all pages that require authentication
 */
import { auth } from './auth';
import { requireAuth } from './authGuard';
import { initSiteTitle } from './config';
import { requireStoreKey, takeMemberLink } from './keyGate';
import { getTenant, initTenant, switchTenant } from './tenant';
import { initTheme, toggleTheme } from './theme';
import { getElementById } from './utils';
import type { TenantMembership } from '../types';

interface PageOptions {
  /** Whether the page shows or stores orders. Default: true */
  needsStoreKey?: boolean;
}

/**
 * Initialize theme, title and navbar, and unlock the store key.
 * Rejects after redirecting to the login page if the user is not authenticated.
 */
export async function initPage(
  title: string,
  { needsStoreKey = true }: PageOptions = {}
): Promise<void> {
  initTheme();
  initSiteTitle(title);
  getElementById('themeToggle').addEventListener('click', toggleTheme);

  const user = await requireAuth();
  const link = takeMemberLink();
  initTenant(user.tenants, link.tenantId);

  getElementById('userDisplay').textContent = user.name || user.email;
  getElementById('membersLink').hidden = getTenant()?.role !== 'admin';
  getElementById('tenantsLink').hidden = !user.is_operator;
  initTenantSelect(user.tenants);
  getElementById('logoutBtn').addEventListener('click', async () => {
    await auth.logout();
    window.location.href = '/login.html';
  });

  if (needsStoreKey) await requireStoreKey(link.code);
}

/**
 * Let the user switch stores if they belong to several
 */
function initTenantSelect(tenants: TenantMembership[]): void {
  const select = getElementById<HTMLSelectElement>('tenantSelect');
  select.hidden = tenants.length < 2;
  select.replaceChildren(...tenants.map(({ id, name }) => new Option(name, String(id))));
  select.value = String(getTenant()?.id);
  select.addEventListener('change', () => switchTenant(select.value));
}
