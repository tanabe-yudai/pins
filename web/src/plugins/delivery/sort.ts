import type { Order } from './index';

/** Priority in lists: deliveries in progress stay on top when a status changes */
const STATUS_ORDER = ['delivering', 'pending', 'delivered', 'completed'];

/**
 * Sort by status, then by ETA (earlier first, orders without ETA last)
 */
export function compareOrders(a: Order, b: Order): number {
  const statusDiff = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
  if (statusDiff !== 0) return statusDiff;

  if (!a.eta && !b.eta) return 0;
  if (!a.eta) return 1;
  if (!b.eta) return -1;
  return new Date(a.eta).getTime() - new Date(b.eta).getTime();
}
