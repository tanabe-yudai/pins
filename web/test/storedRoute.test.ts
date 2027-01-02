import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  KEEP_ROUTE_MINUTES,
  moveStop,
  proposeRoute,
  restoreRoute,
  storeRoute,
} from '../src/lib/route.ts';
import type { Stop } from '../src/types/index.ts';
import { AT_STORE, fixedAt, stop } from './routeFixtures.ts';

const stops = [stop('a', 2, 20), stop('b', -2, 20), fixedAt('evening', 1, 70)];
const NOW = Date.UTC(2027, 0, 2, 2, 0);
const MINUTE = 60_000;
const positions = new Map(stops.map(s => [s.id, s.position as NonNullable<Stop['position']>]));
/** Through the device: JSON, as encryptJson keeps it */
const keep = (route: ReturnType<typeof proposeRoute>) =>
  JSON.parse(JSON.stringify(storeRoute(route))) as unknown;

describe('storeRoute', () => {
  it('keeps no place of a pin and nothing but IDs, minutes and options', () => {
    // Not on the store's lines: the start and the end (the store) are kept, the pins are not
    const spread = [stop('a', 2, 20, 'delivery', 0.7), fixedAt('evening', 1, 70, -1.3)];
    const route = proposeRoute(spread, AT_STORE, NOW);
    const text = JSON.stringify(storeRoute(route));
    for (const s of spread) {
      const { lat, lng } = s.position as NonNullable<Stop['position']>;
      assert.ok(!text.includes(String(lat)) && !text.includes(String(lng)), s.id);
    }
    assert.ok(!text.includes('position'));
    const keys = new Set(storeRoute(route).stops.flatMap(s => Object.keys(s)));
    assert.deepEqual([...keys].sort(), [
      'due',
      'id',
      'kind',
      'readyIn',
      'registeredAt',
      'serviceMinutes',
    ]);
  });
});

describe('restoreRoute', () => {
  it('comes back with the same order, trips and times, and moves on as before', () => {
    const route = moveStop(proposeRoute(stops, AT_STORE, NOW), 'b', -1);
    const back = restoreRoute(keep(route), positions, NOW + 30 * MINUTE);
    assert.ok(back);
    assert.equal(back.createdAt, NOW);
    assert.equal(back.manual, true);
    assert.deepEqual(back.order, route.order);
    assert.deepEqual(back.timeline, route.timeline, 'the same times, not planned again');
    assert.deepEqual(back.trips, route.trips);
    assert.deepEqual([...back.stops.values()], [...route.stops.values()]);
    assert.deepEqual(back.options.exclude, route.options.exclude ?? new Set());
    // Moving again from the start kept gives what it gives without the device
    const [first, second] = route.order;
    assert.deepEqual(moveStop(back, second, -1).timeline, moveStop(route, second, -1).timeline);
    assert.deepEqual(back.order, [first, second]);
  });

  it('keeps the IDs unchecked', () => {
    const route = proposeRoute(stops, { ...AT_STORE, exclude: new Set(['a']) }, NOW);
    const back = restoreRoute(keep(route), positions, NOW);
    assert.deepEqual([...(back?.options.exclude ?? [])], ['a']);
    assert.deepEqual(back?.trips.excluded, ['a']);
  });

  it('brings back a pin that is gone without a place, and keeps the times', () => {
    const route = proposeRoute(stops, AT_STORE, NOW);
    const [first, second] = route.order;
    const without = new Map(positions);
    without.delete(first);
    const back = restoreRoute(keep(route), without, NOW);
    assert.ok(back);
    assert.equal(back.stops.get(first)?.position, null);
    assert.deepEqual(back.stops.get(second)?.position, positions.get(second));
    assert.deepEqual(back.order, route.order);
    assert.deepEqual(back.timeline, route.timeline);
  });

  it('is thrown away after 12 hours, or when made later than now', () => {
    const kept = keep(proposeRoute(stops, AT_STORE, NOW));
    assert.ok(restoreRoute(kept, positions, NOW + KEEP_ROUTE_MINUTES * MINUTE));
    assert.equal(restoreRoute(kept, positions, NOW + KEEP_ROUTE_MINUTES * MINUTE + 1), null);
    assert.equal(restoreRoute(kept, positions, NOW - MINUTE), null);
  });

  it('is thrown away when it is not a plan', () => {
    const kept = keep(proposeRoute(stops, AT_STORE, NOW)) as Record<string, unknown>;
    const storedStops = kept.stops as object[];
    const broken: unknown[] = [
      null,
      'text',
      {},
      { ...kept, version: 2 },
      { ...kept, createdAt: 'yesterday' },
      { ...kept, order: [1, 2] },
      { ...kept, order: ['unknown'] },
      { ...kept, stops: [{ id: 'a', kind: 'boat' }] },
      { ...kept, trips: { ...(kept.trips as object), later: null } },
      { ...kept, timeline: { visits: [] } },
      { ...kept, options: { start: { lat: 'north' } } },
      { ...kept, options: { ...(kept.options as object), speedKmh: 0 } },
      { ...kept, stops: storedStops.map(s => ({ ...s, serviceMinutes: 'long' })) },
      { ...kept, stops: storedStops.map(s => ({ ...s, serviceMinutes: -1 })) },
      { ...kept, stops: storedStops.map(s => ({ ...s, kind: 'boat' })) },
      { ...kept, stops: storedStops.map(s => ({ ...s, due: '12:00' })) },
      { ...kept, order: [...(kept.order as string[])].reverse() },
    ];
    for (const value of broken) {
      assert.equal(restoreRoute(value, positions, NOW), null, JSON.stringify(value)?.slice(0, 60));
    }
  });
});
