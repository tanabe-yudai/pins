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

// Route Types

/**
 * Types of the route planner (lib/route.ts). Times are in minutes from a fixed origin: "now" for
 * deliveries, the start of the day for visits. The planner never reads a clock.
 */

/** What kind of visit a stop is */
export type StopKind =
  /** Bring food (待機中 / 配達中) */
  | 'delivery'
  /** Collect the dishes (出前済 → 下げ膳). No time target */
  | 'pickup'
  /** Call on someone (訪問記録). With an appointment, or a candidate for one */
  | 'visit';

export interface Stop {
  /** Pin ID in Pins */
  id: string;
  /** null or invalid (NaN, 0/0) when the pin has no usable position */
  position: Coordinate | null;
  kind: StopKind;
  /**
   * The time agreed with the customer (時間指定, or the end of an appointment window): arriving
   * more than earlyMinutes before it is not allowed (the driver waits), and lateness costs.
   * null = no time (時間指定なし): wherever it fits best. Pickups never have one
   */
  due: number | null;
  /**
   * When the order was placed (≤ departAt). Between two orders of about the same detour, the one
   * placed first goes first, and it is chosen first when there are more than maxStops. null = unknown
   */
  registeredAt: number | null;
  /** Minutes spent at the stop (handing over, payment, the visit itself) */
  serviceMinutes: number;
  /**
   * Minutes until the stop may be visited; null or ≤ 0 = now. For pickups: the time of 出前済
   * plus the time to eat, so that dishes just delivered are not collected at once
   */
  readyIn: number | null;
}

export interface RouteOptions {
  /** Where the trip starts (current position); null = at its first stop */
  start: Coordinate | null;
  /** Where the trip ends (the store); null = at its last stop */
  end: Coordinate | null;
  /** When the trip starts */
  departAt: number;
  /** Average speed on the road, km/h */
  speedKmh: number;
  /** Road distance / straight-line distance */
  detourFactor: number;
  /**
   * Cost of 1 minute late at an agreed time, in minutes of the trip. By default so large that
   * agreed times come first (STRICT_LATE_WEIGHT)
   */
  lateWeight: number;
  /** A fixed time may be reached at most this many minutes early; before that the driver waits */
  earlyMinutes: number;
  /** Fixed times further than this after departAt go to a later trip (Infinity: never) */
  horizonMinutes: number;
  /** Largest number of stops solved exactly */
  exactLimit: number;
  /** Most stops in one trip; the rest wait (deliveries first, then the pickups waiting longest) */
  maxStops: number;
  /** IDs that the user unchecked, such as the orders of another driver */
  exclude: ReadonlySet<string>;
  /** Seed of the local search, so that results are reproducible */
  seed: number;
}

/** Travel times between the stops, in minutes */
export interface TravelTimes {
  /** between[i][j]: from stop i to stop j */
  between: number[][];
  /** From the start to each stop; all 0 without a start */
  fromStart: number[];
  /** From each stop to the end; all 0 without an end */
  toEnd: number[];
}

/** The numbers that the solvers work on; stops are indices 0..n-1 */
export interface Problem {
  n: number;
  travel: TravelTimes;
  hasStart: boolean;
  startTime: number;
  service: number[];
  /** Infinity when there is no target */
  due: number[];
  /** -Infinity when the stop may be reached at any time */
  earliest: number[];
  /** Cost of 1 minute late at this stop: 0 without an agreed time */
  weight: number[];
}

export interface Score {
  /** Minutes on the road, including the way back to the end */
  travel: number;
  /** Minutes waiting for fixed times */
  wait: number;
  /** Minutes late at agreed times, summed. Stops without one are never late */
  late: number;
  /** When the trip ends: back at the end, or done at the last stop */
  finish: number;
  /** finish + weighted lateness: what the solvers minimize */
  cost: number;
}

export type Method = 'none' | 'exact' | 'heuristic';

export interface VisitPlan {
  id: string;
  arrival: number;
  /** Start of the service; later than arrival when waiting */
  start: number;
  wait: number;
  /** Minutes late at arrival; 0 when on time or without a target */
  late: number;
}

export interface RoutePlan extends Score {
  startTime: number;
  visits: VisitPlan[];
  method: Method;
}

export interface LaterTrip {
  /**
   * Latest departure from the store at which every fixed time of this trip and of the trips
   * after it is kept; when that is impossible, the earliest possible departure. null when there
   * is no store to leave from: the timeline of plan is then not known, only its order (by the
   * agreed time) and the agreed times mean something
   */
  departBy: number | null;
  /** Whether every fixed time is kept when leaving at departBy */
  onTime: boolean;
  plan: RoutePlan;
}

/** Minutes at each stop, in the order visited */
export interface Timeline {
  arrival: number[];
  start: number[];
  wait: number[];
  late: number[];
}

export interface TripsPlan {
  /** The trip that starts at departAt */
  current: RoutePlan;
  /** Fixed times beyond the horizon, in later trips from the end (the store) */
  later: LaterTrip[];
  /** Unchecked by the user */
  excluded: string[];
  /** No usable position */
  skipped: string[];
  /** Not ready yet, or more than maxStops */
  deferred: string[];
}

/** A plan on screen, kept until the user asks for a new one */
export interface ProposedRoute {
  /** Epoch milliseconds: minute 0 of the stops and of the plans */
  createdAt: number;
  options: Partial<RouteOptions>;
  stops: Map<string, Stop>;
  trips: TripsPlan;
  /** IDs of this trip in the order on screen, which the user may have changed */
  order: string[];
  /** Arrivals in that order */
  timeline: RoutePlan;
  /** Whether the user changed the order */
  manual: boolean;
}

/**
 * A plan as kept on this device, so that it survives the page being loaded again (back from the
 * map app). Only IDs, minutes and options: the places of the pins come from the pins loaded
 */
export interface StoredRoute {
  version: 1;
  createdAt: number;
  /** As in ProposedRoute, with the unchecked IDs as a list */
  options: Omit<Partial<RouteOptions>, 'exclude'> & { exclude?: string[] };
  stops: Omit<Stop, 'position'>[];
  trips: TripsPlan;
  order: string[];
  timeline: RoutePlan;
  manual: boolean;
}

/** A plan read from this device (lib/routeSettings.ts) */
export interface KeptRoutePlan {
  value: unknown;
  /** Remove it from the device when it is no good, unless another tab saved one since */
  discard: () => void;
}

/** What a route page keeps on this device for the use case of the store */
export interface RouteSettings {
  /** Where trips end and later trips start, such as the store. null until the user sets it */
  home: Coordinate | null;
  /** IDs of the pins that the user unchecked, such as those of another driver */
  excluded: string[];
}
