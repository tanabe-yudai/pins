/**
 * Pin-Deli API Type Definitions
 */

// ========================================
// Order Types
// ========================================

/**
 * Order entity from database. The statuses depend on the use case (see plugin.ts).
 * The contents are in encrypted_data, which only browsers with the store key can read.
 * The nullable plaintext fields are only set on orders created before encryption.
 */
export interface Order {
  id: number;
  use_case: string;
  encrypted_data: string | null;
  customer_name: string | null;
  address: string | null;
  lat: string | null;
  lng: string | null;
  amount: number | null;
  eta: Date | null;
  duration: number | null;
  note: string | null;
  status: string;
  created_at: Date;
  updated_at: Date;
}

/** Status history entry; note and received_amount are plaintext from before encryption */
export interface StatusHistory {
  id: number;
  order_id: number;
  status: string;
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
  status: string;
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
// Authentication Types
// ========================================

/** What a user may do: administrators also manage the invitations */
export type Role = 'admin' | 'member';

/** A user in our database */
export interface User {
  id: number;
  /** The IdP that the user logs in at */
  issuer: string;
  /** The user's ID there */
  sub: string;
  email: string;
  name: string | null;
}

/** An email that may log in, and the user who has logged in with it */
export interface Invitation {
  id: number;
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
