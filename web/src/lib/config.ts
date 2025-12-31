/**
 * Application configuration
 */
import type { StatusLabels, StatusColors } from '../types';

/** API base URL - uses proxy in dev, relative path in production */
export const API_BASE_URL = '/api';

/** API Key for authentication (null = no auth required) */
export const API_KEY: string | null = null;

/** Google Maps API Key */
export const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

/** Default map center (Tokyo) */
export const DEFAULT_MAP_CENTER = { lat: 35.6762, lng: 139.6503 };

/** Default map zoom level (higher = more zoomed in, shows buildings better) */
export const DEFAULT_MAP_ZOOM = 17;

/** Auto refresh interval in milliseconds */
export const AUTO_REFRESH_INTERVAL = 30000;

/** Status labels in Japanese */
export const STATUS_LABELS: StatusLabels = {
  pending: '待機中',
  delivering: '配達中',
  delivered: '配達済',
  completed: '下げ膳済'
};

/** Status colors for UI */
export const STATUS_COLORS: StatusColors = {
  pending: '#f39c12',
  delivering: '#3498db',
  delivered: '#2ecc71',
  completed: '#95a5a6'
};
