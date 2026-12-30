/**
 * Pin-Deli API Type Definitions
 */

// ========================================
// Tenant Types
// ========================================

/** Tenant: one store using Pin-Deli */
export interface Tenant {
  id: number;
  name: string;
  status: TenantStatus;
  /** The operators' own store */
  is_default: boolean;
  /** Identifies the store key; null until a browser has set one up */
  key_id: string | null;
}

export type TenantStatus = 'active' | 'suspended';

/** What a user may do in a tenant: administrators also manage its members */
export type Role = 'admin' | 'member';

/** A tenant that a user belongs to */
export interface Membership extends Tenant {
  role: Role;
}

/** Tenant as the operators see it */
export interface TenantSummary extends Omit<Tenant, 'key_id'> {
  admins: string[];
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
// Authentication Types
// ========================================

/** A user in our database */
export interface User {
  id: number;
  /** The user's ID at the IdP */
  sub: string;
  email: string;
  name: string | null;
}

/** The user of a request */
export interface CurrentUser extends User {
  /** Runs the service: may create and suspend tenants */
  isOperator: boolean;
  memberships: Membership[];
}

/** An email invited to a tenant, and the user who has logged in with it */
export interface Invitation {
  id: number;
  tenant_id: number;
  email: string;
  role: Role;
  user_id: number | null;
  invited_by: number;
  created_at: Date;
}

/** User info from the IdP's ID token */
export interface IdpUser {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}
