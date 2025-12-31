/**
 * Loading State Utilities
 * Skeleton screens, spinners, and loading overlays
 */

import { setSanitizedContent } from './sanitize';

/**
 * Show skeleton loading placeholder
 * @param container - Container element
 * @param type - Type of skeleton (text, card, map)
 * @param count - Number of skeleton items (for text/card)
 */
export function showSkeleton(
  container: HTMLElement,
  type: 'text' | 'card' | 'map',
  count: number = 1
): void {
  container.textContent = '';

  if (type === 'map') {
    const skeleton = document.createElement('div');
    skeleton.className = 'skeleton skeleton-map';
    container.appendChild(skeleton);
    return;
  }

  for (let i = 0; i < count; i++) {
    const skeleton = document.createElement('div');
    skeleton.className = `skeleton skeleton-${type}`;

    if (type === 'text') {
      // Add multiple lines for text skeleton
      for (let j = 0; j < 3; j++) {
        const line = document.createElement('div');
        line.className = 'skeleton-text';
        skeleton.appendChild(line);
      }
    }

    container.appendChild(skeleton);
  }
}

/**
 * Hide skeleton and show content
 * @param container - Container element
 * @param content - Content to display (HTML string or HTMLElement)
 */
export function hideSkeleton(container: HTMLElement, content: string | HTMLElement): void {
  if (typeof content === 'string') {
    setSanitizedContent(container, content);
  } else {
    container.textContent = '';
    container.appendChild(content);
  }
}

/**
 * Show loading spinner on a button
 * @param button - Button element
 * @returns Original button content (for restoration)
 */
export function showButtonSpinner(button: HTMLButtonElement): string {
  const originalContent = button.innerHTML;
  button.classList.add('btn-loading');
  button.disabled = true;
  return originalContent;
}

/**
 * Hide loading spinner on a button
 * @param button - Button element
 * @param originalContent - Original button content to restore
 */
export function hideButtonSpinner(button: HTMLButtonElement, originalContent: string): void {
  button.classList.remove('btn-loading');
  button.disabled = false;
  setSanitizedContent(button, originalContent);
}

/**
 * Show full-screen loading overlay
 * @param message - Optional loading message
 * @returns Overlay element (for later removal)
 */
export function showOverlay(message: string = '読み込み中...'): HTMLDivElement {
  const overlay = document.createElement('div');
  overlay.className = 'overlay-spinner';

  const spinner = document.createElement('div');
  spinner.className = 'spinner spinner-lg';
  overlay.appendChild(spinner);

  if (message) {
    const messageEl = document.createElement('div');
    messageEl.className = 'overlay-spinner-message';
    messageEl.textContent = message;
    overlay.appendChild(messageEl);
  }

  document.body.appendChild(overlay);
  return overlay;
}

/**
 * Hide loading overlay
 * @param overlay - Overlay element to remove
 */
export function hideOverlay(overlay: HTMLDivElement): void {
  overlay.classList.add('animate-fade-out');

  setTimeout(() => {
    overlay.remove();
  }, 200);
}

/**
 * Show inline spinner
 * @param container - Container element
 * @param size - Spinner size (sm, md, lg)
 */
export function showSpinner(container: HTMLElement, size: 'sm' | 'md' | 'lg' = 'md'): void {
  container.textContent = '';
  const spinner = document.createElement('div');
  spinner.className = `spinner ${size !== 'md' ? `spinner-${size}` : ''}`;
  container.appendChild(spinner);
}

/**
 * Async wrapper that shows loading state
 * @param button - Button to show loading state on
 * @param asyncFn - Async function to execute
 */
export async function withButtonLoading<T>(
  button: HTMLButtonElement,
  asyncFn: () => Promise<T>
): Promise<T> {
  const originalContent = showButtonSpinner(button);

  try {
    return await asyncFn();
  } finally {
    hideButtonSpinner(button, originalContent);
  }
}

/**
 * Async wrapper that shows overlay
 * @param asyncFn - Async function to execute
 * @param message - Optional loading message
 */
export async function withOverlay<T>(
  asyncFn: () => Promise<T>,
  message?: string
): Promise<T> {
  const overlay = showOverlay(message);

  try {
    return await asyncFn();
  } finally {
    hideOverlay(overlay);
  }
}
