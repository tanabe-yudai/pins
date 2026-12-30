/**
 * Pin-Deli API Type Definitions
 */

// ========================================
// Tenant Types
// ========================================

/** Tenant: one store or business using Pin-Deli */
export interface Tenant {
  id: number;
  slug: string;
  display_name: string;
  status: 'active' | 'suspended';
  /** Identifies the store key; null until a browser has set one up */
  key_id: string | null;
}

// ========================================
// Order Types
// ========================================

/** Order status enum */
export type OrderStatus = 'pending' | 'delivering' | 'delivered' | 'completed';

/**
 * Order entity from database.
 * The contents are in encrypted_data, which only browsers with the store key can read.
 * The nullable plaintext fields are only set on orders created before encryption.
 */
export interface Order {
  id: number;
  tenant_id: number;
  encrypted_data: string | null;
  customer_name: string | null;
  address: string | null;
  lat: string | null;
  lng: string | null;
  amount: number | null;
  eta: Date | null;
  duration: number | null;
  note: string | null;
  status: OrderStatus;
  created_at: Date;
  updated_at: Date;
}

/** Status history entry; note and received_amount are plaintext from before encryption */
export interface StatusHistory {
  id: number;
  order_id: number;
  status: OrderStatus;
  encrypted_data: string | null;
  note: string | null;
  received_amount: number | null;
  changed_at: Date;
}

/** Order with status history */
export interface OrderWithHistory extends Order {
  history: StatusHistory[];
}

// ========================================
// API Request/Response Types
// ========================================

/** Request to create an order or replace its contents */
export interface OrderContentsRequest {
  encrypted_data: string;
}

/** Request to update order status */
export interface UpdateStatusRequest {
  status: OrderStatus;
  encrypted_data?: string | null;
}

/** Request to replace the plaintext of an old order with encrypted data */
export interface EncryptOrderRequest {
  encrypted_data: string;
  history: { id: number; encrypted_data: string }[];
}

/** Geocoding result */
export interface GeocodeResult {
  lat: number;
  lng: number;
  displayName: string;
}

// ========================================
// API Response Types
// ========================================

/** Health check response */
export interface HealthResponse {
  status: string;
  timestamp: string;
  database: string;
}

// ========================================
// Validation Types
// ========================================

/** Valid order statuses array */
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

// ========================================
// Authentication Types (JWT)
// ========================================

/** User info extracted from Keycloak JWT claims */
export interface TokenUser {
  sub: string;
  email: string;
  name?: string;
}
