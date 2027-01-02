import assert from 'node:assert/strict';
import type { Order } from '../src/plugins/delivery/index.ts';
import { describe, it } from 'node:test';
import { compareOrders } from '../src/plugins/delivery/sort.ts';
import { orderStops, type RoutedOrder } from '../src/plugins/delivery/stops.ts';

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

describe('orderStops', () => {
  const NOW = Date.parse('2027-01-02T02:30:00Z');

  function routed(id: number, status: string, fields: Partial<RoutedOrder> = {}): RoutedOrder {
    return {
      id,
      status,
      lat: 35,
      lng: 135,
      eta: null,
      created_at: '2027-01-02T02:00:00Z',
      history: [],
      ...fields,
    } as unknown as RoutedOrder;
  }

  it('gives orders with a time an agreed time, and all of them when they were placed', () => {
    const [timed, blank] = orderStops(
      [
        routed(1, 'pending', { eta: new Date(NOW + 45 * 60_000).toISOString() }),
        routed(2, 'delivering'),
      ],
      NOW,
      true
    );
    assert.equal(timed.kind, 'delivery');
    assert.equal(timed.due, 45);
    assert.equal(timed.registeredAt, -30);
    assert.equal(blank.due, null, 'a blank time is no time: wherever it fits');
    assert.deepEqual(blank.position, { lat: 35, lng: 135 });
  });

  it('collects the dishes 30 minutes after the last 出前済, only if asked', () => {
    const delivered = routed(3, 'delivered', {
      history: [
        { status: 'delivering', changed_at: '2027-01-02T02:05:00Z' },
        { status: 'delivered', changed_at: '2027-01-02T02:20:00Z' },
      ] as RoutedOrder['history'],
    });
    const [pickup] = orderStops([delivered], NOW, true);
    assert.equal(pickup.kind, 'pickup');
    assert.equal(pickup.readyIn, 20, '02:20 + 30 minutes is 20 minutes from 02:30');
    assert.equal(pickup.due, null);
    assert.deepEqual(orderStops([delivered], NOW, false), []);
  });

  it('leaves out completed orders', () => {
    assert.deepEqual(orderStops([routed(4, 'completed')], NOW, true), []);
  });
});
