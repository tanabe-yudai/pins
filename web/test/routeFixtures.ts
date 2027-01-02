/**
 * Made-up stops around a made-up store, for tests and measurements. No real customer data.
 */
import { createRandom } from '../src/lib/route.ts';
import type { Coordinate, Stop } from '../src/types/index.ts';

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
