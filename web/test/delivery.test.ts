import assert from 'node:assert/strict';
import type { Order } from '../src/plugins/delivery/index.ts';
import { describe, it } from 'node:test';
import { compareOrders } from '../src/plugins/delivery/sort.ts';

function order(id: number, status: Order['status'], eta: string | null): Order {
  return { id, status, eta } as unknown as Order;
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
});
