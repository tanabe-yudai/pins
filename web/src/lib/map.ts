/**
 * Maps with orders. The map itself comes from a plugin (see MapProvider).
 */
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, STATUS_COLORS, STATUS_LABELS } from './config';
import { plugins, type MapMarker, type MapProvider, type MapView } from './plugin';
import { setSanitizedContent } from './sanitize';
import { formatCurrency } from './utils';
import type {
  Coordinate,
  MapInitOptions,
  Order,
  OrderMarkerOptions,
  OrderPopupOptions,
} from '../types';

/** The map of the first plugin that has one */
export function getMapProvider(): MapProvider {
  const provider = plugins.find(plugin => plugin.map)?.map;
  if (!provider) throw new Error('No plugin provides a map');
  return provider;
}

/**
 * Show a map
 * @param elementId - DOM element ID for the map
 */
export async function initMap(
  elementId: string,
  { center = DEFAULT_MAP_CENTER, zoom = DEFAULT_MAP_ZOOM }: MapInitOptions = {}
): Promise<MapView> {
  const element = document.getElementById(elementId);
  if (!element) {
    throw new Error(`Element with id "${elementId}" not found`);
  }
  return getMapProvider().create(element, { center, zoom });
}

/**
 * Add a marker for an order, in the color of its status
 */
export function createOrderMarker(
  order: Order,
  map: MapView,
  { radius = 10 }: OrderMarkerOptions = {}
): MapMarker {
  return map.addMarker({
    position: { lat: order.lat, lng: order.lng },
    title: `#${order.id} - ${order.address}`,
    dot: { color: STATUS_COLORS[order.status] || '#3498db', radius, opacity: 0.8 },
  });
}

/**
 * Create popup content for an order
 * @param order - Order object
 * @param options - Popup options
 */
export function createOrderPopup(order: Order, options: OrderPopupOptions = {}): HTMLElement {
  const status = STATUS_LABELS[order.status] || order.status;
  const amount = formatCurrency(order.amount);

  let html = `
    <div style="padding: 16px !important; min-width: 240px; font-size: 16px; line-height: 2; background-color: #f0f0f0 !important; color: #000000 !important; font-family: sans-serif;">
      <div style="font-size: 20px; font-weight: 800; margin-bottom: 12px; color: #000000 !important; text-shadow: 0 0 1px #fff;">#${order.id}</div>
      ${order.customer_name ? `<div style="font-size: 18px; font-weight: 700; margin-bottom: 8px; color: #111111 !important; text-shadow: 0 0 1px #fff;">${order.customer_name}</div>` : ''}
      <div style="margin-bottom: 8px; color: #000000 !important; font-weight: 600; font-size: 15px;">${order.address}</div>
      <div style="margin-bottom: 8px; font-size: 15px;"><strong style="color: #000000 !important;">ステータス:</strong> <span style="color: #0066cc !important; font-weight: 700;">${status}</span></div>
  `;

  if (amount !== '-') {
    html += `<div style="margin-bottom: 8px; font-size: 15px;"><strong style="color: #000000 !important;">金額:</strong> <span style="color: #006600 !important; font-weight: 800;">${amount}</span></div>`;
  }

  if (options.onDetailClick) {
    html += `
      <button class="popup-detail-btn"
        style="margin-top: 12px; padding: 10px 16px; background: #0066cc !important; color: #ffffff !important; border: none; border-radius: 6px; cursor: pointer; font-size: 16px; font-weight: 700; width: 100%;">
        詳細を見る
      </button>
    `;
  }

  html += '</div>';

  const content = document.createElement('div');
  setSanitizedContent(content, html);
  if (options.onDetailClick) {
    content.querySelector('.popup-detail-btn')?.addEventListener('click', options.onDetailClick);
  }
  return content;
}

/**
 * Create popup content that shows plain text
 */
export function createTextPopup(text: string): HTMLElement {
  const content = document.createElement('div');
  content.textContent = text;
  return content;
}

/**
 * Get the address of a position, or the coordinates as text if it is not found
 */
export async function reverseGeocode(position: Coordinate): Promise<string> {
  const address = await getMapProvider().reverseGeocode(position);
  return address ?? `${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}`;
}

/**
 * Open navigation to an address in a new tab
 */
export function openNavigation(address: string): void {
  window.open(getMapProvider().navigationUrl(address), '_blank');
}

/**
 * Get current position using browser Geolocation API
 */
export async function getCurrentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      position => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      error => {
        reject(error);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  });
}
