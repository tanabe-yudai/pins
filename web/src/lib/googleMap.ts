/**
 * Google Maps utility functions
 */
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  STATUS_COLORS,
  STATUS_LABELS,
  GOOGLE_MAPS_API_KEY,
} from './config';
import { formatCurrency } from './utils';
import type { Order, MapInitOptions, OrderMarkerOptions, OrderPopupOptions } from '../types';

let isGoogleMapsLoaded = false;
let googleMapsLoadPromise: Promise<void> | null = null;

/**
 * Load Google Maps JavaScript API
 */
export async function loadGoogleMapsAPI(): Promise<void> {
  if (isGoogleMapsLoaded) {
    return;
  }

  if (googleMapsLoadPromise) {
    return googleMapsLoadPromise;
  }

  if (!GOOGLE_MAPS_API_KEY) {
    console.error('Google Maps API key is not configured');
    throw new Error(
      'Google Maps API key is required. Please set GOOGLE_MAPS_API_KEY in .env file.'
    );
  }

  googleMapsLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=places`;
    script.async = true;
    script.defer = true;

    script.onload = () => {
      isGoogleMapsLoaded = true;
      resolve();
    };

    script.onerror = () => {
      reject(new Error('Failed to load Google Maps API'));
    };

    document.head.appendChild(script);
  });

  return googleMapsLoadPromise;
}

/**
 * Initialize a Google Map
 * @param elementId - DOM element ID for the map
 * @param options - Map options
 */
export async function initMap(
  elementId: string,
  options: MapInitOptions = {}
): Promise<google.maps.Map> {
  await loadGoogleMapsAPI();

  const center = options.center || DEFAULT_MAP_CENTER;
  const zoom = options.zoom || DEFAULT_MAP_ZOOM;

  const mapElement = document.getElementById(elementId);
  if (!mapElement) {
    throw new Error(`Element with id "${elementId}" not found`);
  }

  const map = new google.maps.Map(mapElement, {
    center,
    zoom,
    mapTypeControl: true,
    streetViewControl: true,
    fullscreenControl: true,
    zoomControl: true,
  });

  return map;
}

/**
 * Create a marker for an order
 * @param order - Order object with lat, lng, status
 * @param map - Google Maps instance
 * @param options - Marker options
 */
export function createOrderMarker(
  order: Order,
  map: google.maps.Map,
  options: OrderMarkerOptions = {}
): google.maps.Marker {
  const color = STATUS_COLORS[order.status] || '#3498db';

  const marker = new google.maps.Marker({
    position: { lat: order.lat, lng: order.lng },
    map,
    title: `#${order.id} - ${order.address}`,
    icon: {
      path: google.maps.SymbolPath.CIRCLE,
      fillColor: color,
      fillOpacity: 0.8,
      strokeColor: '#fff',
      strokeWeight: 2,
      scale: options.radius || 10,
    },
  });

  return marker;
}

/**
 * Create info window HTML content for an order
 * @param order - Order object
 * @param options - Popup options
 */
export function createOrderInfoWindow(order: Order, options: OrderPopupOptions = {}): string {
  const status = STATUS_LABELS[order.status] || order.status;
  const amount = formatCurrency(order.amount);

  let html = `
    <div class="infowindow-content">
      <div class="infowindow-id">#${order.id}</div>
      ${order.customer_name ? `<div class="infowindow-customer">${order.customer_name}</div>` : ''}
      <div class="infowindow-address">${order.address}</div>
      <div class="infowindow-field"><strong>ステータス:</strong> <span class="infowindow-status">${status}</span></div>
  `;

  if (amount !== '-') {
    html += `<div class="infowindow-field"><strong>金額:</strong> <span class="infowindow-amount">${amount}</span></div>`;
  }

  if (options.showDetailButton) {
    html += `
      <button class="popup-detail-btn" data-order-id="${order.id}">
        詳細を見る
      </button>
    `;
  }

  html += '</div>';

  return html;
}

/**
 * Reverse geocode: coordinates to address using Google Maps Geocoding API
 * @param lat - Latitude
 * @param lng - Longitude
 */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  await loadGoogleMapsAPI();

  return new Promise(resolve => {
    const geocoder = new google.maps.Geocoder();
    geocoder.geocode({ location: { lat, lng } }, (results, status) => {
      if (status === 'OK' && results && results[0]) {
        resolve(results[0].formatted_address);
      } else {
        console.error('Reverse geocoding failed:', status);
        resolve(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
      }
    });
  });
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

/**
 * Fit map bounds to show all markers
 * @param map - Google Maps instance
 * @param positions - Array of {lat, lng} positions
 */
export function fitMapBounds(
  map: google.maps.Map,
  positions: { lat: number; lng: number }[]
): void {
  if (positions.length === 0) return;

  const bounds = new google.maps.LatLngBounds();
  positions.forEach(pos => {
    bounds.extend(new google.maps.LatLng(pos.lat, pos.lng));
  });

  map.fitBounds(bounds);
}
