/**
 * HTML Sanitization utilities using DOMPurify
 */
import DOMPurify from 'dompurify';

/**
 * Safely set innerHTML with DOMPurify sanitization
 * This function wraps DOMPurify.sanitize to ensure XSS protection
 * @param element - Target HTML element
 * @param html - HTML content to set (will be sanitized)
 */
export function setSanitizedContent(element: HTMLElement, html: string): void {
  // Newer DOMPurify returns null when it cannot sanitize; show nothing then
  element.replaceChildren(DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true }) ?? '');
}
