/**
 * Extension points for plugins (see also api/src/plugin.ts).
 *
 * "pluginScript" in /config.json names ES modules of the same origin, separated by commas,
 * whose default export is a WebPlugin. A plugin gets what it needs from the app as an
 * argument, so it only has to import types from here.
 */
import type { request } from './api';
import type { User } from './auth';
import { getRuntimeConfig } from './config';
import type { html, SafeHtml } from './html';
import type { IconName } from './icons';
import { acceptsPlaintextWith } from './records';
import type { toast } from './toast';
import { googleMaps } from '../plugins/googleMaps';
import { delivery } from '../plugins/delivery';
import { visits } from '../plugins/visits';
import type { Coordinate, HistoryEntry, ListedPin, Pin } from '../types';

/** What the app offers to a plugin */
export interface WebCore {
  user: User;
  request: typeof request;
  toast: typeof toast;
  /** Parameters after the # of a member link */
  linkParams: URLSearchParams;
  /** Makes the HTML that a use case returns (see lib/html.ts) */
  html: typeof html;
}

/** Look of a marker that is a dot */
export interface MapDot {
  color: string;
  /** In pixels */
  radius: number;
  /** From 0 to 1 */
  opacity: number;
}

export interface MapMarker {
  setTitle(title: string): void;
  addPopup(content: HTMLElement, opens: 'now' | 'on-click'): void;
  remove(): void;
}

export interface MapView {
  /** Without a dot, the marker is a pin that drops into place */
  addMarker(options: { position: Coordinate; title: string; dot?: MapDot }): MapMarker;
  onClick(handler: (position: Coordinate) => void): void;
  moveTo(center: Coordinate, zoom: number): void;
  /** Move so that all positions are visible. There is at least one */
  showAll(positions: Coordinate[]): void;
  /** Lay a button over the map */
  addButton(button: HTMLButtonElement): void;
}

/** A map service. Zoom levels are those of Google Maps and OpenStreetMap */
export interface MapProvider {
  create(element: HTMLElement, options: { center: Coordinate; zoom: number }): Promise<MapView>;
  /** Address of a position, or null if there is none */
  reverseGeocode(position: Coordinate): Promise<string | null>;
  /**
   * Page that shows the way to a place: to its position, which is where the pin is. An address
   * from reverse geocoding can be rough, and lead elsewhere. Without a position, to the address
   */
  navigationUrl(address: string, position: Coordinate | null): string;
  /** What to check when the map does not load */
  errorHint?: string;
}

/**
 * What the pins of a store are for, such as deliveries. The API needs its counterpart (see
 * api/src/plugin.ts). C is what it adds to the contents of a pin, and H the contents of a
 * history entry. Both are stored encrypted. Markup is what its HTML is (see UseCase).
 */
export interface UseCaseOf<C extends object, H extends object, Markup> {
  /** The same as in the API */
  id: string;
  /** For administrators, who choose the use case of the store */
  name: string;
  /** In the order of the filter buttons. The color is for the badges and the pins on the map */
  statuses: Record<string, { label: string; color: string }>;
  /** Words for the texts of the pages */
  words: {
    /** A pin in a list, such as 案件 */
    item: string;
    /** The place it marks, such as 配達先 */
    place: string;
    /** The person there, such as お客様名 */
    person: string;
    /** Heading of the history */
    history: string;
  };
  /** Titles in the browser tab */
  titles: { register: string; list: string; detail: string };
  /** Pages of its own, for the navbar */
  links?: { href: string; label: string; icon?: IconName }[];
  /** Inputs of the registration form, between the address and the note */
  form?: { html: Markup; reset(): void; read(): C };
  /** Form on the detail page that adds an entry to the history */
  entryForm?: {
    title: string;
    html: Markup;
    reset(user: User): void;
    read(): { status: string; contents: H };
    /**
     * Fill in an entry to correct it. With this, every entry on the page can be corrected and
     * deleted, so the API must list their statuses in editableStatuses
     */
    fill?(entry: HistoryEntry<H>): void;
  };
  /** Whether pins in the list and on the map need their history */
  listsHistory?: boolean;
  /** Order of the list */
  compare(a: ListedPin<C, H>, b: ListedPin<C, H>): number;
  /** Line below the address in the list */
  summaryHtml(pin: ListedPin<C, H>): Markup;
  /** End of the popup on the map */
  popupHtml(pin: ListedPin<C, H>): Markup;
  /** Rows below the address on the detail page */
  detailHtml(pin: ListedPin<C, H>): Markup;
  /** The entries to show, in order. By default all of them, newest first */
  arrangeHistory?(history: HistoryEntry<H>[]): HistoryEntry<H>[];
  /** Contents of a history entry */
  historyHtml(entry: HistoryEntry<H>, pin: Pin<C>): Markup;
}

/**
 * A use case as a plugin gives it. Its HTML should come from html`` templates, which show
 * every value as text; a plugin gets html from WebCore in init(). Strings of HTML, as before
 * 1.1.0, still work, but the values in them are not escaped. The app sanitizes both.
 */
export type UseCase<C extends object = object, H extends object = object> = UseCaseOf<
  C,
  H,
  SafeHtml | string
>;

/** A use case whose HTML is only from html``: those that come with the app, and the current one */
export type SafeUseCase<C extends object = object, H extends object = object> = UseCaseOf<
  C,
  H,
  SafeHtml
>;

export interface WebPlugin {
  /** Runs on every page after login, before anything about the store is loaded */
  init?(core: WebCore): Promise<void> | void;
  /** Added to every API request */
  requestHeaders?(): Record<string, string>;
  /** Added to the link that invites members to the store */
  memberLinkParams?(): Record<string, string>;
  /** Content of plugin.html */
  page?: { title: string; render(container: HTMLElement, core: WebCore): Promise<void> | void };
  /** Each store has one of these */
  useCases?: UseCase[];
  /** Shows the maps, instead of Google Maps */
  map?: MapProvider;
  /**
   * Show and store only encrypted pins and history. Pins from before encryption are then not
   * shown, nor encrypted, as if they could not be decrypted. Only the plugins decide this
   */
  encryptedOnly?: boolean;
}

/**
 * All plugins. Where only one can apply, the first that provides it does.
 * Those that come with the app are last, so that others can replace them.
 */
export const plugins: WebPlugin[] = [googleMaps, delivery, visits];

let loaded = false;

/** Load the plugins. Rejects if one cannot be loaded: the app needs it then */
export async function loadPlugins(): Promise<void> {
  const { pluginScript } = await getRuntimeConfig();
  const scripts = (pluginScript ?? '').split(',').filter(Boolean);
  const modules = await Promise.all(scripts.map(script => import(/* @vite-ignore */ script)));
  plugins.unshift(...modules.map(module => module.default));
  loaded = true;
}

/** Whether pins from before encryption, which are plaintext, are shown and encrypted */
export function acceptsPlaintext(): boolean {
  // Before the plugins are loaded, it is not known yet
  if (!loaded) throw new Error('The plugins are not loaded');
  return acceptsPlaintextWith(plugins);
}

/** Headers that the plugins add to every API request */
export function pluginRequestHeaders(): Record<string, string> {
  return Object.assign({}, ...plugins.map(plugin => plugin.requestHeaders?.()));
}

/** What the plugins add to the link that invites members to the store */
export function pluginLinkParams(): Record<string, string> {
  return Object.assign({}, ...plugins.map(plugin => plugin.memberLinkParams?.()));
}
