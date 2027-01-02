/**
 * Pins Web Type Definitions
 */

// ========================================
// Pin Types
// ========================================

/** What every pin says about its place */
export interface PlaceContents {
  customer_name: string | null;
  address: string;
  lat: number;
  lng: number;
  note: string | null;
}

/** Everything about a pin except its contents. The use case defines the statuses */
export interface PinRecord {
  id: number;
  status: string;
  created_at: string;
  updated_at: string;
}

/**
 * A pin on the map (an "order" in the API).
 * C is what the use case adds to the contents, such as the amount of a delivery.
 */
export type Pin<C = object> = PinRecord & PlaceContents & C;

/** Everything about a history entry except its contents */
export interface HistoryRecord {
  id: number;
  order_id: number;
  status: string;
  changed_at: string;
}

/** An entry in the history of a pin. H is its contents, which the use case defines */
export type HistoryEntry<H = object> = HistoryRecord & H;

export type PinWithHistory<C = object, H = object> = Pin<C> & { history: HistoryEntry<H>[] };

/** A pin in the list or on the map; with its history if the use case asks for it */
export type ListedPin<C = object, H = object> = Pin<C> & { history?: HistoryEntry<H>[] };

/** Adds the encrypted contents; null on data from before encryption, which is plaintext */
export type Stored<T> = T & { encrypted_data: string | null };

/** What a user may do: administrators also manage the members */
export type Role = 'admin' | 'member';

/** The store, and what the user may do in it */
export interface StoreState {
  role: Role;
  /** ID of the store key; null until an administrator has set one up */
  key_id: string | null;
  /** ID of the use case: what the pins are for */
  use_case: string;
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

/** API error response */
export interface ApiError {
  error: string;
}

// ========================================
// Toast Types
// ========================================

/** Toast notification type */
export type ToastType = 'success' | 'error' | 'warning' | 'info';

// ========================================
// Map Types
// ========================================

/** Coordinate object */
export interface Coordinate {
  lat: number;
  lng: number;
}

/** Where to show the map when the current position is unknown */
export interface FallbackView {
  /** Pins to show. If empty, the map stays where it is */
  positions: Coordinate[];
  /** What to tell the user */
  notice: string;
}

/** Map initialization options */
export interface MapInitOptions {
  center?: Coordinate;
  zoom?: number;
}

/** Pin marker options */
export interface PinMarkerOptions {
  radius?: number;
}

/** Popup options for a pin */
export interface PinPopupOptions {
  /** Shows a button to the detail page when set */
  onDetailClick?: () => void;
}
