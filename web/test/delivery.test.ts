import assert from 'node:assert/strict';
import type { Order } from '../src/plugins/delivery/index.ts';
import { describe, it } from 'node:test';
import { compareOrders } from '../src/plugins/delivery/sort.ts';

function order(
  id: number,
  status: Order['status'],
  eta: string | null,
  created_at = '2027-01-01T01:00:00Z'
): Order {
  return { id, status, eta, created_at } as unknown as Order;
}

function ids(orders: Order[]): number[] {
  return orders.sort(compareOrders).map(o => o.id as number);
}

describe('compareOrders', () => {
  it('puts delivering first, then pending, delivered and completed', () => {
    const orders = [
      order(1, 'completed', '2027-01-01T10:00'),
      order(2, 'delivered', '2027-01-01T10:00'),
      order(3, 'pending', '2027-01-01T10:00'),
      order(4, 'delivering', '2027-01-01T12:00'),
    ];
    assert.deepEqual(ids(orders), [4, 3, 2, 1]);
  });

  it('sorts by ETA within a status, orders without ETA last', () => {
    const orders = [
      order(1, 'pending', null),
      order(2, 'pending', '2027-01-01T12:00'),
      order(3, 'pending', '2027-01-01T11:00'),
    ];
    assert.deepEqual(ids(orders), [3, 2, 1]);
  });

  it('sorts orders without ETA in the order they were placed, as the API lists the newest first', () => {
    const orders = [
      order(1, 'pending', null, '2027-01-01T02:20:00Z'),
      order(2, 'pending', null, '2027-01-01T02:10:00Z'),
      order(3, 'pending', null, '2027-01-01T01:55:00Z'),
    ];
    assert.deepEqual(ids(orders), [3, 2, 1]);
  });
});
