import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { keepStops, moveStop, proposeRoute, rescheduleLater } from '../src/lib/route.ts';
import { AT_STORE, fixedAt, ids, stop } from './routeFixtures.ts';

const stops = [stop('a', 2, 20), stop('b', -2, 20), fixedAt('evening', 1, 70)];
const NOW = Date.UTC(2027, 0, 2, 2, 0);

describe('proposeRoute', () => {
  it('keeps the trips as planned, with the time it was made', () => {
    const route = proposeRoute(stops, AT_STORE, NOW);
    assert.equal(route.createdAt, NOW);
    assert.deepEqual(route.order, ids(route.trips.current));
    assert.equal(route.timeline, route.trips.current);
    assert.equal(route.manual, false);
  });
});

describe('moveStop', () => {
  it('times a stop moved by hand again, and the later trips that leave when it is back', () => {
    const route = proposeRoute(stops, AT_STORE, NOW);
    const [first, second] = route.order;
    const moved = moveStop(route, second, -1);
    assert.deepEqual(moved.order, [second, first]);
    assert.equal(moved.manual, true);
    assert.deepEqual(ids(moved.timeline), [second, first]);
    const later = rescheduleLater(stops, route.trips.later, moved.timeline.finish, AT_STORE);
    assert.deepEqual(
      moved.trips.later.map(trip => trip.departBy),
      later.map(trip => trip.departBy)
    );
    assert.deepEqual(route.order, [first, second], 'the plan before is not changed');
  });

  it('times the later trip again from when this trip is back after the move', () => {
    const around = [stop('a', 3, null), stop('b', 0, null, 'delivery', 3), stop('c', -3, null)];
    const list = [...around, fixedAt('evening', 1, 95)];
    const route = proposeRoute(list, AT_STORE, NOW);
    assert.deepEqual(route.order, ['a', 'b', 'c']);
    assert.equal(route.trips.later[0].onTime, true);
    const moved = moveStop(route, 'b', -1);
    assert.ok(moved.timeline.finish > route.timeline.finish, 'this trip is now longer');
    assert.equal(moved.trips.later[0].onTime, false, 'back too late to leave in time');
    assert.deepEqual(
      moved.trips.later,
      rescheduleLater(list, route.trips.later, moved.timeline.finish, AT_STORE)
    );
  });

  it('does not move the first stop up or the last down', () => {
    const route = proposeRoute(stops, AT_STORE, NOW);
    assert.equal(moveStop(route, route.order[0], -1), route);
    assert.equal(moveStop(route, route.order.at(-1) as string, 1), route);
    assert.equal(moveStop(route, 'unknown', 1), route);
  });
});

describe('keepStops', () => {
  it('drops the stops that are gone, in the same order, and keeps a plan with all of them', () => {
    const route = proposeRoute(stops, AT_STORE, NOW);
    const [first, second] = route.order;
    assert.equal(keepStops(route, new Set([first, second, 'evening'])), route);
    const kept = keepStops(route, new Set([second, 'evening']));
    assert.deepEqual(kept.order, [second]);
    assert.deepEqual(ids(kept.timeline), [second]);
    assert.equal(kept.manual, false);
  });

  it('drops a later stop that is gone, and times its trip again in the same order', () => {
    const far = [fixedAt('east', 3, 90), fixedAt('west', -3, 90), stop('here', 1, 20)];
    const route = proposeRoute(far, AT_STORE, NOW);
    assert.equal(route.trips.later.length, 1);
    const [first, second] = ids(route.trips.later[0].plan);
    const kept = keepStops(route, new Set(['here', second]));
    assert.deepEqual(ids(kept.trips.later[0].plan), [second]);
    assert.ok(kept.trips.later[0].plan.late < 1e-9, 'on time alone');
    assert.notEqual(first, second);
    const none = keepStops(route, new Set(['here']));
    assert.equal(none.trips.later.length, 0, 'an empty trip is dropped');
  });
});
