/**
 * The store that this page works in. It stays the same until the page is reloaded,
 * even when another tab switches to another store.
 */
import type { TenantMembership } from '../types';

const STORAGE_KEY = 'pin-deli-tenant';

let current: TenantMembership | null = null;

export function getTenant(): TenantMembership | null {
  return current;
}

/**
 * Choose the store for this page: the requested one, the last one used, or the first one
 */
export function initTenant(tenants: TenantMembership[], requestedId: string | null): void {
  const find = (id: string | null): TenantMembership | undefined =>
    tenants.find(tenant => String(tenant.id) === id);

  current = find(requestedId) ?? find(localStorage.getItem(STORAGE_KEY)) ?? tenants[0] ?? null;
  if (current) localStorage.setItem(STORAGE_KEY, String(current.id));
}

/**
 * Switch to another store. An order in the URL belongs to the old one, so go to the list.
 */
export function switchTenant(id: string): void {
  localStorage.setItem(STORAGE_KEY, id);
  window.location.href = 'orders.html';
}
