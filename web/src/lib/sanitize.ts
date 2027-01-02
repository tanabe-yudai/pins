/**
 * The one way the pages put HTML in the document
 */
import DOMPurify from 'dompurify';
import { markupOf, type SafeHtml } from './html';

/**
 * Replace the content of an element with HTML from an html`` template. DOMPurify removes
 * scripts as well, in case a value got into the markup some other way.
 */
export function setSanitizedContent(element: HTMLElement, content: SafeHtml): void {
  // Newer DOMPurify returns null when it cannot sanitize; show nothing then
  element.replaceChildren(
    DOMPurify.sanitize(markupOf(content), { RETURN_DOM_FRAGMENT: true }) ?? ''
  );
}
