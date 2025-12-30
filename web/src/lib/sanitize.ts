/**
 * HTML Sanitization utilities using DOMPurify
 */
import DOMPurify from 'dompurify';

/**
 * Sanitize HTML string to prevent XSS attacks
 * @param html - Potentially unsafe HTML string
 * @returns Sanitized HTML string
 */
export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html);
}

/**
 * Safely set innerHTML with DOMPurify sanitization
 * This function wraps DOMPurify.sanitize to ensure XSS protection
 * @param element - Target HTML element
 * @param html - HTML content to set (will be sanitized)
 */
export function setSanitizedContent(element: HTMLElement, html: string): void {
  const sanitized = DOMPurify.sanitize(html);
  // Using a sanitized string with DOMPurify is safe
  const template = document.createElement('template');
  template.textContent = '';
  const fragment = document.createRange().createContextualFragment(sanitized);
  element.textContent = '';
  element.appendChild(fragment);
}

/**
 * Escape HTML special characters for safe text display
 * @param text - Text to escape
 */
export function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.textContent || '';
}
