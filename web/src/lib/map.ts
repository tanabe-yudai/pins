/**
 * Maps with pins. The map itself comes from a plugin (see MapProvider).
 */
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from './config';
import { html } from './html';
import { plugins, type MapMarker, type MapProvider, type MapView } from './plugin';
import { pinPosition } from './position';
import { setSanitizedContent } from './sanitize';
import { getUseCase, statusBadge } from './useCase';
import type {
  Coordinate,
  ListedPin,
  MapInitOptions,
  Pin,
  PinMarkerOptions,
  PinPopupOptions,
  PlaceContents,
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
 * Add a marker for a pin, in the color of its status
 */
export function createPinMarker(
  pin: Pin,
  map: MapView,
  { radius = 10 }: PinMarkerOptions = {}
): MapMarker {
  return map.addMarker({
    position: { lat: pin.lat, lng: pin.lng },
    title: `#${pin.id} - ${pin.address}`,
    dot: { color: getUseCase().statuses[pin.status]?.color ?? 'gray', radius, opacity: 1 },
  });
}

/**
 * Create popup content for a pin
 */
export function createPinPopup(pin: ListedPin, options: PinPopupOptions = {}): HTMLElement {
  const useCase = getUseCase();
  const content = document.createElement('div');
  setSanitizedContent(
    content,
    html`
    <div class="pin-popup">
      <div class="order-header"><span class="order-id">#${pin.id}</span>${statusBadge(pin.status)}</div>
      ${pin.customer_name ? html`<div class="order-name">${pin.customer_name}</div>` : ''}
      <div class="order-address">${pin.address}</div>
      ${useCase.popupHtml(pin)}
      ${options.onDetailClick ? html`<button class="btn-primary popup-detail-btn">詳細を見る</button>` : ''}
    </div>`
  );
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
  content.className = 'pin-popup';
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
 * Open navigation to a pin in a new tab
 */
export function openNavigation(pin: PlaceContents): void {
  window.open(getMapProvider().navigationUrl(pin.address, pinPosition(pin)), '_blank');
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
