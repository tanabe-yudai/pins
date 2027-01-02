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
import type { IconName } from './icons';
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
 * history entry. Both are stored encrypted.
 *
 * HTML that the methods return is sanitized before use.
 */
export interface UseCase<C extends object = object, H extends object = object> {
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
  form?: { html: string; reset(): void; read(): C };
  /** Form on the detail page that adds an entry to the history */
  entryForm?: {
    title: string;
    html: string;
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
  summaryHtml(pin: ListedPin<C, H>): string;
  /** End of the popup on the map */
  popupHtml(pin: ListedPin<C, H>): string;
  /** Rows below the address on the detail page */
  detailHtml(pin: ListedPin<C, H>): string;
  /** The entries to show, in order. By default all of them, newest first */
  arrangeHistory?(history: HistoryEntry<H>[]): HistoryEntry<H>[];
  /** Contents of a history entry */
  historyHtml(entry: HistoryEntry<H>, pin: Pin<C>): string;
}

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
}

/**
 * All plugins. Where only one can apply, the first that provides it does.
 * Those that come with the app are last, so that others can replace them.
 */
export const plugins: WebPlugin[] = [googleMaps, delivery, visits];

/** Load the plugins. Rejects if one cannot be loaded: the app needs it then */
export async function loadPlugins(): Promise<void> {
  const { pluginScript } = await getRuntimeConfig();
  const scripts = (pluginScript ?? '').split(',').filter(Boolean);
  const modules = await Promise.all(scripts.map(script => import(/* @vite-ignore */ script)));
  plugins.unshift(...modules.map(module => module.default));
}

/** Headers that the plugins add to every API request */
export function pluginRequestHeaders(): Record<string, string> {
  return Object.assign({}, ...plugins.map(plugin => plugin.requestHeaders?.()));
}

/** What the plugins add to the link that invites members to the store */
export function pluginLinkParams(): Record<string, string> {
  return Object.assign({}, ...plugins.map(plugin => plugin.memberLinkParams?.()));
}
