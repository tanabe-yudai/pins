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

/** What a user may do: administrators also manage the invitations */
export type Role = 'admin' | 'member';

/** A user in our database */
export interface User {
  id: number;
  /** The user's ID at the IdP */
  sub: string;
  email: string;
  name: string | null;
  invited: boolean;
}

/** The user of a request */
export interface CurrentUser extends User {
  role: Role;
}

/** An email that may log in, and the user who has done so */
export interface Invitation {
  id: number;
  email: string;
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
