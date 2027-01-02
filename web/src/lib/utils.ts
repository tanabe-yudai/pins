/**
 * Utility functions
 */

/**
 * Format date string to Japanese locale, without the seconds
 * @param dateString - ISO date string
 */
export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return '-';
  return new Date(dateString).toLocaleString('ja-JP', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Format the time of day, such as 9:05
 * @param time - Epoch milliseconds
 */
export function formatTime(time: number): string {
  return new Date(time).toLocaleTimeString('ja-JP', { hour: 'numeric', minute: '2-digit' });
}

/**
 * Format a number of minutes, such as 1 時間 5 分
 */
export function formatMinutes(minutes: number): string {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  return hours ? `${hours} 時間 ${rounded % 60} 分` : `${rounded} 分`;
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
