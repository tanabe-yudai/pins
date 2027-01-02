/**
 * Route planner shared by the use cases (deliveries now, visits later). It imports nothing from
 * plugins: the plugins turn their pins into Stops and show the plans. Times are minutes from a
 * fixed origin ("now" for deliveries, the start of the day for visits); it never reads a clock.
 */
import type {
  Coordinate,
  LaterTrip,
  Problem,
  ProposedRoute,
  RouteOptions,
  RoutePlan,
  Score,
  Stop,
  StopKind,
  StoredRoute,
  Timeline,
  TravelTimes,
  TripsPlan,
} from '../types';

/**
 * Travel times estimated from straight-line distances
 */

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance in km */
function haversineKm(a: Coordinate, b: Coordinate): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Whether a position can be used: finite, on the earth, and not the 0/0 of a missing value */
function isUsablePosition(position: Coordinate | null | undefined): position is Coordinate {
  if (!position) return false;
  const { lat, lng } = position;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return !(lat === 0 && lng === 0);
}

/** Minutes from a to b */
function travelMinutes(
  a: Coordinate,
  b: Coordinate,
  speedKmh: number,
  detourFactor: number
): number {
  return ((haversineKm(a, b) * detourFactor) / speedKmh) * 60;
}

/** Minutes between all stops, and from the start and to the end */
function estimateTravelTimes(
  positions: Coordinate[],
  start: Coordinate | null,
  end: Coordinate | null,
  speedKmh: number,
  detourFactor: number
): TravelTimes {
  const minutes = (a: Coordinate, b: Coordinate) => travelMinutes(a, b, speedKmh, detourFactor);
  return {
    between: positions.map(a => positions.map(b => minutes(a, b))),
    fromStart: positions.map(p => (start ? minutes(start, p) : 0)),
    toEnd: positions.map(p => (end ? minutes(p, end) : 0)),
  };
}

/**
 * Seeded random numbers, so that tests and measurements can be repeated
 */

/** mulberry32: small, fast, and good enough for test data */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, max) */
function randomInt(random: () => number, max: number): number {
  return Math.floor(random() * max);
}

/**
 * Timeline and score of visiting the stops in a given order
 */

/**
 * The driver waits at a stop reached before its earliest time, and goes on at once otherwise.
 * Lateness is measured at arrival. Since earliest ≤ due, a stop never has both.
 */
export function simulate(problem: Problem, order: readonly number[]): Timeline {
  const { travel, service, due, earliest } = problem;
  const timeline: Timeline = { arrival: [], start: [], wait: [], late: [] };
  let time = problem.startTime;
  let prev = -1;
  for (const stop of order) {
    time += prev < 0 ? travel.fromStart[stop] : travel.between[prev][stop];
    const start = Math.max(time, earliest[stop]);
    timeline.arrival.push(time);
    timeline.start.push(start);
    timeline.wait.push(start - time);
    timeline.late.push(Math.max(0, time - due[stop]));
    time = start + service[stop];
    prev = stop;
  }
  return timeline;
}

/**
 * The cost is the time the trip ends plus the weighted lateness. Using the end time rather than
 * the travel counts waiting as lost time too, and lets the exact solver keep two numbers a state.
 */
export function score(problem: Problem, order: readonly number[]): Score {
  const { travel, service, due, earliest, weight } = problem;
  let time = problem.startTime;
  let road = 0;
  let wait = 0;
  let late = 0;
  let weighted = 0;
  let prev = -1;
  for (const stop of order) {
    const leg = prev < 0 ? travel.fromStart[stop] : travel.between[prev][stop];
    road += leg;
    time += leg;
    if (time > due[stop]) {
      late += time - due[stop];
      weighted += weight[stop] * (time - due[stop]);
    }
    if (time < earliest[stop]) {
      wait += earliest[stop] - time;
      time = earliest[stop];
    }
    time += service[stop];
    prev = stop;
  }
  if (prev >= 0) {
    road += travel.toEnd[prev];
    time += travel.toEnd[prev];
  }
  return { travel: road, wait, late, finish: time, cost: time + weighted };
}

/**
 * Simple orders to compare with: what a driver would do without the planner
 */

/** By target time, those without one last: the order of the list in Pins today */
export function byDue(problem: Problem): number[] {
  return [...Array(problem.n).keys()].sort((a, b) => {
    const da = problem.due[a];
    const db = problem.due[b];
    if (da === db) return a - b;
    if (da === Infinity) return 1;
    if (db === Infinity) return -1;
    return da - db;
  });
}

/** Always the nearest next stop. Without a start, it begins with the earliest target */
export function nearestFirst(problem: Problem): number[] {
  const { n, travel } = problem;
  if (n === 0) return [];
  const left = new Set(Array(n).keys());
  const order: number[] = [];
  let prev = -1;
  if (!problem.hasStart) {
    prev = byDue(problem)[0];
    order.push(prev);
    left.delete(prev);
  }
  while (left.size > 0) {
    let next = -1;
    let nearest = Infinity;
    for (const k of left) {
      const minutes = prev < 0 ? travel.fromStart[k] : travel.between[prev][k];
      if (minutes < nearest) {
        nearest = minutes;
        next = k;
      }
    }
    // Unreachable stops (infinite times) keep their order at the end
    if (next < 0) return [...order, ...left];
    order.push(next);
    left.delete(next);
    prev = next;
  }
  return order;
}

/**
 * Approximate solver for more stops: start from a few simple orders, improve each by local
 * search (or-opt and 2-opt), then perturb the best one and search again a fixed number of times.
 */

const EPSILON = 1e-9;

/** Insert the stops one by one, by target time, where each adds the least cost */
function cheapestInsertion(problem: Problem): number[] {
  const order: number[] = [];
  for (const stop of byDue(problem)) {
    let bestOrder: number[] = [];
    let bestCost = Infinity;
    for (let at = 0; at <= order.length; at++) {
      const candidate = [...order.slice(0, at), stop, ...order.slice(at)];
      const { cost } = score(problem, candidate);
      if (cost < bestCost) {
        bestCost = cost;
        bestOrder = candidate;
      }
    }
    order.splice(0, order.length, ...bestOrder);
  }
  return order;
}

/** Improve until no move helps: move 1–3 stops elsewhere (also reversed), or reverse a part */
function localSearch(problem: Problem, start: number[]): { order: number[]; cost: number } {
  let order = start;
  let cost = score(problem, order).cost;
  const n = order.length;
  let improved = true;
  while (improved) {
    improved = false;

    // or-opt
    for (let length = 1; length <= 3 && !improved; length++) {
      for (let from = 0; from + length <= n && !improved; from++) {
        const segment = order.slice(from, from + length);
        const rest = [...order.slice(0, from), ...order.slice(from + length)];
        for (let at = 0; at <= rest.length && !improved; at++) {
          if (at === from) continue;
          for (const piece of length > 1 ? [segment, [...segment].reverse()] : [segment]) {
            const candidate = [...rest.slice(0, at), ...piece, ...rest.slice(at)];
            const candidateCost = score(problem, candidate).cost;
            if (candidateCost < cost - EPSILON) {
              order = candidate;
              cost = candidateCost;
              improved = true;
              break;
            }
          }
        }
      }
    }

    // 2-opt
    for (let i = 0; i < n - 1 && !improved; i++) {
      for (let j = i + 1; j < n && !improved; j++) {
        const candidate = [
          ...order.slice(0, i),
          ...order.slice(i, j + 1).reverse(),
          ...order.slice(j + 1),
        ];
        const candidateCost = score(problem, candidate).cost;
        if (candidateCost < cost - EPSILON) {
          order = candidate;
          cost = candidateCost;
          improved = true;
        }
      }
    }
  }
  return { order, cost };
}

/** Move a random segment to a random place: a kick that local search cannot undo in one move */
function perturb(order: number[], random: () => number): number[] {
  const n = order.length;
  const length = 1 + randomInt(random, Math.min(3, n - 1));
  const from = randomInt(random, n - length + 1);
  const segment = order.slice(from, from + length);
  const rest = [...order.slice(0, from), ...order.slice(from + length)];
  const at = randomInt(random, rest.length + 1);
  return [...rest.slice(0, at), ...segment, ...rest.slice(at)];
}

export function solveHeuristic(problem: Problem, seed: number, kicks = 30): number[] {
  if (problem.n <= 1) return [...Array(problem.n).keys()];
  let best = { order: [] as number[], cost: Infinity };
  for (const start of [byDue(problem), nearestFirst(problem), cheapestInsertion(problem)]) {
    const result = localSearch(problem, start);
    if (result.cost < best.cost - EPSILON) best = result;
  }
  const random = createRandom(seed);
  for (let i = 0; i < kicks; i++) {
    const result = localSearch(problem, perturb(best.order, random));
    if (result.cost < best.cost - EPSILON) best = result;
  }
  return best.order;
}

/**
 * Exact solver: dynamic programming over subsets (Held–Karp) with Pareto labels.
 *
 * A label is a partial route that ends at a stop: the time it is done there, and its weighted
 * lateness so far. What follows only gets worse when it starts later (waiting for a fixed time
 * never makes a later stop earlier), so a label that is not earlier and not less late than
 * another can be dropped. The solver keeps the others for each (visited set, last stop).
 */

interface Label {
  time: number;
  late: number;
  last: number;
  parent: Label | null;
}

/**
 * Add a label unless another one is at least as good in both; drop those it beats. Compared
 * without tolerance: treating near ties as equal can drop the label that wins later.
 */
function addLabel(labels: Label[], label: Label): void {
  for (const other of labels) {
    if (other.time <= label.time && other.late <= label.late) return;
  }
  let kept = 0;
  for (const other of labels) {
    if (!(label.time <= other.time && label.late <= other.late)) {
      labels[kept++] = other;
    }
  }
  labels.length = kept;
  labels.push(label);
}

/**
 * The best order, or null if none costs less than upperBound (pass the cost of a known order to
 * cut the search; that order is then the best)
 */
export function solveExact(problem: Problem, upperBound = Infinity): number[] | null {
  const { n, travel, service, due, earliest, weight } = problem;
  if (n === 0) return [];
  if (n > 20) throw new Error('Too many stops for the exact solver');

  const full = (1 << n) - 1;
  const buckets: (Label[] | undefined)[] = new Array((full + 1) * n);
  let best = upperBound;
  let bestLabel: Label | null = null;

  /** The label after serving k, coming at arrival, or null if it cannot beat the best */
  const serve = (parent: Label | null, late: number, arrival: number, k: number): Label | null => {
    const lateness = late + weight[k] * Math.max(0, arrival - due[k]);
    const time = Math.max(arrival, earliest[k]) + service[k];
    // The rest of the route only adds time and lateness
    if (time + lateness >= best) return null;
    return { time, late: lateness, last: k, parent };
  };

  for (let j = 0; j < n; j++) {
    const label = serve(null, 0, problem.startTime + travel.fromStart[j], j);
    if (label) buckets[(1 << j) * n + j] = [label];
  }

  // Supersets have larger numbers, so every set is complete when its turn comes
  for (let mask = 1; mask <= full; mask++) {
    for (let j = 0; j < n; j++) {
      const index = mask * n + j;
      const labels = buckets[index];
      if (!labels) continue;
      buckets[index] = undefined;

      if (mask === full) {
        for (const label of labels) {
          const cost = label.time + travel.toEnd[j] + label.late;
          if (cost < best) {
            best = cost;
            bestLabel = label;
          }
        }
        continue;
      }

      for (const label of labels) {
        for (let k = 0; k < n; k++) {
          if (mask & (1 << k)) continue;
          const next = serve(label, label.late, label.time + travel.between[j][k], k);
          if (!next) continue;
          addLabel((buckets[(mask | (1 << k)) * n + k] ??= []), next);
        }
      }
    }
  }

  if (!bestLabel) return null;
  const order: number[] = [];
  for (let label: Label | null = bestLabel; label; label = label.parent) order.push(label.last);
  return order.reverse();
}

/**
 * Entry points: the order in which to visit the stops (planRoute), and the split into the trip
 * that starts now and later trips for fixed times far ahead (planTrips)
 */

/**
 * Weight of lateness that makes it come first: no saving of time outweighs a minute late, so an
 * agreed time is kept whenever any order can keep it (時間優先). Later trips always use it
 */
export const STRICT_LATE_WEIGHT = 1e9;

export const DEFAULT_OPTIONS: RouteOptions = {
  start: null,
  end: null,
  departAt: 0,
  speedKmh: 15,
  detourFactor: 1.3,
  lateWeight: STRICT_LATE_WEIGHT,
  earlyMinutes: 10,
  horizonMinutes: 60,
  exactLimit: 12,
  maxStops: 20,
  exclude: new Set(),
  seed: 1,
};

const dueOf = (stop: Stop) =>
  stop.due !== null && Number.isFinite(stop.due) ? stop.due : Infinity;
const readyOf = (stop: Stop) =>
  stop.readyIn !== null && Number.isFinite(stop.readyIn) ? stop.readyIn : 0;
const isReady = (stop: Stop) => readyOf(stop) <= 0;
/** 時間指定 (or an appointment): a time was agreed. Otherwise the stop goes wherever it fits */
const hasFixedTime = (stop: Stop) => stop.kind !== 'pickup' && dueOf(stop) !== Infinity;
const registeredOf = (stop: Stop) =>
  stop.registeredAt !== null && Number.isFinite(stop.registeredAt) ? stop.registeredAt : Infinity;

/**
 * At most maxStops of the ready stops: agreed times first (by that time), then the other
 * deliveries and visits (those ordered first first), then the pickups that have waited longest.
 * Keeps the solvers fast however many pile up.
 */
function chooseStops(
  stops: readonly Stop[],
  maxStops: number
): { chosen: Stop[]; deferred: Stop[] } {
  const rank = (stop: Stop) => (stop.kind === 'pickup' ? 2 : hasFixedTime(stop) ? 0 : 1);
  const key = [dueOf, registeredOf, readyOf];
  // Not a subtraction: two stops without a time would give Infinity − Infinity = NaN
  const ascending = (x: number, y: number) => (x < y ? -1 : x > y ? 1 : 0);
  const ranked = stops
    .filter(isReady)
    .sort((a, b) => rank(a) - rank(b) || ascending(key[rank(a)](a), key[rank(a)](b)));
  const chosen = new Set(ranked.slice(0, Math.max(0, maxStops)));
  // In the order given, so that the result does not depend on the ranking
  return { chosen: stops.filter(s => chosen.has(s)), deferred: stops.filter(s => !chosen.has(s)) };
}

/** Build the numbers for the solvers. The stops must have usable positions */
export function buildProblem(stops: readonly Stop[], options: RouteOptions): Problem {
  const start = isUsablePosition(options.start) ? options.start : null;
  const end = isUsablePosition(options.end) ? options.end : null;
  const fixed = stops.map(hasFixedTime);
  const due = stops.map((stop, i) => (fixed[i] ? dueOf(stop) : Infinity));
  return {
    n: stops.length,
    travel: estimateTravelTimes(
      stops.map(stop => stop.position as Coordinate),
      start,
      end,
      options.speedKmh,
      options.detourFactor
    ),
    hasStart: start !== null,
    startTime: options.departAt,
    // A missing or broken number must not make every cost NaN, which would lose the stops
    service: stops.map(stop =>
      Number.isFinite(stop.serviceMinutes) ? Math.max(0, stop.serviceMinutes) : 0
    ),
    due,
    earliest: stops.map((_, i) => (fixed[i] ? due[i] - options.earlyMinutes : -Infinity)),
    weight: fixed.map(isFixed => (isFixed ? options.lateWeight : 0)),
  };
}

/** Turn an order of indices into what the page shows */
export function describeOrder(
  problem: Problem,
  stops: readonly Stop[],
  order: readonly number[],
  method: RoutePlan['method']
): RoutePlan {
  const { arrival, start, wait, late } = simulate(problem, order);
  return {
    ...score(problem, order),
    startTime: problem.startTime,
    visits: order.map((stop, i) => ({
      id: stops[stop].id,
      arrival: arrival[i],
      start: start[i],
      wait: wait[i],
      late: late[i],
    })),
    method,
  };
}

/**
 * Pairs of stops in this order whose customers ordered in that order, minus pairs in the reverse:
 * above 0 when those who ordered first mostly come first
 */
function seniority(stops: readonly Stop[], order: readonly number[]): number {
  const placed = order.map(i => registeredOf(stops[i])).filter(Number.isFinite);
  let total = 0;
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) total += Math.sign(placed[j] - placed[i]);
  }
  return total;
}

/**
 * The same loop the other way round when it is just as good (back no later, no later at agreed
 * times) and serves those who ordered first earlier. Being just as good, it is as optimal as the
 * order found, and the trips after it are not affected
 */
function preferEarlierOrders(problem: Problem, stops: readonly Stop[], order: number[]): number[] {
  if (seniority(stops, order) >= 0) return order;
  const reverse = [...order].reverse();
  const a = score(problem, order);
  const b = score(problem, reverse);
  // Only rounding apart: the legs are the same both ways
  return b.late <= a.late + 1e-9 && b.finish <= a.finish + 1e-9 ? reverse : order;
}

/** Best order of the given stops, all of which have usable positions */
function solve(stops: readonly Stop[], options: RouteOptions): RoutePlan {
  const problem = buildProblem(stops, options);
  if (problem.n <= 1) return describeOrder(problem, stops, problem.n ? [0] : [], 'none');

  const approximate = solveHeuristic(problem, options.seed);
  if (problem.n > options.exactLimit) {
    return describeOrder(
      problem,
      stops,
      preferEarlierOrders(problem, stops, approximate),
      'heuristic'
    );
  }

  // null: nothing beats the approximate order, which is then optimal
  const exact = solveExact(problem, score(problem, approximate).cost) ?? approximate;
  return describeOrder(problem, stops, preferEarlierOrders(problem, stops, exact), 'exact');
}

/** Options that the planner cannot work with: better an error than a loop or a lost stop */
function checkOptions(options: RouteOptions): void {
  for (const name of ['speedKmh', 'detourFactor'] as const) {
    if (!(Number.isFinite(options[name]) && options[name] > 0))
      throw new RangeError(`${name} must be a positive number`);
  }
  for (const name of ['departAt', 'lateWeight', 'earlyMinutes'] as const) {
    if (!Number.isFinite(options[name])) throw new RangeError(`${name} must be a finite number`);
  }
}

/**
 * Latest departure for each later trip, in their order: each must be back (finish) before the
 * next one has to leave, and none can leave before `free` (when the trip before it is back).
 * Returns null for a trip that cannot keep its fixed times.
 */
function scheduleLater(
  trips: Stop[][],
  options: RouteOptions,
  free: number
): { departBy: number; onTime: boolean }[] {
  const latest: (number | null)[] = new Array(trips.length).fill(null);
  let deadline = Infinity;
  for (let k = trips.length - 1; k >= 0; k--) {
    const found = latestDeparture(trips[k], options, free, deadline);
    latest[k] = found;
    // A trip that cannot be kept does not constrain the one before it
    if (found !== null) deadline = found;
  }
  const result: { departBy: number; onTime: boolean }[] = [];
  let ready = free;
  for (let k = 0; k < trips.length; k++) {
    const onTime = latest[k] !== null && (latest[k] as number) >= ready - 1e-9;
    const departBy = onTime ? (latest[k] as number) : ready;
    result.push({ departBy, onTime });
    const problem = buildProblem(trips[k], { ...options, departAt: departBy });
    ready = score(problem, [...trips[k].keys()]).finish;
  }
  return result;
}

/**
 * Latest departure in [from, ∞) at which the stops, in this order, keep every fixed time and are
 * done by `deadline`, found by halving: leaving later never makes an arrival earlier.
 * null if even leaving at `from` is too late.
 */
function latestDeparture(
  sequence: readonly Stop[],
  options: RouteOptions,
  from: number,
  deadline = Infinity
): number | null {
  const fits = (departAt: number) => {
    const problem = buildProblem(sequence, { ...options, departAt });
    const result = score(problem, [...sequence.keys()]);
    return result.late <= 1e-9 && result.finish <= deadline + 1e-9;
  };
  if (!fits(from)) return null;
  let low = from;
  let high = Math.max(from, ...sequence.map(dueOf).filter(Number.isFinite));
  if (fits(high)) return high;
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** Order of a later trip: the better of planning it to leave as early as possible or near its times */
function orderLater(
  group: Stop[],
  options: RouteOptions,
  free: number
): { sequence: Stop[]; method: RoutePlan['method'] } {
  const firstDue = dueOf(group[0]);
  let best: { sequence: Stop[]; method: RoutePlan['method']; latest: number | null } | null = null;
  for (const departAt of [free, Math.max(free, firstDue - options.horizonMinutes)]) {
    const draft = solve(group, { ...options, departAt });
    const sequence = draft.visits.map(visit => group.find(stop => stop.id === visit.id) as Stop);
    const latest = latestDeparture(sequence, options, free);
    // Prefer an order that keeps the times, then the one that lets the driver leave latest
    if (
      !best ||
      (best.latest === null && latest !== null) ||
      (latest !== null && best.latest !== null && latest > best.latest)
    ) {
      best = { sequence, method: draft.method, latest };
    }
  }
  return best as { sequence: Stop[]; method: RoutePlan['method'] };
}

/** Later trips start from the store, and keep their fixed times whenever any order can */
function laterOptions(options: RouteOptions): RouteOptions {
  return {
    ...options,
    start: isUsablePosition(options.end) ? options.end : null,
    lateWeight: STRICT_LATE_WEIGHT,
  };
}

/** Departures and timelines of later trips whose orders are decided */
function scheduleTrips(
  trips: { sequence: Stop[]; method: RoutePlan['method'] }[],
  tripOptions: RouteOptions,
  free: number
): LaterTrip[] {
  const schedule = scheduleLater(
    trips.map(trip => trip.sequence),
    tripOptions,
    free
  );
  return trips.map(({ sequence, method }, k) => {
    const problem = buildProblem(sequence, { ...tripOptions, departAt: schedule[k].departBy });
    return { ...schedule[k], plan: describeOrder(problem, sequence, [...sequence.keys()], method) };
  });
}

/**
 * The later trips again, in the same orders, when the trip before them now ends at `free`:
 * after the cards of this trip were moved by hand.
 */
export function rescheduleLater(
  stops: readonly Stop[],
  later: readonly LaterTrip[],
  free: number,
  overrides: Partial<RouteOptions> = {}
): LaterTrip[] {
  const options = { ...DEFAULT_OPTIONS, ...overrides };
  checkOptions(options);
  // Without a store there is no time to leave: nothing to schedule
  if (!isUsablePosition(options.end)) return later.map(trip => ({ ...trip }));
  const byId = new Map(stops.map(stop => [stop.id, stop]));
  const trips = later.map(trip => ({
    sequence: trip.plan.visits.map(visit => byId.get(visit.id) as Stop),
    method: trip.plan.method,
  }));
  return scheduleTrips(trips, laterOptions(options), free);
}

/**
 * This trip with the given stops, and later trips for the fixed times beyond the horizon. Later
 * trips start from the end (the store); they group fixed times within one horizon of each other
 * and follow each other. Without a store they are still made, so that the driver does not wait
 * at the door, but have no time to leave (departBy is null).
 */
function splitTrips(
  now: readonly Stop[],
  ahead: readonly Stop[],
  options: RouteOptions
): { current: RoutePlan; later: LaterTrip[]; deferred: Stop[] } {
  const store = isUsablePosition(options.end) ? options.end : null;
  const { chosen, deferred } = chooseStops(now, options.maxStops);
  const current = solve(chosen, options);

  const groups: Stop[][] = [];
  for (const stop of ahead) {
    const group = groups.at(-1);
    if (
      group &&
      dueOf(stop) - dueOf(group[0]) <= options.horizonMinutes &&
      group.length < options.maxStops
    ) {
      group.push(stop);
    } else {
      groups.push([stop]);
    }
  }

  // With no stops in this trip, the driver still has to get back to the store first
  const free =
    current.visits.length === 0 && store !== null && isUsablePosition(options.start)
      ? options.departAt +
        travelMinutes(options.start, store, options.speedKmh, options.detourFactor)
      : current.finish;
  const tripOptions = laterOptions(options);
  const later =
    store === null
      ? withoutStore(groups, options, free)
      : scheduleTrips(
          groups.map(group => orderLater(group, tripOptions, free)),
          tripOptions,
          free
        );
  return { current, later, deferred };
}

/**
 * Later trips without a store to leave from: only their order (by the agreed time) and the agreed
 * times mean anything. Each starts at its first stop when the one before it ends, which tells
 * whether it is too late (the way between the trips is not known)
 */
function withoutStore(groups: Stop[][], options: RouteOptions, free: number): LaterTrip[] {
  let departAt = free;
  return groups.map((group): LaterTrip => {
    const problem = buildProblem(group, { ...options, start: null, end: null, departAt });
    const plan = describeOrder(problem, group, [...group.keys()], 'none');
    departAt = plan.finish;
    return { departBy: null, onTime: false, plan };
  });
}

/** Minutes late at agreed times, over this trip and the later trips */
const lateness = (trips: { current: RoutePlan; later: LaterTrip[] }) =>
  trips.current.late + trips.later.reduce((sum, trip) => sum + trip.plan.late, 0);

/**
 * The trip that starts now, and later trips for fixed times beyond the horizon (splitTrips).
 * A fixed time far ahead goes to a later trip only when that costs no lateness: when this trip
 * is long, the later trip may leave too late. Then the earliest 1, 2, … of them are moved into
 * this trip, and the split with the least lateness over all trips is kept, the fewest moved
 * among equals (時間優先).
 */
export function planTrips(
  stops: readonly Stop[],
  overrides: Partial<RouteOptions> = {}
): TripsPlan {
  const options = { ...DEFAULT_OPTIONS, ...overrides };
  checkOptions(options);
  const excluded = stops.filter(stop => options.exclude.has(stop.id));
  const included = stops.filter(stop => !options.exclude.has(stop.id));
  const skipped = included.filter(stop => !isUsablePosition(stop.position));
  const usable = included.filter(stop => isUsablePosition(stop.position));
  const notReady = usable.filter(stop => !isReady(stop));
  const ready = usable.filter(isReady);

  const cutoff = options.departAt + options.horizonMinutes;
  const isLater = (stop: Stop) => hasFixedTime(stop) && dueOf(stop) > cutoff;
  const ahead = ready.filter(isLater).sort((a, b) => dueOf(a) - dueOf(b));
  // In the order given, as in one trip: the heuristic solver depends on it
  const split = (moved: number) => {
    const inThisTrip = new Set(ahead.slice(0, moved));
    return splitTrips(
      ready.filter(stop => !isLater(stop) || inThisTrip.has(stop)),
      ahead.slice(moved),
      options
    );
  };

  let best = split(0);
  // Moving them all is the plan of one trip, so the result is never later than that
  if (best.later.some(trip => trip.plan.late > 1e-6)) {
    for (let moved = 1; moved <= ahead.length && lateness(best) > 1e-6; moved++) {
      const candidate = split(moved);
      if (lateness(candidate) < lateness(best) - 1e-6) best = candidate;
    }
  }

  return {
    current: best.current,
    later: best.later,
    excluded: excluded.map(stop => stop.id),
    skipped: skipped.map(stop => stop.id),
    deferred: [...notReady, ...best.deferred].map(stop => stop.id),
  };
}

// A plan on screen: proposed once, then changed by hand until the user asks for a new one

/** Plan the stops, with createdAt (epoch milliseconds) as their minute 0 */
export function proposeRoute(
  stops: readonly Stop[],
  options: Partial<RouteOptions>,
  createdAt: number
): ProposedRoute {
  const trips = planTrips(stops, options);
  return {
    createdAt,
    options,
    stops: new Map(stops.map(stop => [stop.id, stop])),
    trips,
    order: trips.current.visits.map(visit => visit.id),
    timeline: trips.current,
    manual: false,
  };
}

/** Arrivals of this trip in a new order, and the later trips, which leave when it is back */
function retime(route: ProposedRoute, order: string[]): ProposedRoute {
  const stops = order.map(id => route.stops.get(id) as Stop);
  const problem = buildProblem(stops, { ...DEFAULT_OPTIONS, ...route.options });
  const timeline = describeOrder(problem, stops, [...stops.keys()], route.trips.current.method);
  const later = rescheduleLater(
    [...route.stops.values()],
    route.trips.later,
    timeline.finish,
    route.options
  );
  return { ...route, order, timeline, trips: { ...route.trips, later } };
}

/** Swap a stop of this trip with the one before (step -1) or after it (step 1) */
export function moveStop(route: ProposedRoute, id: string, step: -1 | 1): ProposedRoute {
  const i = route.order.indexOf(id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= route.order.length) return route;
  const order = [...route.order];
  [order[i], order[j]] = [order[j], order[i]];
  return { ...retime(route, order), manual: true };
}

/**
 * Without the stops that are gone (deleted), keeping the order of the others. Stops that were
 * done stay: the time spent on the way to them is not lost
 */
export function keepStops(route: ProposedRoute, ids: ReadonlySet<string>): ProposedRoute {
  const order = route.order.filter(id => ids.has(id));
  const later = route.trips.later
    .map(trip => ({
      ...trip,
      plan: { ...trip.plan, visits: trip.plan.visits.filter(visit => ids.has(visit.id)) },
    }))
    .filter(trip => trip.plan.visits.length > 0);
  const kept = later.reduce((count, trip) => count + trip.plan.visits.length, order.length);
  const before = route.trips.later.reduce(
    (count, trip) => count + trip.plan.visits.length,
    route.order.length
  );
  if (kept === before) return route;
  return retime({ ...route, trips: { ...route.trips, later } }, order);
}

// A plan kept on this device (lib/routeSettings.ts), to show the same after the page is loaded again

/** Plans older than this are not restored: the day has moved on */
export const KEEP_ROUTE_MINUTES = 12 * 60;

/** The plan without the places of the pins, which are restored from the pins loaded */
export function storeRoute(route: ProposedRoute): StoredRoute {
  const { exclude, ...options } = route.options;
  return {
    version: 1,
    createdAt: route.createdAt,
    options: exclude ? { ...options, exclude: [...exclude] } : options,
    stops: [...route.stops.values()].map(({ position: _position, ...stop }) => stop),
    trips: route.trips,
    order: route.order,
    timeline: route.timeline,
    manual: route.manual,
  };
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isIds = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(id => typeof id === 'string');
const isTime = (value: unknown): boolean => value === null || isNumber(value);
const isPlace = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (isNumber((value as Coordinate).lat) && isNumber((value as Coordinate).lng));
const isPlan = (plan: RoutePlan | undefined): plan is RoutePlan =>
  !!plan &&
  [plan.travel, plan.wait, plan.late, plan.finish, plan.cost, plan.startTime].every(isNumber) &&
  Array.isArray(plan.visits) &&
  plan.visits.every(
    visit =>
      typeof visit?.id === 'string' &&
      [visit.arrival, visit.start, visit.wait, visit.late].every(isNumber)
  );

/** Whether it has the shape that storeRoute gives; a kept plan may be from another version */
function isStoredRoute(value: unknown): value is StoredRoute {
  const stored = value as Partial<StoredRoute> | null;
  if (!stored || stored.version !== 1 || !isNumber(stored.createdAt)) return false;
  const { options, stops, trips, order, timeline } = stored;
  // The page keeps only these options; others (speeds, limits) would be planned again with
  if (!options || Object.keys(options).some(key => !['start', 'end', 'exclude'].includes(key))) {
    return false;
  }
  if (!isPlace(options.start) || !isPlace(options.end)) return false;
  if (options.exclude !== undefined && !isIds(options.exclude)) return false;
  if (!Array.isArray(stops) || !isIds(order) || typeof stored.manual !== 'boolean') return false;
  const kinds: StopKind[] = ['delivery', 'pickup', 'visit'];
  const known = new Set(
    stops
      .filter(
        stop =>
          typeof stop?.id === 'string' &&
          kinds.includes(stop.kind) &&
          [stop.due, stop.registeredAt, stop.readyIn].every(isTime) &&
          isNumber(stop.serviceMinutes) &&
          stop.serviceMinutes >= 0
      )
      .map(s => s.id)
  );
  if (known.size !== stops.length || !isPlan(timeline) || !trips || !isPlan(trips.current)) {
    return false;
  }
  if (![trips.excluded, trips.skipped, trips.deferred].every(isIds)) return false;
  const later = trips.later;
  if (
    !Array.isArray(later) ||
    !later.every(
      trip =>
        (trip?.departBy === null || isNumber(trip?.departBy)) &&
        typeof trip.onTime === 'boolean' &&
        isPlan(trip.plan)
    )
  ) {
    return false;
  }
  // Every stop planned is kept, and the arrivals are those of the order
  const planned = [...order, ...later.flatMap(trip => trip.plan.visits.map(visit => visit.id))];
  return (
    planned.every(id => known.has(id)) &&
    timeline.visits.length === order.length &&
    timeline.visits.every((visit, i) => visit.id === order[i])
  );
}

/**
 * The plan kept, with the places of the pins loaded (positions, by ID), and the times it had.
 * null when it is not one, or older than KEEP_ROUTE_MINUTES. Pins that are gone have no place:
 * keepStops takes them out, as on a refresh.
 */
export function restoreRoute(
  stored: unknown,
  positions: ReadonlyMap<string, Coordinate>,
  now: number
): ProposedRoute | null {
  if (!isStoredRoute(stored)) return null;
  const age = now - stored.createdAt;
  if (!(age >= 0 && age <= KEEP_ROUTE_MINUTES * 60_000)) return null;
  const { exclude = [], ...options } = stored.options;
  return {
    createdAt: stored.createdAt,
    options: { ...options, exclude: new Set(exclude) },
    stops: new Map(
      stored.stops.map(stop => [stop.id, { ...stop, position: positions.get(stop.id) ?? null }])
    ),
    trips: stored.trips,
    order: stored.order,
    timeline: stored.timeline,
    manual: stored.manual,
  };
}
