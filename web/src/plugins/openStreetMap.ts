/**
 * OpenStreetMap, so that the app can be developed without a Google Maps API key.
 * Only the development server loads it (see vite.config.ts): the public servers of
 * OpenStreetMap are not meant for production.
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MapDot, MapMarker, MapView, WebPlugin } from '../lib/plugin';
import { googleMaps } from './googleMaps';
import type { Coordinate } from '../types';

const toDotIcon = ({ color, radius, opacity }: MapDot): L.DivIcon => {
  const dot = document.createElement('div');
  dot.style.cssText = `box-sizing: border-box; width: 100%; height: 100%; border-radius: 50%;
    border: 2px solid #fff; background: ${color}; opacity: ${opacity};`;
  return L.divIcon({ html: dot, className: '', iconSize: [radius * 2, radius * 2] });
};

const PIN_ICON = L.divIcon({
  html: '<div style="font-size: 32px; line-height: 1">📍</div>',
  className: '',
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

function wrapMarker(marker: L.Marker): MapMarker {
  return {
    setTitle(title) {
      marker.options.title = title;
      marker.getElement()?.setAttribute('title', title);
    },
    addPopup(content, opens) {
      marker.bindPopup(content);
      if (opens === 'now') marker.openPopup();
    },
    remove: () => marker.remove(),
  };
}

function wrapMap(map: L.Map): MapView {
  return {
    addMarker({ position, title, dot }) {
      const icon = dot ? toDotIcon(dot) : PIN_ICON;
      return wrapMarker(L.marker(position, { icon, title }).addTo(map));
    },
    onClick(handler) {
      map.on('click', ({ latlng }) => handler({ lat: latlng.lat, lng: latlng.lng }));
    },
    moveTo: (center, zoom) => void map.setView(center, zoom),
    showAll: positions =>
      void map.fitBounds(L.latLngBounds(positions.map(({ lat, lng }) => [lat, lng]))),
    addButton(button) {
      const control = new L.Control({ position: 'topright' });
      control.onAdd = () => {
        L.DomEvent.disableClickPropagation(button);
        return button;
      };
      control.addTo(map);
    },
  };
}

/**
 * Nominatim allows one request per second for the whole app:
 * https://operations.osmfoundation.org/policies/nominatim/
 */
const NOMINATIM_INTERVAL_MS = 1000;
let lastRequest: Promise<unknown> = Promise.resolve();

interface NominatimReverse {
  display_name?: string;
  address?: { country_code?: string };
}

/** Nominatim lists a place from the smallest part to the country. In Japan it is the other way round */
function toAddress({ display_name, address }: NominatimReverse): string | null {
  if (!display_name) return null;
  if (address?.country_code !== 'jp') return display_name;
  const [, ...parts] = display_name.split(', ').reverse();
  return parts.map(part => (/^\d{3}-\d{4}$/.test(part) ? `〒${part}` : part)).join(' ');
}

async function fetchAddress({ lat, lng }: Coordinate): Promise<string | null> {
  const query = new URLSearchParams({
    lat: `${lat}`,
    lon: `${lng}`,
    format: 'json',
    addressdetails: '1',
  });
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${query}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return toAddress(await response.json());
  } catch (error) {
    console.error('Reverse geocoding failed:', error);
    return null;
  }
}

/** Requests wait for their turn, so that clicking quickly does not break the limit */
function queueReverseGeocode(position: Coordinate): Promise<string | null> {
  const result = lastRequest.then(() => fetchAddress(position));
  lastRequest = result.then(
    () => new Promise(resolve => setTimeout(resolve, NOMINATIM_INTERVAL_MS))
  );
  return result;
}

const openStreetMap: WebPlugin = {
  map: {
    async create(element, { center, zoom }) {
      const map = L.map(element).setView(center, zoom);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      return wrapMap(map);
    },
    reverseGeocode: queueReverseGeocode,
    // Needs no API key
    navigationUrl: googleMaps.map!.navigationUrl,
  },
};

export default openStreetMap;
