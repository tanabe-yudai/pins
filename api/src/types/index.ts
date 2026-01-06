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
// Express Extended Types
// ========================================

import { Request } from 'express';

/** Express request with validated body */
export interface TypedRequest<T> extends Request {
  body: T;
}

/** Express request with params */
export interface TypedRequestWithParams<P, T = unknown> extends Request<P> {
  body: T;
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
