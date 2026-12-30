/**
 * Order helpers shared by the pages
 */
import * as api from './api';
import { toast } from './toast';
import type { Order, OrderStatus } from '../types';

/** Status priority for sorting (lower number = higher priority) */
const STATUS_PRIORITY: Record<OrderStatus, number> = {
  pending: 1,
  delivering: 2,
  delivered: 3,
  completed: 4,
};

/**
 * Sort by status priority, then by ETA (earlier first, orders without ETA last)
 */
export function sortOrders(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => {
    const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (statusDiff !== 0) return statusDiff;

    if (!a.eta && !b.eta) return 0;
    if (!a.eta) return 1;
    if (!b.eta) return -1;
    return new Date(a.eta).getTime() - new Date(b.eta).getTime();
  });
}

/**
 * Delete an order after the user confirms
 * @returns true if the order was deleted
 */
export async function confirmAndDeleteOrder(id: string): Promise<boolean> {
  if (!confirm('この案件を削除してもよろしいですか？')) {
    return false;
  }

  try {
    await api.deleteOrder(id);
    toast.success('案件を削除しました');
    return true;
  } catch (error) {
    console.error('Error deleting order:', error);
    toast.error('案件の削除に失敗しました');
    return false;
  }
}
