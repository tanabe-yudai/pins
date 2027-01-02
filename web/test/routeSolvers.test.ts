import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildProblem,
  byDue,
  DEFAULT_OPTIONS,
  describeOrder,
  nearestFirst,
  score,
  simulate,
  solveExact,
  solveHeuristic,
} from '../src/lib/route.ts';
import type { Stop } from '../src/types/index.ts';
import { AT_STORE, anytime, bruteForce, fixedAt, makeStops } from './routeFixtures.ts';

describe('solveExact', () => {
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

  it('keeps near ties apart, so that the best order is not dropped', () => {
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
});

describe('solveHeuristic', () => {
  it('is never worse than its starting orders', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const problem = buildProblem(makeStops(seed, 15), { ...DEFAULT_OPTIONS, ...AT_STORE });
      const cost = score(problem, solveHeuristic(problem, 1)).cost;
      assert.ok(cost <= score(problem, byDue(problem)).cost + 1e-9);
      assert.ok(cost <= score(problem, nearestFirst(problem)).cost + 1e-9);
    }
  });
});

describe('simulate', () => {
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

describe('describeOrder', () => {
  it('evaluates the order given: a time set at the arrival moves nothing', () => {
    // 30-minute windows that start at the time; a stay of 30 minutes at each stop
    const WINDOW = 30;
    const options = { ...DEFAULT_OPTIONS, ...AT_STORE, earlyMinutes: WINDOW };
    const stay = (s: Stop): Stop => ({ ...s, serviceMinutes: 30 });
    const stops = [
      stay(anytime('v1', 1)),
      stay(anytime('v2', -1)),
      stay(fixedAt('appointment', 0, 120, 1)),
      stay(anytime('v4', 0, -1)),
    ];
    const evaluate = (sequence: Stop[]) =>
      describeOrder(buildProblem(sequence, options), sequence, [...sequence.keys()], 'none');
    const before = evaluate(stops);
    for (const proposed of before.visits.filter(v => v.id !== 'appointment')) {
      // Take the window that starts at the arrival, rounded down to 10 minutes
      const window = Math.floor(proposed.arrival / 10) * 10;
      const taken = before.visits.map(v => {
        const s = stops.find(x => x.id === v.id) as Stop;
        return s.id === proposed.id ? { ...s, due: window + WINDOW } : s;
      });
      const after = evaluate(taken);
      assert.deepEqual(
        after.visits.map(v => [v.id, v.arrival]),
        before.visits.map(v => [v.id, v.arrival]),
        proposed.id
      );
      assert.equal(after.late, 0);
    }
  });
});
