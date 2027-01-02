/**
 * Orders as the stops of a trip (see lib/route.ts). Only types are imported, so that the tests
 * can load this file without a bundler.
 */
import type { PinWithHistory, Stop } from '../../types';
import type { DeliveryContents, DeliveryHistory } from './index';

export type RoutedOrder = PinWithHistory<DeliveryContents, DeliveryHistory>;

/** Dishes are collected this long after 出前済, when the customer has eaten */
export const PICKUP_AFTER_MINUTES = 30;

/** Minutes at the door: handing over and payment, or taking the dishes */
const DELIVERY_MINUTES = 3;
const PICKUP_MINUTES = 1.5;

/** Minutes from now (epoch milliseconds) to a time; NaN if it is not one */
const minutesFrom = (now: number, time: string): number =>
  (new Date(time).getTime() - now) / 60_000;

/** When the order was last delivered (出前済), from its history */
function deliveredAt(order: RoutedOrder): string | null {
  const times = order.history.filter(entry => entry.status === 'delivered');
  return (
    times
      .map(entry => entry.changed_at)
      .sort()
      .at(-1) ?? null
  );
}

/**
 * Orders to bring (待機中, 配達中) and, if asked, dishes to collect (配達済).
 * A time in 配達予定時刻 was agreed with the customer (時間指定); without one, the order goes
 * wherever it adds the least detour.
 */
export function orderStops(
  orders: readonly RoutedOrder[],
  now: number,
  includePickups: boolean
): Stop[] {
  return orders.flatMap((order): Stop[] => {
    const base = { id: String(order.id), position: { lat: order.lat, lng: order.lng } };
    if (order.status === 'pending' || order.status === 'delivering') {
      return [
        {
          ...base,
          kind: 'delivery',
          due: order.eta ? minutesFrom(now, order.eta) : null,
          registeredAt: minutesFrom(now, order.created_at),
          serviceMinutes: DELIVERY_MINUTES,
          readyIn: null,
        },
      ];
    }
    if (order.status === 'delivered' && includePickups) {
      const delivered = deliveredAt(order);
      return [
        {
          ...base,
          kind: 'pickup',
          due: null,
          registeredAt: null,
          serviceMinutes: PICKUP_MINUTES,
          readyIn: delivered ? minutesFrom(now, delivered) + PICKUP_AFTER_MINUTES : null,
        },
      ];
    }
    return [];
  });
}
