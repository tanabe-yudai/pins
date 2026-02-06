/**
 * Pin-Deli API Type Definitions
 */

// ========================================
// Order Types
// ========================================

/** Order status enum */
export type OrderStatus = 'pending' | 'delivering' | 'delivered' | 'completed';

/** Order entity from database */
export interface Order {
  id: number;
  customer_name: string | null;
  address: string;
  lat: number;
  lng: number;
  amount: number | null;
  eta: Date | null;
  duration: number | null;
  status: OrderStatus;
  note: string | null;
  created_at: Date;
  updated_at: Date;
}

/** Status history entry */
export interface StatusHistory {
  id: number;
  order_id: number;
  status: OrderStatus;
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

/** Request to create a new order */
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

/** Request to update an existing order */
export interface UpdateOrderRequest {
  customer_name?: string | null;
  address?: string;
  lat?: number;
  lng?: number;
  amount?: number | null;
  eta?: string | null;
  duration?: number | null;
  note?: string | null;
}

/** Request to update order status */
export interface UpdateStatusRequest {
  status: OrderStatus;
  note?: string | null;
  received_amount?: number | null;
}

/** Geocoding request */
export interface GeocodeRequest {
  address: string;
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

/** Generic API error response */
export interface ApiError {
  error: string;
  details?: string;
}

/** Health check response */
export interface HealthResponse {
  status: string;
  timestamp: string;
  database: string;
}

/** Order deletion response */
export interface DeleteResponse {
  message: string;
  id: number;
}

// ========================================
// Database Types
// ========================================

/** Database configuration */
export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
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

// ========================================
// Multi-tenant Types
// ========================================

/** Tenant entity from shared.tenants */
export interface Tenant {
  id: string;
  slug: string;
  display_name: string;
  schema_name: string;
  keycloak_realm: string;
  status: string;
  settings: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

// ========================================
// Encrypted Order Types
// ========================================

/** Order entity with encrypted PII fields (as stored in DB) */
export interface EncryptedOrder {
  id: number;
  customer_name_encrypted: string | null;
  address_encrypted: string;
  lat_encrypted: string;
  lng_encrypted: string;
  amount_encrypted: string | null;
  eta: Date | null;
  duration: number | null;
  status: OrderStatus;
  note: string | null;
  encryption_iv: string;
  encryption_key_version: number;
  created_at: Date;
  updated_at: Date;
}

/** Encrypted status history entry */
export interface EncryptedStatusHistory {
  id: number;
  order_id: number;
  status: OrderStatus;
  note: string | null;
  received_amount_encrypted: string | null;
  encryption_iv: string | null;
  changed_at: Date;
}

/** Encrypted order with history */
export interface EncryptedOrderWithHistory extends EncryptedOrder {
  history: EncryptedStatusHistory[];
}

/** Request to create an order (with encrypted fields from client) */
export interface CreateEncryptedOrderRequest {
  customer_name_encrypted?: string | null;
  address_encrypted: string;
  lat_encrypted: string;
  lng_encrypted: string;
  amount_encrypted?: string | null;
  encryption_iv: string;
  encryption_key_version: number;
  eta?: string | null;
  duration?: number | null;
  note?: string | null;
}

/** Request to update an order (with encrypted fields from client) */
export interface UpdateEncryptedOrderRequest {
  customer_name_encrypted?: string | null;
  address_encrypted?: string;
  lat_encrypted?: string;
  lng_encrypted?: string;
  amount_encrypted?: string | null;
  encryption_iv?: string;
  eta?: string | null;
  duration?: number | null;
  note?: string | null;
}

/** Request to update order status (with optional encrypted received_amount) */
export interface UpdateEncryptedStatusRequest {
  status: OrderStatus;
  note?: string | null;
  received_amount_encrypted?: string | null;
  encryption_iv?: string | null;
}

// ========================================
// Key Management Types
// ========================================

/** Wrapped TMK data stored in shared.wrapped_keys */
export interface WrappedKeyRecord {
  id: string;
  tenant_id: string;
  user_sub: string;
  wrapped_tmk: Buffer;
  tmk_iv: Buffer;
  kek_salt: Buffer;
  kek_iterations: number;
  key_version: number;
}

/** Wrapped key API response (Base64 encoded) */
export interface WrappedKeyResponse {
  wrapped_tmk: string;
  tmk_iv: string;
  kek_salt: string;
  kek_iterations: number;
  key_version: number;
}

/** Request to store a wrapped TMK */
export interface StoreWrappedKeyRequest {
  wrapped_tmk: string;
  tmk_iv: string;
  kek_salt: string;
  kek_iterations: number;
}
