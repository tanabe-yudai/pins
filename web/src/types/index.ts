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

/** Order contents that are stored encrypted */
export type OrderContents = Pick<
  Order,
  'customer_name' | 'address' | 'lat' | 'lng' | 'amount' | 'eta' | 'duration' | 'note'
>;

/** Status history contents that are stored encrypted */
export type HistoryContents = Pick<StatusHistory, 'note' | 'received_amount'>;

/** Adds the encrypted contents; null on data from before encryption, which is plaintext */
export type Stored<T> = T & { encrypted_data: string | null };

/** Order with history as the API returns it */
export type StoredOrderWithHistory = Stored<Order> & { history: Stored<StatusHistory>[] };

/** What a user may do: administrators also manage the members */
export type Role = 'admin' | 'member';

/** The store, and what the user may do in it */
export interface StoreState {
  role: Role;
  /** ID of the store key; null until an administrator has set one up */
  key_id: string | null;
  /** Orders from before encryption */
  plaintext_order_ids: number[];
}

// ========================================
// Member Types
// ========================================

/** Someone invited to the app */
export interface Member {
  id: number;
  email: string;
  role: Role;
  user_id: number | null;
  created_at: string;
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

/** API error response */
export interface ApiError {
  error: string;
}

// ========================================
// App Configuration Types
// ========================================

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
  /** Shows a button to the detail page when set */
  onDetailClick?: () => void;
}
