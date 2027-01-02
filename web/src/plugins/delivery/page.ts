/**
 * Delivery page (delivery.html), with the order in which to visit (see lib/route.ts)
 * Requires authentication
 */
import * as api from '../../lib/api';
import { getCurrentPosition, openNavigation } from '../../lib/map';
import { toast } from '../../lib/toast';
import {
  getElementById,
  formatCurrency,
  formatMinutes,
  formatTime,
  showEmptyState,
} from '../../lib/utils';
import { APP_LABELS, AUTO_REFRESH_INTERVAL } from '../../lib/config';
import { html, type SafeHtml } from '../../lib/html';
import { setSanitizedContent } from '../../lib/sanitize';
import { icon, type IconName } from '../../lib/icons';
import { initPage } from '../../lib/page';
import { geolocationErrorMessage } from '../../lib/position';
import {
  DEFAULT_OPTIONS,
  keepStops,
  moveStop,
  proposeRoute,
  restoreRoute,
  storeRoute,
} from '../../lib/route';
import {
  loadRoutePlan,
  loadRouteSettings,
  saveRoutePlan,
  saveRouteSettings,
  watchRouteSettings,
} from '../../lib/routeSettings';
import { getUseCase, statusBadge } from '../../lib/useCase';
import type {
  Coordinate,
  KeptRoutePlan,
  ProposedRoute,
  RouteSettings,
  VisitPlan,
} from '../../types';
import { STATUSES, USE_CASE_ID, type DeliveryHistory, type OrderStatus } from '.';
import { compareOrders } from './sort';
import { orderStops, PICKUP_AFTER_MINUTES, type RoutedOrder } from './stops';

/** Button that moves an order to its next status */
const NEXT_ACTIONS: Partial<
  Record<string, { status: OrderStatus; label: string; icon: IconName }>
> = {
  pending: { status: 'delivering', label: '配達開始', icon: 'truck' },
  delivering: { status: 'delivered', label: '出前済', icon: 'check' },
  delivered: { status: 'completed', label: '下げ膳済', icon: 'dishes' },
};

/** After this, the plan says that its times are old */
const STALE_MINUTES = 5;

// State
let orders: RoutedOrder[] = [];
let settings: RouteSettings = { home: null, excluded: [] };
let includePickups = true;
let route: ProposedRoute | null = null;
/** Whether the plan on screen has the dishes to collect */
let plannedPickups = true;
/** Orders whose status is being changed, so that a second press does not send it again */
const sending = new Set<string>();
/** Counts the loads, so that an older answer does not overwrite a newer one */
let generation = 0;
/** Why the plan does not start at the current position, if it does not */
let startNotice = '';
/** What waits for the current position */
let locating: 'route' | 'home' | null = null;
/** The plan kept on this device, restored once the orders are loaded */
let kept: KeptRoutePlan | null = null;

const isActive = (order: RoutedOrder): boolean => order.status !== 'completed';
const isExcluded = (id: string): boolean => settings.excluded.includes(id);
const samePlace = (a: Coordinate | null | undefined, b: Coordinate | null | undefined) =>
  a?.lat === b?.lat && a?.lng === b?.lng;

/**
 * Load orders from API
 */
async function loadOrders(): Promise<void> {
  const current = ++generation;
  let loaded: RoutedOrder[];
  try {
    // The history tells when dishes may be collected
    loaded = (await api.getPinsWithHistory()) as RoutedOrder[];
  } catch (error) {
    console.error('Error loading orders:', error);
    toast.error('案件の読み込みに失敗しました');
    return;
  }
  if (current !== generation) return;
  // The store has another use case now: the page sends the user to the list
  if (loaded.some(order => !Object.hasOwn(STATUSES, order.status))) {
    window.location.reload();
    return;
  }
  orders = loaded;
  if (kept) {
    restorePlan(kept);
    kept = null;
  }
  const before = route;
  if (route) route = keepStops(route, new Set(orders.map(order => String(order.id))));
  if (route !== before) savePlan();
  // Unchecked orders are forgotten once they are done
  const done = new Set(orders.filter(order => !isActive(order)).map(order => String(order.id)));
  if (settings.excluded.some(id => done.has(id))) {
    updateSettings({ excluded: settings.excluded.filter(id => !done.has(id)) });
  }
  render();
}

/** What the page keeps with the plan */
interface KeptPlan {
  route: unknown;
  notice: string;
  plannedPickups: boolean;
  includePickups: boolean;
}

/** Keep the plan on this device, with the notice and the settings it was made with */
function savePlan(): void {
  if (!route) return;
  const plan: KeptPlan = {
    route: storeRoute(route),
    notice: startNotice,
    plannedPickups,
    includePickups,
  };
  saveRoutePlan(plan).catch(error => {
    console.error('Error saving the plan:', error);
    toast.error('この端末への保存に失敗しました');
  });
}

/** The plan kept before the page was loaded again, if it is still good; if not, it is removed */
function restorePlan({ value, discard }: KeptRoutePlan): void {
  const plan = (value ?? {}) as Partial<KeptPlan>;
  const positions = new Map(
    orders.map(order => [String(order.id), { lat: order.lat, lng: order.lng }])
  );
  let back: ProposedRoute | null = null;
  let restored: ProposedRoute | null = null;
  try {
    back = restoreRoute(plan.route, positions, Date.now());
    // Pins gone since are taken out as on a refresh; a plan that cannot be timed again is no good
    if (back) restored = keepStops(back, new Set(positions.keys()));
  } catch (error) {
    console.warn('The plan kept could not be restored:', error);
  }
  if (!restored) {
    discard();
    return;
  }
  route = restored;
  startNotice = typeof plan.notice === 'string' ? plan.notice : '';
  plannedPickups = plan.plannedPickups !== false;
  includePickups = plan.includePickups !== false;
  if (restored !== back) savePlan();
}

function updateSettings(changes: Partial<RouteSettings>): void {
  settings = { ...settings, ...changes };
  saveRouteSettings(settings).catch(error => {
    console.error('Error saving route settings:', error);
    toast.error('この端末への保存に失敗しました');
  });
}

// ========================================
// Plan
// ========================================

/**
 * Plan from the current position. Without it, from the store, or else from the first order
 */
async function propose(): Promise<void> {
  locating = 'route';
  render();
  let start: Coordinate | null;
  try {
    start = await getCurrentPosition();
    startNotice = '';
  } catch (error) {
    start = settings.home;
    const from = settings.home ? '店から出る' : '最初の案件から始める';
    startNotice = `${geolocationErrorMessage(error)}。現在地が分からないため、${from}計算です`;
  }
  locating = null;
  const now = Date.now();
  const options = { start, end: settings.home, exclude: new Set(settings.excluded) };
  route = proposeRoute(orderStops(orders, now, includePickups), options, now);
  plannedPickups = includePickups;
  savePlan();
  render();
}

/**
 * Remember the current position as the store, where trips end and later trips start
 */
async function setHome(): Promise<void> {
  if (
    !confirm(
      '今、店にいますか？\n今いる場所を店の位置にします。店の外で決めると、戻る時刻がずれます'
    )
  ) {
    return;
  }
  locating = 'home';
  render();
  try {
    updateSettings({ home: await getCurrentPosition() });
    toast.success('店の位置を決めました。順番を作り直すと使われます');
  } catch (error) {
    toast.error(geolocationErrorMessage(error));
  } finally {
    locating = null;
    render();
  }
}

/** What happened to an order since the plan was made */
function isDoneSincePlan(order: RoutedOrder): boolean {
  const kind = route?.stops.get(String(order.id))?.kind;
  if (kind === 'delivery') return order.status === 'delivered' || order.status === 'completed';
  if (kind === 'pickup') return order.status === 'completed';
  return false;
}

/** Epoch milliseconds of a minute of the plan */
const planTime = (minutes: number): number => (route?.createdAt ?? 0) + minutes * 60_000;
const clock = (minutes: number): string => formatTime(planTime(minutes));

// ========================================
// Cards
// ========================================

interface CardOptions {
  /** Position in its trip, from 0 */
  seq?: number;
  /** In a later trip */
  later?: boolean;
  /** Arrival, if known */
  visit?: VisitPlan;
  movable?: boolean;
  isNext?: boolean;
  checkable?: boolean;
  /** Why it waits */
  note?: string;
}

function timeChip(order: RoutedOrder): SafeHtml {
  // Just delivered in this trip: not yet dishes to collect
  if (order.status === 'delivered' && !isDoneSincePlan(order)) {
    return html`<span class="route-chip">器の回収</span>`;
  }
  if (order.eta) {
    const eta = formatTime(new Date(order.eta).getTime());
    return html`<span class="route-chip route-chip-fixed">${icon('clock')}${eta} 指定</span>`;
  }
  // Two short chips: one long chip does not fit beside the buttons at 360px
  const placed = formatTime(new Date(order.created_at).getTime());
  return html`<span class="route-chip">時間指定なし</span><span class="route-chip">受付 ${placed}</span>`;
}

function timingHtml(order: RoutedOrder, visit: VisitPlan): SafeHtml {
  const parts = [html`<span class="route-arrive">到着 ${clock(visit.arrival)}</span>`];
  if (visit.late > 0.5) {
    parts.push(html`<span class="route-late">指定より ${Math.round(visit.late)} 分遅れ</span>`);
  } else if (order.status !== 'delivered') {
    if (order.eta) {
      parts.push(html`<span class="route-ok">間に合う</span>`);
    } else {
      const waited = (planTime(visit.arrival) - new Date(order.created_at).getTime()) / 60_000;
      parts.push(html`<span class="route-muted">受付から ${Math.round(waited)} 分</span>`);
    }
  }
  if (visit.wait > 0.5) {
    parts.push(
      html`<span class="route-wait">${clock(visit.start)} まで ${Math.round(visit.wait)} 分待つ</span>`
    );
  }
  return html`<div class="route-timing">${parts}</div>`;
}

function moveButtons(id: string): SafeHtml {
  const order = route?.order ?? [];
  const i = order.indexOf(id);
  // A done order keeps its place: swapping with it would move the times already spent
  const open = (j: number): boolean => {
    const other = orders.find(o => String(o.id) === order[j]);
    return other !== undefined && !isDoneSincePlan(other);
  };
  return html`
    <div class="route-move">
      <button class="btn-icon" data-move="${id}" data-step="-1" aria-label="上へ" ${open(i - 1) ? '' : 'disabled'}>${icon('chevronUp')}</button>
      <button class="btn-icon" data-move="${id}" data-step="1" aria-label="下へ" ${open(i + 1) ? '' : 'disabled'}>${icon('chevronDown')}</button>
    </div>`;
}

function cardHtml(order: RoutedOrder, options: CardOptions = {}): SafeHtml {
  const { seq, later = false, visit, movable = false, isNext = false, checkable = true } = options;
  const id = String(order.id);
  const done = isDoneSincePlan(order);
  const nextAction = NEXT_ACTIONS[order.status];
  const classes = [
    'delivery-card',
    isExcluded(id) ? 'route-off' : '',
    done ? 'route-done' : '',
    isNext ? 'route-next' : '',
  ];

  let timing: SafeHtml | null = null;
  if (done) {
    const label = STATUSES[order.status as OrderStatus]?.label ?? order.status;
    timing = html`<div class="route-timing"><span class="route-ok">${label}（この便では済み）</span></div>`;
  } else if (visit) {
    timing = timingHtml(order, visit);
  }

  return html`
    <div class="${classes.filter(Boolean).join(' ')}" data-order-id="${id}">
      <div class="delivery-place">
        ${isNext ? html`<span class="route-next-label">次に行く先</span>` : ''}
        <div class="route-top">
          ${seq !== undefined ? html`<span class="route-seq${later ? ' route-seq-later' : ''}" aria-label="${seq + 1} 番目">${seq + 1}</span>` : ''}
          <div class="order-header">
            <span class="order-id">#${order.id}</span>
            ${statusBadge(order.status)}
            ${timeChip(order)}
          </div>
          ${movable && !done ? moveButtons(id) : ''}
        </div>
        ${order.customer_name ? html`<div class="order-name">${order.customer_name}</div>` : ''}
        <div class="order-address">${order.address}</div>
        ${order.note ? html`<div class="order-note">${icon('note')}<span>${order.note}</span></div>` : ''}
        ${timing}
        ${options.note ? html`<div class="route-muted">${options.note}</div>` : ''}
        ${
          checkable
            ? html`<label class="route-check"><input type="checkbox" data-check="${id}" ${isExcluded(id) ? '' : 'checked'}>この案件を回る</label>`
            : ''
        }
      </div>
      <div class="order-meta">
        <span>${icon('banknote')}${formatCurrency(order.amount)}</span>
      </div>

      ${
        order.status === 'delivering' && order.amount && !done
          ? html`
      <div class="change-calculator">
        <label for="received-${order.id}">受取金額</label>
        <div class="change-calculator-input">
          <input
            type="number"
            inputmode="numeric"
            id="received-${order.id}"
            class="received-amount-input"
            data-order-id="${order.id}"
            data-amount="${order.amount}"
            placeholder="受け取った金額"
          />
          <span>円</span>
        </div>
        <div class="change-display" data-order-id="${order.id}"></div>
      </div>
      `
          : ''
      }

      ${
        done
          ? ''
          : html`
      <div class="delivery-actions">
        ${nextAction ? html`<button class="btn-primary" data-action="${nextAction.status}" ${sending.has(id) ? 'disabled' : ''}>${icon(nextAction.icon)}${nextAction.label}</button>` : ''}
        <button class="btn-secondary" data-action="navigate">${icon('navigation')}ナビ起動</button>
      </div>`
      }
    </div>`;
}

// ========================================
// Page
// ========================================

function plannerHtml(active: RoutedOrder[]): SafeHtml {
  const disabled = locating ? 'disabled' : '';
  const homeLabel = (label: string): string =>
    locating === 'home' ? '現在地を確かめています…' : label;
  // Once set, the button is small: a press away from the store would put every time wrong
  const homeHtml = settings.home
    ? html`<div class="route-home route-muted">${icon('house')}店の位置は決めてあります
        <button class="btn-secondary btn-remove" id="setHome" ${disabled}>${homeLabel('今いる場所で決め直す')}</button></div>`
    : html`<div class="route-notice">店の位置が決まっていません。店にいるときに決めると、店に戻る時刻と、次の便の店を出る目安が出ます。
        <button class="btn-secondary" id="setHome" ${disabled}>${icon('house')}${homeLabel('今いる場所を店の位置にする')}</button></div>`;

  const parts = [
    html`
    <label class="route-check"><input type="checkbox" id="includePickups" ${includePickups ? 'checked' : ''}>下げ膳も回る（出前済から ${PICKUP_AFTER_MINUTES} 分たったもの）</label>
    <div class="route-muted">出発: 現在地・終わり: ${settings.home ? '店に戻る' : '最後の案件'}</div>
    ${homeHtml}
    <button class="btn-primary" data-propose ${disabled}>${icon('route')}${
      locating === 'route' ? '現在地を確かめています…' : route ? '順番を作り直す' : '順番を提案'
    }</button>`,
  ];
  if (!route) return html`${parts}`;

  const t = route.timeline;
  const back = route.options.end
    ? html`<span>${icon('house')}店に戻る ${clock(t.finish)}</span>`
    : html`<span>終わる ${clock(t.finish)}</span>`;
  parts.push(html`
    <div class="route-summary">
      <div class="route-line"><strong>${formatTime(route.createdAt)} に作成</strong>${back}<span>移動 約 ${formatMinutes(t.travel)}</span></div>
      <div class="route-line route-muted"><span>時間指定の遅れ ${Math.round(t.late)} 分</span>${t.wait > 0.5 ? html`<span>待ち ${Math.round(t.wait)} 分</span>` : ''}${route.manual ? html`<span><strong>手で並べ替えました</strong></span>` : ''}</div>
    </div>`);
  if (startNotice) parts.push(html`<div class="route-notice">${startNotice}</div>`);

  // In the order of the trip, those outside it last
  const seq = new Map(route.order.map((id, i) => [id, i]));
  const position = (order: RoutedOrder): number => seq.get(String(order.id)) ?? Infinity;
  const carrying = active
    .filter(order => order.status === 'delivering')
    .sort((a, b) => position(a) - position(b));
  const carried = carrying.map(order => {
    const i = position(order);
    return html`<span class="status-badge" style="--status-color: ${STATUSES.delivering.color}">#${order.id}（${i < Infinity ? `${i + 1} 番目` : '順番の外'}）</span>`;
  });
  parts.push(
    html`<div class="route-carrying route-muted">積んでいる（配達中）: ${carried.length ? carried : 'なし'}</div>`
  );

  const stale: string[] = [];
  const age = Math.floor((Date.now() - route.createdAt) / 60_000);
  if (age >= STALE_MINUTES) {
    stale.push(
      `作成から ${age} 分たちました。到着の目安は ${formatTime(route.createdAt)} の計算のままです`
    );
  }
  const fresh = active.filter(
    order =>
      !route?.stops.has(String(order.id)) &&
      !isExcluded(String(order.id)) &&
      order.status !== 'delivered'
  );
  if (fresh.length) stale.push(`新しい案件が ${fresh.length} 件あります（順番には入っていません）`);
  if (route.order.some(isExcluded)) stale.push('この便から外した案件があります');
  if (route.trips.excluded.some(id => !isExcluded(id)))
    stale.push('チェックを戻した案件があります');
  if (!samePlace(route.options.end, settings.home)) stale.push('店の位置が変わりました');
  if (plannedPickups !== includePickups) stale.push('「下げ膳も回る」を変えました');
  if (stale.length) {
    parts.push(
      html`<div class="route-notice">${stale.join('。')}。<button class="btn-secondary btn-remove" data-propose ${disabled}>作り直す</button></div>`
    );
  }
  return html`${parts}`;
}

function section(title: string, hint: string, cards: SafeHtml[]): SafeHtml | null {
  if (!cards.length) return null;
  return html`
    <h3 class="route-section-title">${title} <span class="route-muted">${hint}</span></h3>
    <div class="delivery-list">${cards}</div>`;
}

function listHtml(active: RoutedOrder[]): SafeHtml | null {
  if (!route) {
    return section(
      '案件',
      '状態 → 時間指定は時刻順 → 時間指定なしは受付順。「順番を提案」を押すと並べ替えます',
      [...active].sort(compareOrders).map(order => cardHtml(order))
    );
  }

  const byId = new Map(active.map(order => [String(order.id), order]));
  const { order: sequence, timeline, trips, stops } = route;

  const nextId = sequence.find(id => {
    const order = byId.get(id);
    return order && !isDoneSincePlan(order) && !isExcluded(id);
  });
  // Orders done in this trip stay in it, even once the dishes are back (completed)
  const all = new Map(orders.map(order => [String(order.id), order]));
  const current = sequence.flatMap((id, i) => {
    const order = all.get(id);
    const visit = timeline.visits[i];
    return order ? [cardHtml(order, { seq: i, visit, movable: true, isNext: id === nextId })] : [];
  });

  const later = trips.later.map((trip, n) => {
    let head: string;
    if (trip.departBy === null) {
      head = '店の位置を決めると、店を出る目安が出ます';
    } else if (trip.onTime) {
      head = `${clock(trip.departBy)} までに店を出れば、すべて指定の時刻に間に合います`;
    } else if (trip.plan.late <= 0.5) {
      // This trip is on time; one after it is not, and says so
      head = `${clock(trip.departBy)} に店を出れば、この便は指定の時刻に間に合います`;
    } else if (trip.plan.method === 'heuristic') {
      head = `指定に間に合う順番が見つかりませんでした（${clock(trip.departBy)} 出発の見込み）`;
    } else {
      // Kept apart only when this trip would be no less late with it (planTrips)
      head = `指定に間に合いません。この便に入れても遅れは減らないため、${clock(trip.departBy)} に店に戻ってから出ます`;
    }
    const back =
      trip.departBy === null
        ? ''
        : html`<div class="route-muted">店に戻る ${clock(trip.plan.finish)}</div>`;
    const cards = trip.plan.visits.flatMap((visit, i) => {
      const order = byId.get(visit.id);
      const known = trip.departBy === null ? undefined : visit;
      return order ? [cardHtml(order, { seq: i, later: true, visit: known })] : [];
    });
    const title = `次の便${trips.later.length > 1 ? ` ${n + 1}` : ''}`;
    return cards.length
      ? section(title, '1 時間より先の時間指定。この便のあと、店から出ます', [
          html`<div class="route-trip-head">${icon('house')}${head}${back}</div>`,
          ...cards,
        ])
      : null;
  });

  const deferred = trips.deferred.flatMap(id => {
    const order = byId.get(id);
    if (!order) return [];
    // Not ready yet, or beyond the most stops in one trip
    const readyIn = stops.get(id)?.readyIn ?? null;
    const note =
      readyIn !== null && readyIn > 0
        ? `器の回収は ${clock(readyIn)} から（出前済から ${PICKUP_AFTER_MINUTES} 分）`
        : `1 回に回れる ${DEFAULT_OPTIONS.maxStops} 件を超えた分`;
    return [cardHtml(order, { note })];
  });

  const skipped = trips.skipped
    .filter(id => !isExcluded(id))
    .flatMap(id => byId.get(id) ?? [])
    .map(order => cardHtml(order, { checkable: false }));

  // Every other order is listed too, so that its status can still be changed
  const planned = new Set([
    ...sequence,
    ...trips.later.flatMap(trip => trip.plan.visits.map(visit => visit.id)),
    ...trips.deferred,
  ]);
  const isPlanned = (order: RoutedOrder): boolean => planned.has(String(order.id));
  const off = active.filter(order => isExcluded(String(order.id)) && !isPlanned(order));
  const others = active
    .filter(order => {
      const id = String(order.id);
      return !isPlanned(order) && !isExcluded(id) && !trips.skipped.includes(id);
    })
    .sort(compareOrders);

  return html`${[
    section('この便', `${sequence.length} 件。↑↓ で入れ替えられます`, current) ??
      html`<div class="card route-muted">回る案件がありません</div>`,
    section(
      '新着・変更',
      'まだ順番に入っていません。「作り直す」で入ります',
      others.map(order => cardHtml(order))
    ),
    ...later,
    section('後で回る', '', deferred),
    section(
      '外した案件',
      'チェックを戻して「作り直す」と入ります',
      off.map(order => cardHtml(order))
    ),
    section('位置が分からない案件', '順番に入れていません', skipped),
  ]}`;
}

/**
 * Display the plan and the orders
 */
function render(): void {
  const active = orders.filter(isActive);
  const planner = getElementById('routePlanner');
  const deliveryList = getElementById('deliveryList');

  // The list is rebuilt on every refresh, so keep what is being typed
  const typed = new Map<string, string>();
  document.querySelectorAll<HTMLInputElement>('.received-amount-input').forEach(input => {
    if (input.value) typed.set(input.id, input.value);
  });
  const focused = document.activeElement;
  const focusedId = focused?.matches('.received-amount-input') ? focused.id : undefined;

  setSanitizedContent(planner, plannerHtml(active));
  if (active.length === 0 && !route) {
    showEmptyState(deliveryList, '配達案件がありません');
  } else {
    setSanitizedContent(deliveryList, listHtml(active) ?? html``);
  }

  typed.forEach((value, id) => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (input) input.value = value;
  });
  if (focusedId) document.getElementById(focusedId)?.focus();
  document.querySelectorAll<HTMLInputElement>('.received-amount-input').forEach(showChange);
}

/**
 * Show the change for the received amount
 */
function showChange(input: HTMLInputElement): void {
  const orderId = input.getAttribute('data-order-id');
  const amount = parseInt(input.getAttribute('data-amount') || '0');
  const receivedAmount = parseInt(input.value) || 0;

  if (!orderId) return;

  const changeDisplay = document.querySelector<HTMLDivElement>(
    `.change-display[data-order-id="${orderId}"]`
  );

  if (!changeDisplay) return;

  if (receivedAmount > 0) {
    const change = receivedAmount - amount;
    if (change >= 0) {
      changeDisplay.textContent = `お釣り ¥${change.toLocaleString()}`;
      changeDisplay.className = 'change-display change-ok';
    } else {
      changeDisplay.textContent = `不足 ¥${Math.abs(change).toLocaleString()}`;
      changeDisplay.className = 'change-display change-short';
    }
  } else {
    changeDisplay.textContent = '';
  }
}

/**
 * Update order status
 */
async function updateStatus(orderId: string, newStatus: OrderStatus): Promise<void> {
  if (sending.has(orderId)) return;
  if (!confirm(`ステータスを「${STATUSES[newStatus].label}」に変更しますか？`)) {
    return;
  }

  try {
    // Get received amount from input if it exists
    const receivedAmountInput = document.querySelector<HTMLInputElement>(
      `.received-amount-input[data-order-id="${orderId}"]`
    );
    const receivedAmount = receivedAmountInput ? parseInt(receivedAmountInput.value) || null : null;

    const contents: DeliveryHistory = { note: null, received_amount: receivedAmount };
    sending.add(orderId);
    render();
    await api.updateStatus(orderId, newStatus, receivedAmount === null ? null : contents);
    toast.success('ステータスを更新しました');
    await loadOrders();
  } catch (error) {
    console.error('Error updating status:', error);
    toast.error('ステータスの更新に失敗しました');
  } finally {
    sending.delete(orderId);
    render();
  }
}

/** One listener for the whole page, whose content is rebuilt on every refresh */
function listen(container: HTMLElement): void {
  container.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;

    if (button.hasAttribute('data-propose')) {
      propose();
    } else if (button.id === 'setHome') {
      setHome();
    } else if (button.dataset.move && route) {
      route = moveStop(route, button.dataset.move, button.dataset.step === '-1' ? -1 : 1);
      savePlan();
      render();
    } else if (button.dataset.action) {
      const orderId = button.closest('[data-order-id]')?.getAttribute('data-order-id');
      const order = orders.find(({ id }) => String(id) === orderId);
      if (!order) return;
      if (button.dataset.action === 'navigate') openNavigation(order);
      else updateStatus(String(order.id), button.dataset.action as OrderStatus);
    }
  });

  container.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    if (input.id === 'includePickups') {
      includePickups = input.checked;
      savePlan();
      render();
    } else if (input.dataset.check) {
      const id = input.dataset.check;
      const excluded = settings.excluded.filter(other => other !== id);
      updateSettings({ excluded: input.checked ? excluded : [...excluded, id] });
      render();
    }
  });

  container.addEventListener('input', event => {
    const input = event.target as HTMLInputElement;
    if (input.matches('.received-amount-input')) showChange(input);
  });
}

/**
 * Initialize page
 */
async function init(): Promise<void> {
  await initPage(APP_LABELS.pageDeliveryUpdate);
  if (getUseCase().id !== USE_CASE_ID) {
    window.location.href = 'orders.html';
    return;
  }

  [settings, kept] = await Promise.all([loadRouteSettings(), loadRoutePlan()]);
  watchRouteSettings(changed => {
    settings = changed;
    render();
  });
  listen(getElementById('deliveryPage'));

  // Initial load
  loadOrders();

  // Auto-refresh
  setInterval(loadOrders, AUTO_REFRESH_INTERVAL);
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
