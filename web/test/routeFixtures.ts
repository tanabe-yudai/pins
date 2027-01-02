/**
 * Made-up stops around a made-up store, for tests and measurements. No real customer data.
 */
import { createRandom, planTrips, score } from '../src/lib/route.ts';
import type { Coordinate, Problem, RouteOptions, Stop } from '../src/types/index.ts';

/** A point chosen only for being on land in Japan; nothing is known about it */
export const FAKE_STORE: Coordinate = { lat: 35.0, lng: 135.0 };

/** Move by km to the north and east */
export function offset(origin: Coordinate, northKm: number, eastKm: number): Coordinate {
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.cos((origin.lat * Math.PI) / 180);
  return { lat: origin.lat + northKm / kmPerDegLat, lng: origin.lng + eastKm / kmPerDegLng };
}

export interface FixtureOptions {
  /** Share of stops that collect dishes */
  pickupShare: number;
  /** Share of deliveries at a time agreed with the customer (時間指定); the rest have none */
  timedShare: number;
  /** Share of those agreed times already past */
  overdueShare: number;
  /** Stops lie within this radius of the store */
  radiusKm: number;
}

/**
 * n stops. Some deliveries have an agreed time within about 6 minutes per stop; the others have
 * none (時間指定なし). Orders were placed within the last 40 minutes.
 */
export function makeStops(
  seed: number,
  n: number,
  {
    pickupShare = 0.25,
    timedShare = 0.3,
    overdueShare = 0.1,
    radiusKm = 1.5,
  }: Partial<FixtureOptions> = {}
): Stop[] {
  const random = createRandom(seed);
  return Array.from({ length: n }, (_, i) => {
    const angle = random() * 2 * Math.PI;
    const distance = Math.sqrt(random()) * radiusKm;
    const position = offset(FAKE_STORE, distance * Math.sin(angle), distance * Math.cos(angle));
    const pickup = random() < pickupShare;
    const timed = !pickup && random() < timedShare;
    const overdue = timed && random() < overdueShare;
    return {
      id: `o${i + 1}`,
      position,
      kind: pickup ? 'pickup' : 'delivery',
      due: !timed ? null : overdue ? -random() * 10 : 15 + random() * (6 * n),
      registeredAt: pickup ? null : -random() * 40,
      serviceMinutes: pickup ? 1.5 : 3,
      // Pickups delivered 30–90 minutes ago are ready
      readyIn: pickup ? -random() * 60 : null,
    };
  });
}

/** Start and end at the store */
export const AT_STORE = { start: FAKE_STORE, end: FAKE_STORE };

/** 1 km at 15 km/h with the detour factor 1.3, in minutes */
export const KM = 5.2;

/** A stop east (and north) of the store; 3 minutes to serve */
export function stop(
  id: string,
  eastKm: number,
  due: number | null,
  kind: Stop['kind'] = 'delivery',
  northKm = 0
): Stop {
  return {
    id,
    position: offset(FAKE_STORE, northKm, eastKm),
    kind,
    due,
    registeredAt: null,
    serviceMinutes: 3,
    readyIn: null,
  };
}

/** 時間指定: a time agreed with the customer */
export const fixedAt = (id: string, eastKm: number, due: number, northKm = 0): Stop =>
  stop(id, eastKm, due, 'delivery', northKm);

/** 時間指定なし: no time, ordered at registeredAt */
export const anytime = (
  id: string,
  eastKm: number,
  northKm = 0,
  registeredAt: number | null = null
): Stop => ({ ...stop(id, eastKm, null, 'delivery', northKm), registeredAt });

/** n stops without a time on a circle around the store: a trip of well over an hour */
export const ring = (n: number, radiusKm = 2.5): Stop[] =>
  Array.from({ length: n }, (_, k) =>
    anytime(
      `r${k + 1}`,
      radiusKm * Math.cos((2 * Math.PI * k) / n),
      radiusKm * Math.sin((2 * Math.PI * k) / n),
      -n + k
    )
  );

export const ids = (plan: { visits: { id: string }[] }) => plan.visits.map(v => v.id);

export const near = (a: number, b: number, tolerance = 0.05) => Math.abs(a - b) < tolerance;

/** One trip, without sending fixed times far ahead to later trips */
export const planRoute = (stops: Stop[], options: Partial<RouteOptions> = {}) =>
  planTrips(stops, { horizonMinutes: Infinity, ...options }).current;

/** Minutes late at agreed times over this trip and the later trips */
export const totalLate = (trips: ReturnType<typeof planTrips>) =>
  trips.current.late + trips.later.reduce((sum, trip) => sum + trip.plan.late, 0);

/** Every order, for checking the solvers on small cases */
export function bruteForce(problem: Problem) {
  let best = { order: [] as number[], cost: Infinity, late: Infinity };
  const visit = (order: number[], left: number[]) => {
    if (left.length === 0) {
      const { cost, late } = score(problem, order);
      if (cost < best.cost) best = { order: [...order], cost, late };
      return;
    }
    for (const k of left)
      visit(
        [...order, k],
        left.filter(x => x !== k)
      );
  };
  visit([], [...Array(problem.n).keys()]);
  return best;
}
