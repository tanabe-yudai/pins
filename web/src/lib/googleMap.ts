/**
 * Google Maps utility functions
 */
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  STATUS_COLORS,
  STATUS_LABELS,
  getGoogleMapsApiKey,
} from './config';
import { setSanitizedContent } from './sanitize';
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

  googleMapsLoadPromise = getGoogleMapsApiKey().then(addGoogleMapsScript);
  return googleMapsLoadPromise;
}

function addGoogleMapsScript(apiKey: string): Promise<void> {
  if (!apiKey) {
    console.error('Google Maps API key is not configured');
    throw new Error(
      'Google Maps API key is required. Please set VITE_GOOGLE_MAPS_API_KEY in .env file.'
    );
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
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
 * Create info window content for an order
 * (InfoWindow renders strings as HTML, so user input must be sanitized first)
 * @param order - Order object
 * @param options - Popup options
 */
export function createOrderInfoWindow(order: Order, options: OrderPopupOptions = {}): HTMLElement {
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
 * Create an info window that shows plain text
 */
export function createTextInfoWindow(text: string): google.maps.InfoWindow {
  const content = document.createElement('div');
  content.textContent = text;
  return new google.maps.InfoWindow({ content });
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
