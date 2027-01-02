/**
 * HTML built from templates, in which every value is text.
 *
 *   html`<div class="order-name">${pin.customer_name}</div>`
 *
 * A value becomes text: & < > " and ' are escaped, so it is safe between tags and in quoted
 * attributes (always quote them). Only another html`` template, or an array of them, is put in
 * as HTML. Pages show HTML only with setSanitizedContent(), which takes nothing else.
 */

const MARKUP = Symbol('html');

/** HTML from an html`` template. Only this module makes them */
export type SafeHtml = { readonly [MARKUP]: string };

/** What a template takes. null and undefined show nothing */
export type HtmlValue = SafeHtml | string | number | null | undefined | readonly HtmlValue[];

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Text as HTML that shows it */
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, c => ESCAPES[c]);

export const isSafeHtml = (value: unknown): value is SafeHtml =>
  typeof value === 'object' && value !== null && MARKUP in value;

const make = (markup: string): SafeHtml => Object.freeze({ [MARKUP]: markup });

function render(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(render).join('');
  if (isSafeHtml(value)) return value[MARKUP];
  return escapeHtml(String(value));
}

export function html(strings: TemplateStringsArray, ...values: HtmlValue[]): SafeHtml {
  return make(strings.reduce((markup, string, i) => markup + render(values[i - 1]) + string));
}

/** The markup, for setSanitizedContent() */
export const markupOf = (value: SafeHtml): string => value[MARKUP];

/**
 * HTML as a string, from a plugin written before html`` (1.1.0). The app sanitizes it as it
 * always did, but it is not escaped. Only lib/useCase.ts takes these.
 */
export const legacyPluginHtml = (markup: string): SafeHtml => make(markup);
