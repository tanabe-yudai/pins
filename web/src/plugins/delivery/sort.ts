import type { Order } from './index';

/** Priority in lists: deliveries in progress stay on top when a status changes */
const STATUS_ORDER = ['delivering', 'pending', 'delivered', 'completed'];

const time = (date: string): number => new Date(date).getTime();

/**
 * Sort by status, then orders with a time agreed (ETA) by that time, then those without one in
 * the order they were placed
 */
export function compareOrders(a: Order, b: Order): number {
  const statusDiff = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
  if (statusDiff !== 0) return statusDiff;

  if (!a.eta && !b.eta) return time(a.created_at) - time(b.created_at);
  if (!a.eta) return 1;
  if (!b.eta) return -1;
  return time(a.eta) - time(b.eta);
}
