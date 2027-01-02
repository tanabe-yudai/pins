/**
 * Google Maps: the map that comes with the app
 */
import { getRuntimeConfig } from '../lib/config';
import type { MapDot, MapMarker, MapView, WebPlugin } from '../lib/plugin';
import type { Coordinate } from '../types';

/** API key: built into the page, or else from the runtime settings */
async function getApiKey(): Promise<string> {
  const builtIn = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  return builtIn || ((await getRuntimeConfig()).googleMapsApiKey ?? '');
}

function addScript(apiKey: string): Promise<void> {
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
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Maps API'));
    document.head.appendChild(script);
  });
}

let loading: Promise<void> | null = null;

/** Load the Google Maps JavaScript API once */
function loadApi(): Promise<void> {
  loading ??= getApiKey().then(addScript);
  return loading;
}

const toIcon = ({ color, radius, opacity }: MapDot): google.maps.Symbol => ({
  path: google.maps.SymbolPath.CIRCLE,
  fillColor: color,
  fillOpacity: opacity,
  strokeColor: '#fff',
  strokeWeight: 2,
  scale: radius,
});

function wrapMarker(map: google.maps.Map, marker: google.maps.Marker): MapMarker {
  return {
    setTitle: title => marker.setTitle(title),
    addPopup(content, opens) {
      const infoWindow = new google.maps.InfoWindow({ content });
      const open = (): void => infoWindow.open(map, marker);
      if (opens === 'now') open();
      else marker.addListener('click', open);
    },
    remove: () => marker.setMap(null),
  };
}

function wrapMap(map: google.maps.Map): MapView {
  return {
    addMarker({ position, title, dot }) {
      const look = dot ? { icon: toIcon(dot) } : { animation: google.maps.Animation.DROP };
      return wrapMarker(map, new google.maps.Marker({ position, map, title, ...look }));
    },
    onClick(handler) {
      map.addListener('click', ({ latLng }: google.maps.MapMouseEvent) => {
        if (latLng) handler({ lat: latLng.lat(), lng: latLng.lng() });
      });
    },
    moveTo(center, zoom) {
      map.setCenter(center);
      map.setZoom(zoom);
    },
    showAll(positions) {
      const bounds = new google.maps.LatLngBounds();
      positions.forEach(({ lat, lng }) => bounds.extend(new google.maps.LatLng(lat, lng)));
      map.fitBounds(bounds);
    },
    addButton(button) {
      map.controls[google.maps.ControlPosition.TOP_RIGHT].push(button);
    },
  };
}

async function reverseGeocode({ lat, lng }: Coordinate): Promise<string | null> {
  await loadApi();
  return new Promise(resolve => {
    new google.maps.Geocoder().geocode({ location: { lat, lng } }, (results, status) => {
      const address = status === 'OK' ? results?.[0]?.formatted_address : undefined;
      if (!address) console.error('Reverse geocoding failed:', status);
      resolve(address ?? null);
    });
  });
}

export const googleMaps: WebPlugin = {
  map: {
    async create(element, { center, zoom }) {
      await loadApi();
      return wrapMap(
        new google.maps.Map(element, {
          center,
          zoom,
          mapTypeControl: true,
          streetViewControl: true,
          fullscreenControl: true,
          zoomControl: true,
          // One finger pans the map (the default 'auto' asks for two on scrollable pages)
          gestureHandling: 'greedy',
        })
      );
    },
    reverseGeocode,
    // https://developers.google.com/maps/documentation/urls/get-started#directions-action
    navigationUrl: (address, position) =>
      `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        position ? `${position.lat},${position.lng}` : address
      )}`,
    errorHint: 'Google Maps APIキーを確認してください。',
  },
};
