/**
 * Map utility functions using Leaflet
 */
import L from 'leaflet';
import type { Map as LeafletMap, CircleMarker, Marker, LatLngBoundsExpression } from 'leaflet';
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, STATUS_COLORS, STATUS_LABELS } from './config';
import { formatCurrency } from './utils';
import type { Order, MapInitOptions, OrderMarkerOptions, OrderPopupOptions } from '../types';

// Fix Leaflet default marker icon issue with bundlers
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

/**
 * Initialize a Leaflet map with OpenStreetMap tiles
 * @param elementId - DOM element ID for the map
 * @param options - Map options
 */
export function initMap(elementId: string, options: MapInitOptions = {}): LeafletMap {
  const center = options.center || DEFAULT_MAP_CENTER;
  const zoom = options.zoom || DEFAULT_MAP_ZOOM;

  const map = L.map(elementId).setView(center, zoom);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);

  return map;
}

/**
 * Create a circle marker for an order
 * @param order - Order object with lat, lng, status
 * @param map - Leaflet map instance (optional)
 * @param options - Marker options
 */
export function createOrderMarker(
  order: Order,
  map?: LeafletMap | null,
  options: OrderMarkerOptions = {}
): CircleMarker {
  const color = STATUS_COLORS[order.status] || '#3498db';
  const radius = options.radius || 10;
  const weight = options.weight || 2;

  const marker = L.circleMarker([order.lat, order.lng], {
    radius,
    fillColor: color,
    color: '#fff',
    weight,
    opacity: 1,
    fillOpacity: 0.8
  });

  if (map) {
    marker.addTo(map);
  }

  return marker;
}

/**
 * Create popup HTML content for an order
 * @param order - Order object
 * @param options - Popup options
 */
export function createOrderPopup(order: Order, options: OrderPopupOptions = {}): string {
  const status = STATUS_LABELS[order.status] || order.status;
  const amount = formatCurrency(order.amount);

  let html = `
    <strong>#${order.id}</strong><br>
    ${order.address}<br>
    <strong>ステータス:</strong> ${status}<br>
  `;

  if (amount !== '-') {
    html += `<strong>金額:</strong> ${amount}<br>`;
  }

  if (options.showDetailButton) {
    html += `
      <button class="popup-detail-btn" data-order-id="${order.id}"
        style="margin-top: 0.5rem; padding: 0.5rem 1rem; background: #3498db; color: white; border: none; border-radius: 4px; cursor: pointer;">
        詳細を見る
      </button>
    `;
  }

  return html;
}

/**
 * Clear all markers from map
 * @param markers - Array of markers
 * @param map - Leaflet map instance
 */
export function clearMarkers(markers: (CircleMarker | Marker)[], map: LeafletMap): void {
  markers.forEach((marker) => map.removeLayer(marker));
}

/**
 * Fit map bounds to show all markers
 * @param map - Leaflet map instance
 * @param bounds - Array of [lat, lng] coordinates
 * @param options - fitBounds options
 */
export function fitMapBounds(
  map: LeafletMap,
  bounds: [number, number][],
  options: L.FitBoundsOptions = { padding: [50, 50] }
): void {
  if (bounds.length > 0) {
    map.fitBounds(bounds as LatLngBoundsExpression, options);
  }
}

// Re-export L for convenience
export { L };
