import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planTrips, rescheduleLater, STRICT_LATE_WEIGHT } from '../src/lib/route.ts';
import type { Stop } from '../src/types/index.ts';
import {
  anytime,
  AT_STORE,
  FAKE_STORE,
  fixedAt,
  ids,
  KM,
  makeStops,
  near,
  offset,
  planRoute,
  ring,
  stop,
  totalLate,
} from './routeFixtures.ts';

describe('planTrips', () => {
  describe('one trip', () => {
    it('plans nothing for no stops', () => {
      const { current, later } = planTrips([], AT_STORE);
      assert.deepEqual(current.visits, []);
      assert.equal(current.travel, 0);
      assert.deepEqual(later, []);
    });

    it('goes to a single stop and back, and says when it is back', () => {
      const plan = planRoute([anytime('a', 1)], AT_STORE);
      assert.deepEqual(ids(plan), ['a']);
      assert.ok(near(plan.visits[0].arrival, KM));
      assert.ok(near(plan.travel, 2 * KM));
      assert.ok(
        near(plan.finish, 2 * KM + 3),
        'back at the store after the way back and 3 minutes there'
      );
    });

    it('visits two orders at the same place one after the other', () => {
      const plan = planRoute([anytime('a', 1), anytime('far', -1), anytime('b', 1)], AT_STORE);
      const order = ids(plan);
      assert.equal(Math.abs(order.indexOf('a') - order.indexOf('b')), 1);
      const [first, second] = plan.visits.filter(v => v.id !== 'far');
      assert.ok(Math.abs(second.arrival - first.arrival - 3) < 1e-9);
    });

    it('puts an order whose time cannot be kept first, even if another is nearer', () => {
      // Already past
      const overdue = planRoute([anytime('near', -0.5), fixedAt('overdue', 1, -10)], AT_STORE);
      assert.deepEqual(ids(overdue), ['overdue', 'near']);
      assert.ok(overdue.visits[0].late > 10, 'lateness includes the minutes already past');

      // Too far to arrive in time: go there first
      const far = planRoute([fixedAt('far', 10, 35), anytime('x', 1)], AT_STORE);
      assert.deepEqual(ids(far), ['far', 'x']);
      assert.ok(far.visits[0].late > 0);
    });

    it('works without a start or an end', () => {
      const plan = planRoute([anytime('a', 0), anytime('b', 1), anytime('c', 2)]);
      assert.equal(plan.visits[0].arrival, 0, 'the first stop is where the route starts');
      assert.ok(near(plan.travel, 2 * KM), 'a → b → c, with no way back');
    });

    it('never counts pickups or orders without a target as late', () => {
      const plan = planRoute([stop('pickup', 3, -100, 'pickup'), stop('free', -3, null)], AT_STORE);
      assert.equal(plan.late, 0);
    });

    it('leaves out orders without a usable position, and says which', () => {
      const bad: Stop[] = [
        { ...stop('null', 0, 10), position: null },
        { ...stop('nan', 0, 10), position: { lat: NaN, lng: 135 } },
        { ...stop('zero', 0, 10), position: { lat: 0, lng: 0 } },
        { ...stop('out', 0, 10), position: { lat: 135, lng: 35 } },
      ];
      const trips = planTrips([anytime('ok', 1), ...bad], AT_STORE);
      assert.deepEqual(ids(trips.current), ['ok']);
      assert.deepEqual(trips.skipped, ['null', 'nan', 'zero', 'out']);
    });

    it('places every stop exactly once: in a trip, or in a list', () => {
      for (const n of [5, 12, 13, 20, 30]) {
        const trips = planTrips(makeStops(n, n), AT_STORE);
        const placed = [
          ...ids(trips.current),
          ...trips.later.flatMap(t => ids(t.plan)),
          ...trips.deferred,
          ...trips.skipped,
        ];
        assert.deepEqual(
          placed.sort(),
          makeStops(n, n)
            .map(s => s.id)
            .sort()
        );
      }
    });

    it('makes one trip, and waits for a time that comes later, when the horizon is unlimited', () => {
      const trips = planTrips(
        [anytime('a', 1), anytime('b', -1), anytime('c', 0.5), fixedAt('late', 0, 200)],
        { ...AT_STORE, horizonMinutes: Infinity }
      );
      assert.deepEqual(trips.later, []);
      assert.equal(trips.current.visits.length, 4);
      const kept = trips.current.visits.find(v => v.id === 'late');
      assert.ok(
        kept && kept.start >= 190 - 1e-9 && kept.late === 0,
        'waits until 10 minutes before'
      );
      for (const v of trips.current.visits) assert.ok(Number.isFinite(v.arrival));
    });

    it('plans exactly up to exactLimit stops, and approximately beyond it', () => {
      const method = (n: number) => planTrips(makeStops(n, n), AT_STORE).current.method;
      assert.equal(method(1), 'none');
      assert.equal(method(12), 'exact');
      assert.equal(method(13), 'heuristic');
    });

    it('gives the same plan for the same seed', () => {
      const stops = makeStops(42, 20);
      const a = planTrips(stops, { ...AT_STORE, seed: 7, horizonMinutes: Infinity });
      const b = planTrips(stops, { ...AT_STORE, seed: 7, horizonMinutes: Infinity });
      assert.deepEqual(a, b);
    });

    it('rejects a speed or a detour factor that is not positive, and a time that is not finite', () => {
      const stops = [stop('a', 1, 30), stop('b', -1, 30)];
      for (const options of [
        { speedKmh: 0 },
        { speedKmh: -15 },
        { speedKmh: NaN },
        { detourFactor: 0 },
        { departAt: Infinity },
        { earlyMinutes: NaN },
      ]) {
        assert.throws(() => planTrips(stops, { ...AT_STORE, ...options }), RangeError);
      }
    });

    it('keeps a stop whose service time is broken', () => {
      const trips = planTrips(
        [stop('ok', 1, 30), { ...stop('broken', 2, 45), serviceMinutes: NaN }],
        AT_STORE
      );
      assert.deepEqual(ids(trips.current).sort(), ['broken', 'ok']);
    });
  });

  describe('fixed times (時間指定)', () => {
    it('does not arrive too early: waits, or does something else first', () => {
      const alone = planRoute([fixedAt('f', 1, 40)], AT_STORE);
      assert.ok(near(alone.visits[0].arrival, KM));
      assert.ok(near(alone.visits[0].start, 30), 'waits until 10 minutes before the time');
      assert.ok(near(alone.wait, 30 - KM));

      const withOther = planRoute([fixedAt('f', 1, 40), anytime('s', -1)], AT_STORE);
      assert.deepEqual(
        ids(withOther),
        ['s', 'f'],
        'the other order fills the time instead of waiting'
      );
      assert.ok(withOther.visits[1].start >= 30 - 1e-9);
      assert.ok(withOther.wait < alone.wait);
    });

    it('puts an order without a time where it adds the least detour', () => {
      const plan = planRoute([fixedAt('A', 2, 20), fixedAt('B', 4, 45), anytime('X', 3)], AT_STORE);
      assert.deepEqual(ids(plan), ['A', 'X', 'B'], 'on the way between the two agreed times');
      assert.equal(plan.late, 0);
    });

    it('keeps an agreed time rather than save distance or waiting', () => {
      const distance = planRoute([anytime('free', -1), fixedAt('fixed', 1, 6)], AT_STORE);
      assert.deepEqual(ids(distance), ['fixed', 'free']);
      assert.equal(distance.late, 0);

      const waiting = planRoute([fixedAt('A', 1, 19), anytime('B', -1.042)], AT_STORE);
      assert.deepEqual(ids(waiting), ['A', 'B']);
      assert.equal(waiting.late, 0);

      // A visit with an appointment, a long stay and a wider window (earlyMinutes): waits for the
      // time instead of being a minute late
      const stay = (s: Stop): Stop => ({ ...s, serviceMinutes: 60 });
      const appointment: Stop = { ...fixedAt('A', -0.6, 95, 2.1), kind: 'visit' };
      const wide = planRoute([stay(appointment), stay(anytime('B', 0.9, -2.2))], {
        ...AT_STORE,
        earlyMinutes: 30,
        lateWeight: STRICT_LATE_WEIGHT,
      });
      assert.deepEqual(ids(wide), ['A', 'B']);
      assert.equal(wide.late, 0);
    });

    it('between two ways round the same loop, serves first those who ordered first', () => {
      // A (east), B (north), C (west): A → B → C and C → B → A are equally long
      const loop = (a: number, b: number, c: number) => [
        anytime('A', 1, 0, a),
        anytime('B', 0, 1, b),
        anytime('C', -1, 0, c),
      ];
      assert.deepEqual(ids(planRoute(loop(-30, -5, -20), AT_STORE)), ['A', 'B', 'C']);
      assert.deepEqual(ids(planRoute(loop(-20, -5, -30), AT_STORE)), ['C', 'B', 'A']);
    });

    it('does not go the other way round when it ends later or makes an agreed time late', () => {
      // The other way serves A (ordered first) first, but it waits for A's time: back 2 minutes later
      const waits = planTrips(
        [
          { ...fixedAt('A', 0, 12), registeredAt: -20 },
          anytime('B', 0, 0, -10),
          fixedAt('C', 10.5, 62),
        ],
        AT_STORE
      );
      assert.deepEqual(ids(waits.current), ['B', 'A']);
      assert.ok(waits.later[0].onTime, 'and the next trip can still leave in time');
      // The other way is only a minute longer, but late at A
      const late = planRoute(
        [
          { ...fixedAt('A', 0, 3), registeredAt: -5 },
          { ...anytime('B', 0, 0, -30), serviceMinutes: 3.02 },
        ],
        AT_STORE
      );
      assert.deepEqual(ids(late), ['A', 'B']);
    });
  });

  describe('choosing the stops', () => {
    it('leaves out the orders the user unchecked, and does not count their times', () => {
      const trips = planTrips([anytime('a', 1), anytime('b', -1), anytime('c', 0.5)], {
        ...AT_STORE,
        exclude: new Set(['b']),
      });
      assert.deepEqual(ids(trips.current).sort(), ['a', 'c']);
      assert.deepEqual(trips.excluded, ['b']);

      const stops = [...ring(10), fixedAt('off', 1, 65), fixedAt('F', -1, 75)];
      const fixed = planTrips(stops, { ...AT_STORE, exclude: new Set(['off']) });
      assert.deepEqual(fixed.excluded, ['off']);
      assert.ok(ids(fixed.current).includes('F'));
      assert.ok(!ids(fixed.current).includes('off'));
      assert.ok(totalLate(fixed) < 1e-6);
    });

    it('does not collect dishes just delivered, and says they wait', () => {
      const justDelivered = { ...stop('just', 0, null, 'pickup'), readyIn: 29 };
      const trips = planTrips(
        [justDelivered, stop('b', 1, 30), { ...stop('old', 0.5, null, 'pickup'), readyIn: -40 }],
        AT_STORE
      );
      assert.deepEqual(ids(trips.current).sort(), ['b', 'old']);
      assert.deepEqual(trips.deferred, ['just']);
    });

    it('collects dishes that are ready exactly now', () => {
      const trips = planTrips([{ ...stop('now', 0, null, 'pickup'), readyIn: 0 }], AT_STORE);
      assert.deepEqual(ids(trips.current), ['now']);
    });

    it('plans at most maxStops: deliveries first, then the pickups waiting longest', () => {
      const deliveries = Array.from({ length: 5 }, (_, i) => stop(`d${i}`, i * 0.2, 30 + i));
      const pickups = Array.from({ length: 175 }, (_, i) => ({
        ...stop(`p${i}`, -(i % 17) * 0.1, null, 'pickup'),
        readyIn: -i,
      }));
      const trips = planTrips([...pickups, ...deliveries], AT_STORE);
      const visited = new Set(ids(trips.current));
      assert.equal(visited.size, 20);
      for (const d of deliveries) assert.ok(visited.has(d.id));
      for (let i = 174; i >= 160; i--) assert.ok(visited.has(`p${i}`), `p${i} has waited longer`);
      assert.equal(trips.deferred.length, 160);
    });

    it('with more than maxStops: agreed times, then those who ordered first, then pickups', () => {
      const free = Array.from({ length: 20 }, (_, i) => anytime(`f${i}`, 0.1 * i, 0, -i));
      const withTime = planTrips([...free, fixedAt('fixed', 0.5, 31)], AT_STORE);
      assert.ok(ids(withTime.current).includes('fixed'));
      assert.deepEqual(withTime.deferred, ['f0'], 'the one ordered last waits');
      const pickups = Array.from({ length: 20 }, (_, i) => ({
        ...stop(`p${i}`, 0.1 * i, null, 'pickup'),
        readyIn: -i,
      }));
      assert.ok(
        ids(planTrips([...pickups, anytime('no-time', 0.3)], AT_STORE).current).includes('no-time')
      );
    });
  });

  describe('later trips', () => {
    it('sends fixed times far ahead to a later trip, with the time to leave', () => {
      const trips = planTrips([anytime('now', -1), fixedAt('evening', 1, 420)], AT_STORE);
      assert.deepEqual(ids(trips.current), ['now']);
      assert.equal(trips.current.wait, 0, 'no waiting hours in this trip');
      assert.equal(trips.later.length, 1);
      const [later] = trips.later;
      assert.deepEqual(ids(later.plan), ['evening']);
      assert.ok(later.onTime);
      assert.ok(near(later.departBy as number, 420 - KM, 0.1), 'leave just in time from the store');
      assert.ok(near(later.plan.visits[0].arrival, 420, 0.1));
    });

    it('keeps a fixed time beyond the horizon in a later trip, when that trip is on time', () => {
      const stops = [anytime('a', 0.5), anytime('b', -0.5), fixedAt('F', 1, 90)];
      const trips = planTrips(stops, AT_STORE);
      assert.deepEqual(ids(trips.current), ['a', 'b']);
      assert.deepEqual(
        trips.later.flatMap(t => ids(t.plan)),
        ['F']
      );
      assert.ok(trips.later[0].onTime);
      assert.equal(trips.current.wait, 0, 'no waiting at the door in this trip');
    });

    it('treats a fixed time exactly at the horizon as part of this trip', () => {
      const trips = planTrips([fixedAt('A', 1, 60), fixedAt('B', -1, 61)], AT_STORE);
      assert.deepEqual(ids(trips.current), ['A']);
      assert.deepEqual(
        trips.later.flatMap(t => ids(t.plan)),
        ['B']
      );
    });

    it('keeps every order without a time in this trip, however many agreed times there are', () => {
      const free = Array.from({ length: 8 }, (_, i) => anytime(`free${i}`, 0.3 * (i - 4), 0.5, -i));
      const timed = [fixedAt('soon', 1, 15), fixedAt('evening', 1, 300), fixedAt('night', -1, 420)];
      const trips = planTrips([...free, ...timed], AT_STORE);
      for (const f of free) assert.ok(ids(trips.current).includes(f.id), f.id);
      assert.deepEqual(trips.later.flatMap(t => ids(t.plan)).sort(), ['evening', 'night']);
      assert.deepEqual(trips.deferred, []);
    });

    it('groups later fixed times within an hour into one trip', () => {
      const trips = planTrips(
        [fixedAt('e1', 1, 300), fixedAt('e2', -1, 330), fixedAt('n1', 0.5, 600)],
        AT_STORE
      );
      assert.deepEqual(
        trips.later.map(trip => ids(trip.plan).sort()),
        [['e1', 'e2'], ['n1']]
      );
      assert.ok(trips.later.every(trip => trip.onTime));

      // At most maxStops in one trip
      const crowded = planTrips(
        [fixedAt('e1', 1, 300), fixedAt('e2', -1, 310), fixedAt('e3', 0.5, 320)],
        { ...AT_STORE, maxStops: 2 }
      );
      assert.deepEqual(
        crowded.later.map(trip => ids(trip.plan).length),
        [2, 1]
      );
    });

    it('chains the later trips: each leaves after the one before is back, early enough for the next', () => {
      const trips = planTrips([fixedAt('A', 6, 90), fixedAt('B', -6, 151)], AT_STORE);
      assert.equal(trips.later.length, 2);
      assert.ok(trips.later.every(trip => trip.onTime && trip.plan.late < 1e-6));
      assert.ok((trips.later[1].departBy as number) >= trips.later[0].plan.finish - 1e-9);
    });

    it('orders a later trip so that it can be on time, even when another order ends sooner', () => {
      const far = planTrips([fixedAt('A', 15, 90), fixedAt('B', 11, 110)], AT_STORE);
      assert.equal(far.later.length, 1);
      assert.ok(far.later[0].onTime);
      assert.deepEqual(ids(far.later[0].plan), ['A', 'B']);
      assert.ok(near(far.later[0].departBy as number, 8.31, 0.05));

      const close = planTrips([fixedAt('A', 0.2, 90), fixedAt('B', 1.36, 91)], AT_STORE);
      assert.deepEqual(ids(close.later[0].plan), ['A', 'B']);
      assert.ok(close.later[0].onTime && close.later[0].plan.late < 1e-6);
    });

    it('does not put stops that are not ready into a later trip', () => {
      const trips = planTrips(
        [{ ...fixedAt('A', 1, 90), readyIn: 90 }, fixedAt('B', -1, 95)],
        AT_STORE
      );
      assert.deepEqual(trips.deferred, ['A']);
      assert.deepEqual(
        trips.later.map(t => ids(t.plan)),
        [['B']]
      );
      assert.ok(trips.later[0].onTime);
    });

    it('counts the way back to the store when this trip has no stops', () => {
      const away = { start: offset(FAKE_STORE, 0, 10), end: FAKE_STORE };
      // Back at the store after 52 minutes: a later trip would be late for X at 65, so X is served
      // on the way. Without counting the way back, it would seem to leave in time (at 49)
      const trips = planTrips([fixedAt('X', 3, 65)], away);
      assert.deepEqual(ids(trips.current), ['X']);
      assert.deepEqual(trips.later, []);
      assert.ok(trips.current.late < 1e-6);
      // At 75 the later trip leaves in time, after being back
      const evening = planTrips([fixedAt('X', 3, 75)], away);
      assert.deepEqual(ids(evening.current), []);
      assert.ok(evening.later[0].onTime);
      assert.ok((evening.later[0].departBy as number) >= 10 * KM - 0.1, 'not before being back');
    });
  });

  describe('fixed times beyond the horizon when this trip is long (時間優先)', () => {
    it('keeps in this trip a fixed time that a later trip could only reach late', () => {
      const stops = [...ring(10), fixedAt('F', 1, 75)];
      const trips = planTrips(stops, AT_STORE);
      assert.ok(trips.current.finish > 75, 'this trip is back after the agreed time');
      assert.ok(ids(trips.current).includes('F'));
      assert.deepEqual(trips.later, []);
      assert.ok(totalLate(trips) < 1e-6);
    });

    it('moves the earliest fixed times first, and only those it needs', () => {
      const stops = [...ring(8), fixedAt('F1', 1, 70), fixedAt('F2', -1, 200)];
      const trips = planTrips(stops, AT_STORE);
      assert.ok(ids(trips.current).includes('F1'));
      assert.deepEqual(
        trips.later.flatMap(trip => ids(trip.plan)),
        ['F2']
      );
      assert.ok(trips.later[0].onTime);
      assert.ok(totalLate(trips) < 1e-6);
    });

    it('is late by no more than it must be, in either trip, when neither is on time', () => {
      // 12 km away: 62 minutes from the store, and G must come first
      const stops = [fixedAt('G', -3, 20), fixedAt('F', 12, 65)];
      const trips = planTrips(stops, AT_STORE);
      const merged = planTrips(stops, { ...AT_STORE, horizonMinutes: Infinity });
      assert.ok(totalLate(trips) > 1, 'F cannot be on time');
      assert.ok(totalLate(trips) <= totalLate(merged) + 1e-6);
      assert.ok(near(totalLate(trips), 15 * KM + 3 * KM + 3 - 65, 0.3), 'G, then straight to F');
    });

    it('puts it in a full trip of 20, and the stop without a time ordered last waits', () => {
      const trips = planTrips([...ring(20), fixedAt('F', 1, 70)], AT_STORE);
      assert.equal(trips.current.visits.length, 20);
      assert.ok(ids(trips.current).includes('F'));
      assert.deepEqual(trips.later, []);
      assert.deepEqual(trips.deferred, ['r20'], 'ordered last (registeredAt), so it waits');
      assert.ok(totalLate(trips) < 1e-6);
    });

    it('is never later at agreed times than one trip, unless every later trip is on time', () => {
      // Up to 13 stops without a time and 3 fixed times far ahead: the heuristic solver too
      for (let seed = 1; seed <= 12; seed++) {
        const n = 5 + (seed % 9);
        const around = makeStops(seed, n, { pickupShare: 0, timedShare: 0, radiusKm: 2.5 });
        const fixed = [65, 100, 140].map((due, k) => fixedAt(`F${k}`, 1.5 - k, due + seed, k - 1));
        const stops = [...around, ...fixed.slice(0, 1 + (seed % 3))];
        const trips = planTrips(stops, AT_STORE);
        const merged = planTrips(stops, { ...AT_STORE, horizonMinutes: Infinity });
        const split = trips.later.length > 0 && trips.later.every(trip => trip.plan.late <= 1e-6);
        assert.ok(split || totalLate(trips) <= totalLate(merged) + 1e-6, `seed ${seed}`);
      }

      // Times that nobody can keep: moving more of them into this trip may make it less late
      const impossible = (seed: number, n: number, options = {}) =>
        makeStops(seed, n, options).map((s, i) => ({
          ...s,
          kind: 'delivery' as const,
          readyIn: null,
          due: i === n - 1 ? 61 : 10 + 4 * i,
          serviceMinutes: 3,
        }));
      const crowded = [...impossible(122, 13), fixedAt('Z', 0, 240)];
      const around = impossible(1179, 12, { radiusKm: 4 }).slice(0, 11);
      const early = [fixedAt('B', -0.1, 80), ...around, fixedAt('A', 0.1, 60)];
      for (const [stops, options] of [
        [crowded, AT_STORE],
        [early, { ...AT_STORE, earlyMinutes: 100 }],
      ] as const) {
        const trips = planTrips(stops, options);
        const merged = planTrips(stops, { ...options, horizonMinutes: Infinity });
        assert.ok(totalLate(trips) <= totalLate(merged) + 1e-6);
      }
    });
  });

  describe('without a store', () => {
    const away = { start: FAKE_STORE, end: null };

    it('still keeps fixed times far ahead out of this trip, with no time to leave', () => {
      const trips = planTrips([fixedAt('A', 2, 60), fixedAt('B', -2, 65)], away);
      // A (60) is within the horizon; only B (65) is beyond it
      assert.deepEqual(ids(trips.current), ['A']);
      assert.deepEqual(
        trips.later.flatMap(t => ids(t.plan)),
        ['B']
      );
      assert.ok(trips.later.every(trip => trip.departBy === null && trip.onTime === false));
    });

    it('keeps a fixed time in this trip when this trip ends after it', () => {
      const trips = planTrips([...ring(10), fixedAt('F', 1, 75)], away);
      assert.ok(ids(trips.current).includes('F'));
      assert.deepEqual(trips.later, []);
      assert.ok(totalLate(trips) < 1e-6);
    });

    it('starts each later trip when the one before it ends', () => {
      const B = { ...fixedAt('B', 0, 130), serviceMinutes: 20 };
      // The second trip starts after the first (B takes until 140)
      const apart = planTrips([fixedAt('A', 0, 70), B, fixedAt('C', 0, 200)], away);
      assert.equal(apart.later.length, 2);
      assert.ok(apart.later[1].plan.visits[0].arrival >= apart.later[0].plan.finish - 1e-6);
      assert.ok(near(apart.later[0].plan.finish, 140, 1e-6));
      // C at 131 would be late after B: one trip serves it before B, and keeps every time
      const close = planTrips([fixedAt('A', 0, 70), B, fixedAt('C', 0, 131)], away);
      assert.deepEqual(ids(close.current), ['A', 'C', 'B']);
      assert.ok(totalLate(close) < 1e-6);
    });
  });
});

describe('rescheduleLater', () => {
  it('times the later trips again, in the same order, when this trip ends at another time', () => {
    const stops = [stop('a', 2, 20), stop('b', -2, 20), fixedAt('evening', 1, 70)];
    const trips = planTrips(stops, AT_STORE);
    assert.equal(trips.later.length, 1);
    const moved = rescheduleLater(
      stops,
      trips.later,
      (trips.later[0].departBy as number) + 10,
      AT_STORE
    );
    assert.equal(moved[0].onTime, false, 'back too late to leave in time');
    assert.ok(near(moved[0].departBy as number, (trips.later[0].departBy as number) + 10, 1e-9));
    assert.deepEqual(ids(moved[0].plan), ids(trips.later[0].plan), 'in the same order');
  });

  it('rejects options that the planner cannot work with', () => {
    assert.throws(() => rescheduleLater([], [], 0, { ...AT_STORE, speedKmh: 0 }), RangeError);
  });

  it('keeps the later trips as they are without a store', () => {
    const stops = [fixedAt('A', 2, 200), fixedAt('B', -2, 400)];
    const trips = planTrips(stops, { start: FAKE_STORE, end: null });
    assert.equal(trips.later.length, 2);
    const moved = rescheduleLater(stops, trips.later, 50, { start: FAKE_STORE, end: null });
    assert.deepEqual(
      moved.map(t => t.departBy),
      [null, null]
    );
    assert.deepEqual(
      moved.map(t => ids(t.plan)),
      trips.later.map(t => ids(t.plan))
    );
  });
});
