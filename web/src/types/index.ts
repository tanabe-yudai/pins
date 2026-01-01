/**
 * Pin-Deli Web Type Definitions
 */

// ========================================
// Order Types
// ========================================

/** Order status type */
export type OrderStatus = 'pending' | 'delivering' | 'delivered' | 'completed';

/** Order entity from API */
export interface Order {
  id: number;
  customer_name: string | null;
  address: string;
  lat: number;
  lng: number;
  amount: number | null;
  eta: string | null;
  duration: number | null;
  status: OrderStatus;
  note: string | null;
  created_at: string;
  updated_at: string;
}

/** Status history entry */
export interface StatusHistory {
  id: number;
  order_id: number;
  status: OrderStatus;
  note: string | null;
  received_amount: number | null;
  changed_at: string;
}

/** Order with status history */
export interface OrderWithHistory extends Order {
  history: StatusHistory[];
}

// ========================================
// API Types
// ========================================

/** Create order request body */
export interface CreateOrderRequest {
  customer_name?: string | null;
  address: string;
  lat: number;
  lng: number;
  amount?: number | null;
  eta?: string | null;
  duration?: number | null;
  note?: string | null;
}

/** Update status request body */
export interface UpdateStatusRequest {
  status: OrderStatus;
  note?: string | null;
  received_amount?: number | null;
}

/** Geocoding result */
export interface GeocodeResult {
  lat: number;
  lng: number;
  displayName: string;
}

/** API error response */
export interface ApiError {
  error: string;
}

// ========================================
// App Configuration Types
// ========================================

/** Application configuration */
export interface AppConfig {
  API_BASE_URL: string;
  API_KEY: string | null;
  DEFAULT_MAP_CENTER: Coordinate;
  DEFAULT_MAP_ZOOM: number;
  AUTO_REFRESH_INTERVAL: number;
}

/** Status labels mapping */
export type StatusLabels = Record<OrderStatus, string>;

/** Status colors mapping */
export type StatusColors = Record<OrderStatus, string>;

// ========================================
// Toast Types
// ========================================

/** Toast notification type */
export type ToastType = 'success' | 'error' | 'warning' | 'info';

// ========================================
// Google Maps Types
// ========================================

/** Coordinate object */
export interface Coordinate {
  lat: number;
  lng: number;
}

/** Map initialization options */
export interface MapInitOptions {
  center?: Coordinate;
  zoom?: number;
}

/** Order marker options */
export interface OrderMarkerOptions {
  radius?: number;
}

/** Popup options for order */
export interface OrderPopupOptions {
  showDetailButton?: boolean;
}

// ========================================
// Constants
// ========================================

/** Valid status values */
export const VALID_STATUSES: readonly OrderStatus[] = [
  'pending',
  'delivering',
  'delivered',
  'completed',
] as const;

/** Check if a string is a valid OrderStatus */
export function isValidStatus(status: string): status is OrderStatus {
  return VALID_STATUSES.includes(status as OrderStatus);
}
