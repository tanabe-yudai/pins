import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildProblem,
  byDue,
  keepStops,
  KEEP_ROUTE_MINUTES,
  moveStop,
  proposeRoute,
  restoreRoute,
  storeRoute,
  DEFAULT_OPTIONS,
  describeOrder,
  nearestFirst,
  planTrips,
  rescheduleLater,
  score,
  simulate,
  solveExact,
  solveHeuristic,
  STRICT_LATE_WEIGHT,
} from '../src/lib/route.ts';
import type { Problem, RouteOptions, Stop } from '../src/types/index.ts';
import { FAKE_STORE, makeStops, offset } from './routeFixtures.ts';

const AT_STORE = { start: FAKE_STORE, end: FAKE_STORE };
/** One trip, without sending fixed times far ahead to later trips */
const planRoute = (stops: Stop[], options: Partial<RouteOptions> = {}) =>
  planTrips(stops, { horizonMinutes: Infinity, ...options }).current;
/** 1 km at 15 km/h with the detour factor 1.3, in minutes */
const KM = 5.2;

function stop(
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
const fixedAt = (id: string, eastKm: number, due: number, northKm = 0): Stop =>
  stop(id, eastKm, due, 'delivery', northKm);
/** 時間指定なし: no time, ordered at registeredAt */
const anytime = (
  id: string,
  eastKm: number,
  northKm = 0,
  registeredAt: number | null = null
): Stop => ({
  ...stop(id, eastKm, null, 'delivery', northKm),
  registeredAt,
});

const ids = (plan: { visits: { id: string }[] }) => plan.visits.map(v => v.id);
const near = (a: number, b: number, tolerance = 0.05) => Math.abs(a - b) < tolerance;

/** Every order, for checking the solvers on small cases */
function bruteForce(problem: Problem) {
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

describe('edge cases', () => {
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

  it('puts an overdue order first even if another is nearer', () => {
    const plan = planRoute([anytime('near', -0.5), fixedAt('overdue', 1, -10)], AT_STORE);
    assert.deepEqual(ids(plan), ['overdue', 'near']);
    assert.ok(plan.visits[0].late > 10, 'lateness includes the minutes already past');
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

  it('works without a start or an end', () => {
    const plan = planRoute([anytime('a', 0), anytime('b', 1), anytime('c', 2)]);
    assert.equal(plan.visits[0].arrival, 0, 'the first stop is where the route starts');
    assert.ok(near(plan.travel, 2 * KM), 'a → b → c, with no way back');
  });

  it('never counts pickups or orders without a target as late', () => {
    const plan = planRoute([stop('pickup', 3, -100, 'pickup'), stop('free', -3, null)], AT_STORE);
    assert.equal(plan.late, 0);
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

  it('does not make an agreed time late for an order without a time', () => {
    const plan = planRoute([anytime('free', -1), fixedAt('fixed', 1, 6)], AT_STORE);
    assert.deepEqual(ids(plan), ['fixed', 'free']);
    assert.equal(plan.late, 0);
  });

  it('keeps every order without a time in this trip, however many agreed times there are', () => {
    const free = Array.from({ length: 8 }, (_, i) => anytime(`free${i}`, 0.3 * (i - 4), 0.5, -i));
    const timed = [fixedAt('soon', 1, 15), fixedAt('evening', 1, 300), fixedAt('night', -1, 420)];
    const trips = planTrips([...free, ...timed], AT_STORE);
    for (const f of free) assert.ok(ids(trips.current).includes(f.id), f.id);
    assert.deepEqual(trips.later.flatMap(t => ids(t.plan)).sort(), ['evening', 'night']);
    assert.deepEqual(trips.deferred, []);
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

  it('keeps an agreed time rather than save waiting', () => {
    const plan = planRoute([fixedAt('A', 1, 19), anytime('B', -1.042)], AT_STORE);
    assert.deepEqual(ids(plan), ['A', 'B']);
    assert.equal(plan.late, 0);
  });

  it('sends fixed times far ahead to a later trip, with the time to leave', () => {
    const trips = planTrips([anytime('now', -1), fixedAt('evening', 1, 420)], AT_STORE);
    assert.deepEqual(ids(trips.current), ['now']);
    assert.equal(trips.current.wait, 0, 'no waiting hours in this trip');
    assert.equal(trips.later.length, 1);
    const [later] = trips.later;
    assert.deepEqual(ids(later.plan), ['evening']);
    assert.ok(later.onTime);
    assert.ok(near(later.departBy, 420 - KM, 0.1), 'leave just in time from the store');
    assert.ok(near(later.plan.visits[0].arrival, 420, 0.1));
  });

  it('groups later fixed times within an hour into one trip, and chains the trips', () => {
    const trips = planTrips(
      [fixedAt('e1', 1, 300), fixedAt('e2', -1, 330), fixedAt('n1', 0.5, 600)],
      AT_STORE
    );
    assert.deepEqual(
      trips.later.map(trip => ids(trip.plan).sort()),
      [['e1', 'e2'], ['n1']]
    );
    assert.ok(trips.later.every(trip => trip.onTime));
    assert.ok(trips.later[1].departBy >= trips.later[0].plan.finish);
  });
});

describe('choosing the stops', () => {
  it('leaves out the orders the user unchecked', () => {
    const trips = planTrips([anytime('a', 1), anytime('b', -1), anytime('c', 0.5)], {
      ...AT_STORE,
      exclude: new Set(['b']),
    });
    assert.deepEqual(ids(trips.current).sort(), ['a', 'c']);
    assert.deepEqual(trips.excluded, ['b']);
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
    assert.equal(trips.current.method, 'heuristic');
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

describe('visits (訪問)', () => {
  /** An appointment is a 30-minute window that starts at its time */
  const WINDOW = 30;
  const visit = (
    id: string,
    eastKm: number,
    northKm: number,
    appointment: number | null = null
  ): Stop => ({
    id,
    position: offset(FAKE_STORE, northKm, eastKm),
    kind: 'visit',
    due: appointment === null ? null : appointment + WINDOW,
    registeredAt: null,
    serviceMinutes: 30,
    readyIn: null,
  });
  // A visit starts within its window: not before the appointment, not after its end
  // Appointments are promises: kept whenever any order can
  const DAY = {
    start: FAKE_STORE,
    end: FAKE_STORE,
    departAt: 0,
    horizonMinutes: Infinity,
    earlyMinutes: WINDOW,
    lateWeight: STRICT_LATE_WEIGHT,
  };

  it('keeps an appointment and gives the others a time to propose', () => {
    const stops = [
      visit('v1', 1, 0),
      visit('v2', -1, 0),
      visit('appointment', 0, 1, 90),
      visit('v4', 0, -1),
    ];
    const trips = planTrips(stops, DAY);
    assert.deepEqual(trips.later, [], 'a day of visits is one trip');
    const kept = trips.current.visits.find(v => v.id === 'appointment');
    assert.ok(
      kept && kept.start >= 90 - 1e-9 && kept.arrival <= 120 + 1e-9 && kept.late === 0,
      'within the window: waits if early, not late'
    );
    assert.equal(trips.current.visits.length, 4);
    for (const v of trips.current.visits) assert.ok(Number.isFinite(v.arrival));
  });

  it('taking a proposed window, in the same order, moves nothing else', () => {
    const stops = [
      visit('v1', 1, 0),
      visit('v2', -1, 0),
      visit('appointment', 0, 1, 90),
      visit('v4', 0, -1),
    ];
    const before = planTrips(stops, DAY).current;
    for (const proposed of before.visits.filter(v => v.id !== 'appointment')) {
      // The window that the preview proposes: from the arrival rounded down to 10 minutes
      const window = Math.floor(proposed.arrival / 10) * 10;
      const taken = stops.map(s => (s.id === proposed.id ? { ...s, due: window + WINDOW } : s));
      // The page keeps the order and only evaluates it again
      const sequence = before.visits.map(v => taken.find(s => s.id === v.id) as Stop);
      const after = describeOrder(
        buildProblem(sequence, { ...DEFAULT_OPTIONS, ...DAY }),
        sequence,
        [...sequence.keys()],
        'none'
      );
      assert.deepEqual(
        after.visits.map(v => [v.id, v.arrival]),
        before.visits.map(v => [v.id, v.arrival]),
        proposed.id
      );
      assert.equal(after.late, 0);
    }
  });

  it('keeps an appointment rather than save waiting', () => {
    const stay = (s: Stop) => ({ ...s, serviceMinutes: 60 });
    const trips = planTrips(
      [stay(visit('appointment', -0.6, 2.1, 65)), stay(visit('other', 0.9, -2.2))],
      DAY
    );
    assert.deepEqual(
      ids(trips.current),
      ['appointment', 'other'],
      'waits for the appointment instead of being a minute late'
    );
    assert.equal(trips.current.late, 0);
  });

  it('moves the appointment only when it is impossible to keep', () => {
    const trips = planTrips([visit('far', 10, 0, 5), visit('x', 1, 0)], DAY);
    const far = trips.current.visits.find(v => v.id === 'far');
    assert.equal(ids(trips.current)[0], 'far', 'go there first when late anyway');
    assert.ok(far && far.late > 0);
  });
});

describe('solvers', () => {
  it('finds the same cost as trying every order, with fixed times and waiting (n = 1..8)', () => {
    let cases = 0;
    for (let n = 1; n <= 8; n++) {
      for (let seed = 1; seed <= (n <= 6 ? 30 : 5); seed++) {
        for (const departAt of [0, 17]) {
          const stops = makeStops(seed, n, { timedShare: 0.5 });
          const problem = buildProblem(stops, { ...DEFAULT_OPTIONS, ...AT_STORE, departAt });
          const exact = solveExact(problem);
          assert.ok(exact);
          assert.ok(
            Math.abs(score(problem, exact).cost - bruteForce(problem).cost) < 1e-6,
            `n=${n} seed=${seed}`
          );
          cases++;
        }
      }
    }
    assert.equal(cases, 380);
  });

  it('minimizes fixed lateness first when its weight is very large', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const options = { ...DEFAULT_OPTIONS, ...AT_STORE, lateWeight: 1e6 };
      const problem = buildProblem(
        makeStops(seed, 6, { overdueShare: 0.3, timedShare: 0.6 }),
        options
      );
      const exact = solveExact(problem);
      assert.ok(exact);
      assert.ok(score(problem, exact).late <= bruteForce(problem).late + 1e-6);
    }
  });

  it('is never worse than its starting orders', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const problem = buildProblem(makeStops(seed, 15), { ...DEFAULT_OPTIONS, ...AT_STORE });
      const cost = score(problem, solveHeuristic(problem, 1)).cost;
      assert.ok(cost <= score(problem, byDue(problem)).cost + 1e-9);
      assert.ok(cost <= score(problem, nearestFirst(problem)).cost + 1e-9);
    }
  });

  it('gives the same result for the same seed', () => {
    const stops = makeStops(42, 20);
    const a = planTrips(stops, { ...AT_STORE, seed: 7, horizonMinutes: Infinity });
    const b = planTrips(stops, { ...AT_STORE, seed: 7, horizonMinutes: Infinity });
    assert.deepEqual(a, b);
    assert.equal(a.current.method, 'heuristic');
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

  it('reports the same timeline as the score', () => {
    const problem = buildProblem(makeStops(3, 10, { timedShare: 0.6 }), {
      ...DEFAULT_OPTIONS,
      ...AT_STORE,
    });
    const order = byDue(problem);
    const { wait } = simulate(problem, order);
    assert.ok(Math.abs(wait.reduce((a, b) => a + b, 0) - score(problem, order).wait) < 1e-9);
  });
});

describe('counterexamples found in review (codex)', () => {
  const fixedOnly = (id: string, eastKm: number, due: number, serviceMinutes = 3): Stop => ({
    ...fixedAt(id, eastKm, due),
    serviceMinutes,
  });

  it('1. orders a later trip so that it can be on time', () => {
    const trips = planTrips([fixedOnly('A', 15, 90), fixedOnly('B', 11, 110)], AT_STORE);
    assert.equal(trips.later.length, 1);
    assert.ok(trips.later[0].onTime);
    assert.deepEqual(ids(trips.later[0].plan), ['A', 'B']);
    assert.ok(near(trips.later[0].departBy, 8.31, 0.05));
  });

  it('2. leaves early enough for the trip after it', () => {
    const trips = planTrips([fixedOnly('A', 6, 90), fixedOnly('B', -6, 151)], AT_STORE);
    assert.equal(trips.later.length, 2);
    assert.ok(trips.later.every(trip => trip.onTime && trip.plan.late < 1e-6));
    assert.ok(trips.later[1].departBy >= trips.later[0].plan.finish - 1e-9);
  });

  it('3. without a store, still keeps fixed times far ahead out of this trip, with no time to leave', () => {
    const trips = planTrips([fixedOnly('A', 2, 60), fixedOnly('B', -2, 65)], {
      start: FAKE_STORE,
      end: null,
    });
    // A (60) is within the horizon; only B (65) is beyond it
    assert.ok(!ids(trips.current).includes('B'));
    assert.deepEqual(ids(trips.current), ['A']);
    assert.deepEqual(
      trips.later.flatMap(t => ids(t.plan)),
      ['B']
    );
    assert.ok(trips.later.every(trip => trip.departBy === null && trip.onTime === false));
  });

  it('4. does not put stops that are not ready into a later trip', () => {
    const trips = planTrips(
      [{ ...fixedOnly('A', 1, 90), readyIn: 90 }, fixedOnly('B', -1, 95)],
      AT_STORE
    );
    assert.deepEqual(trips.deferred, ['A']);
    assert.deepEqual(
      trips.later.map(t => ids(t.plan)),
      [['B']]
    );
    assert.ok(trips.later[0].onTime);
  });

  it('5. keeps near ties apart in the exact solver', () => {
    const same = (id: string, due: number, serviceMinutes: number): Stop => ({
      ...fixedAt(id, 0, due),
      serviceMinutes,
    });
    const stops = [
      same('A', 10, 3),
      same('B', 10.0000000005, 3),
      same('C', 16, 4),
      same('D', 10, 20),
    ];
    for (const lateWeight of [50, 1e10]) {
      const problem = buildProblem(stops, { ...DEFAULT_OPTIONS, ...AT_STORE, lateWeight });
      const exact = solveExact(problem);
      assert.ok(exact);
      const found = score(problem, exact);
      assert.equal(found.late, 0, `weight ${lateWeight}`);
      assert.ok(Math.abs(found.cost - bruteForce(problem).cost) <= 1e-9, `weight ${lateWeight}`);
    }
  });

  it('6. rejects a speed of 0, and keeps stops with a broken service time', () => {
    assert.throws(
      () => planTrips([stop('a', 1, 30), stop('b', -1, 30)], { ...AT_STORE, speedKmh: 0 }),
      RangeError
    );
    const trips = planTrips(
      [stop('ok', 1, 30), { ...stop('broken', 2, 45), serviceMinutes: NaN }],
      AT_STORE
    );
    assert.deepEqual(ids(trips.current).sort(), ['broken', 'ok']);
  });
});

describe('counterexamples found in the review of the design (codex)', () => {
  it('5. finds the order of a later trip that is on time, even when another ends sooner', () => {
    const trips = planTrips([fixedAt('A', 0.2, 90), fixedAt('B', 1.36, 91)], AT_STORE);
    assert.deepEqual(ids(trips.later[0].plan), ['A', 'B']);
    assert.ok(trips.later[0].onTime && trips.later[0].plan.late < 1e-6);
  });

  it('6. times the later trips again after this trip was reordered by hand', () => {
    const stops = [stop('a', 2, 20), stop('b', -2, 20), fixedAt('evening', 1, 70)];
    const trips = planTrips(stops, AT_STORE);
    assert.equal(trips.later.length, 1);
    const moved = rescheduleLater(stops, trips.later, trips.later[0].departBy + 10, AT_STORE);
    assert.equal(moved[0].onTime, false, 'back too late to leave in time');
    assert.ok(near(moved[0].departBy, trips.later[0].departBy + 10, 1e-9), 'leaves when back');
    assert.deepEqual(ids(moved[0].plan), ids(trips.later[0].plan), 'in the same order');
  });

  it('7. counts the way back to the store when this trip has no stops', () => {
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
    assert.ok(evening.later[0].departBy >= 10 * KM - 0.1, 'not before being back at the store');
  });

  it('8. rescheduling later trips without a store keeps them as they are', () => {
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

/** Lateness at agreed times over this trip and the later trips */
const totalLate = (trips: ReturnType<typeof planTrips>) =>
  trips.current.late + trips.later.reduce((sum, trip) => sum + trip.plan.late, 0);
const tripIds = (trips: ReturnType<typeof planTrips>) => ({
  current: ids(trips.current),
  later: trips.later.flatMap(trip => ids(trip.plan)),
});
/** n stops without a time on a circle around the store: a trip of well over an hour */
const ring = (n: number, radiusKm = 2.5) =>
  Array.from({ length: n }, (_, k) =>
    anytime(
      `r${k + 1}`,
      radiusKm * Math.cos((2 * Math.PI * k) / n),
      radiusKm * Math.sin((2 * Math.PI * k) / n),
      -n + k
    )
  );

describe('fixed times beyond the horizon when this trip is long (時間優先)', () => {
  it('keeps in this trip a fixed time that a later trip could only reach late', () => {
    const stops = [...ring(10), fixedAt('F', 1, 75)];
    const trips = planTrips(stops, AT_STORE);
    assert.ok(trips.current.finish > 75, 'this trip is back after the agreed time');
    assert.ok(ids(trips.current).includes('F'));
    assert.deepEqual(trips.later, []);
    assert.ok(totalLate(trips) < 1e-6);
  });

  it('still sends it to a later trip when that trip is on time', () => {
    const stops = [anytime('a', 0.5), anytime('b', -0.5), fixedAt('F', 1, 90)];
    const trips = planTrips(stops, AT_STORE);
    assert.deepEqual(tripIds(trips), { current: ['a', 'b'], later: ['F'] });
    assert.ok(trips.later[0].onTime);
    assert.equal(trips.current.wait, 0, 'no waiting at the door in this trip');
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

  it('keeps it in this trip without a store, when this trip ends after the agreed time', () => {
    const stops = [...ring(10), fixedAt('F', 1, 75)];
    const trips = planTrips(stops, { start: FAKE_STORE, end: null });
    assert.ok(ids(trips.current).includes('F'));
    assert.deepEqual(trips.later, []);
    assert.ok(totalLate(trips) < 1e-6);
  });

  it('puts it in a full trip of 20, and the stop without a time ordered last waits', () => {
    const circle = ring(20);
    const trips = planTrips([...circle, fixedAt('F', 1, 70)], AT_STORE);
    assert.equal(trips.current.visits.length, 20);
    assert.ok(ids(trips.current).includes('F'));
    assert.deepEqual(trips.later, []);
    assert.deepEqual(trips.deferred, ['r20'], 'ordered last (registeredAt), so it waits');
    assert.ok(totalLate(trips) < 1e-6);
  });

  it('does not change a day of visits, which is one trip', () => {
    const stops = [...ring(6), fixedAt('F', 1, 75)];
    const visits = stops.map(s => ({ ...s, kind: 'visit' as const }));
    const trips = planTrips(visits, { ...AT_STORE, horizonMinutes: Infinity });
    assert.deepEqual(trips.later, []);
    assert.equal(trips.current.visits.length, 7);
  });

  it('splits only when the later trips are on time, and is never later than one trip otherwise', () => {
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
  });

  it('does not move or count a fixed time that was unchecked', () => {
    const stops = [...ring(10), fixedAt('off', 1, 65), fixedAt('F', -1, 75)];
    const trips = planTrips(stops, { ...AT_STORE, exclude: new Set(['off']) });
    assert.deepEqual(trips.excluded, ['off']);
    assert.ok(ids(trips.current).includes('F'));
    assert.ok(!ids(trips.current).includes('off'));
    assert.ok(totalLate(trips) < 1e-6);
  });
});

describe('counterexamples found in the review of the fix (codex)', () => {
  const impossible = (seed: number, n: number, options = {}) =>
    makeStops(seed, n, options).map((s, i) => ({
      ...s,
      kind: 'delivery' as const,
      readyIn: null,
      due: i === n - 1 ? 61 : 10 + 4 * i,
      serviceMinutes: 3,
    }));

  it('1. keeps trying to move fixed times after the later trips are on time', () => {
    // 14 stops: the heuristic solver, for which one more stop may make a trip less late
    const stops = [...impossible(122, 13), fixedAt('Z', 0, 240)];
    const trips = planTrips(stops, AT_STORE);
    const merged = planTrips(stops, { ...AT_STORE, horizonMinutes: Infinity });
    assert.ok(totalLate(trips) <= totalLate(merged) + 1e-6);
  });

  it('3. moves them all in the order given, which is the plan of one trip', () => {
    const around = impossible(1179, 12, { radiusKm: 4 }).slice(0, 11);
    const stops = [fixedAt('B', -0.1, 80), ...around, fixedAt('A', 0.1, 60)];
    const options = { ...AT_STORE, earlyMinutes: 100 };
    const trips = planTrips(stops, options);
    const merged = planTrips(stops, { ...options, horizonMinutes: Infinity });
    assert.ok(totalLate(trips) <= totalLate(merged) + 1e-6);
  });

  it('4. without a store, starts each later trip when the one before it ends', () => {
    const away = { start: FAKE_STORE, end: null };
    const B = { ...fixedAt('B', 0, 130), serviceMinutes: 20 };
    // Later trips on time: they stay apart, the second one after the first (B takes until 140)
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

describe('a plan on screen', () => {
  const stops = [stop('a', 2, 20), stop('b', -2, 20), fixedAt('evening', 1, 70)];
  const NOW = Date.UTC(2027, 0, 2, 2, 0);

  it('keeps the trips as planned, with the time it was made', () => {
    const route = proposeRoute(stops, AT_STORE, NOW);
    assert.equal(route.createdAt, NOW);
    assert.deepEqual(route.order, ids(route.trips.current));
    assert.equal(route.timeline, route.trips.current);
    assert.equal(route.manual, false);
  });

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

  it('does not move the first stop up or the last down', () => {
    const route = proposeRoute(stops, AT_STORE, NOW);
    assert.equal(moveStop(route, route.order[0], -1), route);
    assert.equal(moveStop(route, route.order.at(-1) as string, 1), route);
    assert.equal(moveStop(route, 'unknown', 1), route);
  });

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

describe('a plan kept on this device', () => {
  const stops = [stop('a', 2, 20), stop('b', -2, 20), fixedAt('evening', 1, 70)];
  const NOW = Date.UTC(2027, 0, 2, 2, 0);
  const positions = new Map(stops.map(s => [s.id, s.position as NonNullable<Stop['position']>]));
  /** Through the device: JSON, as encryptJson keeps it */
  const keep = (route: ReturnType<typeof proposeRoute>) =>
    JSON.parse(JSON.stringify(storeRoute(route))) as unknown;
  const MINUTE = 60_000;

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

  it('drops the pins that are gone and keeps the times of the others', () => {
    const route = proposeRoute(stops, AT_STORE, NOW);
    const [first, second] = route.order;
    const without = new Map(positions);
    without.delete(first);
    const back = restoreRoute(keep(route), without, NOW);
    assert.ok(back);
    const ids = new Set(without.keys());
    assert.deepEqual(keepStops(back, ids).order, [second]);
    assert.deepEqual(
      keepStops(back, ids),
      restoreRoute(keep(keepStops(route, ids)), without, NOW),
      'as if the pin had gone before the page was loaded again'
    );
  });

  it('is thrown away after 12 hours, or when made later than now', () => {
    const kept = keep(proposeRoute(stops, AT_STORE, NOW));
    assert.ok(restoreRoute(kept, positions, NOW + KEEP_ROUTE_MINUTES * MINUTE));
    assert.equal(restoreRoute(kept, positions, NOW + KEEP_ROUTE_MINUTES * MINUTE + 1), null);
    assert.equal(restoreRoute(kept, positions, NOW - MINUTE), null);
  });

  it('is thrown away when it is not a plan', () => {
    const kept = keep(proposeRoute(stops, AT_STORE, NOW)) as Record<string, unknown>;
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
      { ...kept, stops: (kept.stops as object[]).map(s => ({ ...s, serviceMinutes: 'long' })) },
      { ...kept, stops: (kept.stops as object[]).map(s => ({ ...s, due: '12:00' })) },
    ];
    for (const value of broken) {
      assert.equal(restoreRoute(value, positions, NOW), null, JSON.stringify(value)?.slice(0, 60));
    }
  });
});
