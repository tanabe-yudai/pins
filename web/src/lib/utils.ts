/**
 * Utility functions
 */

/**
 * Open Google Maps navigation to an address in a new tab
 * @param address - Address string
 */
export function openNavigation(address: string): void {
  window.open(
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`,
    '_blank'
  );
}

/**
 * Format date string to Japanese locale
 * @param dateString - ISO date string
 */
export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return '-';
  return new Date(dateString).toLocaleString('ja-JP');
}

/**
 * Format currency to Japanese Yen
 * @param amount - Amount in Yen
 */
export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '-';
  return `¥${Number(amount).toLocaleString()}`;
}

/**
 * Get element by ID with type assertion
 * @param id - Element ID
 * @throws Error if element not found
 */
export function getElementById<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Element with id "${id}" not found`);
  }
  return element as T;
}

/**
 * Replace the content of a container with an empty state message
 */
export function showEmptyState(container: HTMLElement, message: string): void {
  const emptyDiv = document.createElement('div');
  emptyDiv.className = 'empty-state';
  emptyDiv.textContent = message;
  container.replaceChildren(emptyDiv);
}
