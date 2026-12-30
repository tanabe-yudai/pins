import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import type { Pool } from 'pg';
import { TestClient } from './helpers/client';
import { fakeEncrypted, registerKey } from './helpers/encryption';
import { setupApp } from './helpers/setup';

const ORDER = { encrypted_data: fakeEncrypted('order') };

describe('tenant isolation', () => {
  const ctx = setupApp();
  let client: TestClient;
  let pool: Pool;
  let orders: typeof import('../src/repositories/orders');
  let otherTenantId: number;
  let otherOrderId: number;

  // The client belongs to the default tenant; the other order belongs to a second one
  before(async () => {
    client = await ctx.login();
    await registerKey(client);
    pool = (await import('../src/config/database')).default;
    orders = await import('../src/repositories/orders');
    const { rows } = await pool.query(
      `INSERT INTO tenants (slug, display_name) VALUES ('other', 'Other') RETURNING id`
    );
    otherTenantId = rows[0].id;
    otherOrderId = (await orders.createOrder(otherTenantId, ORDER)).id;
  });

  it('creates and lists orders only in the own tenant', async () => {
    const created = await client.request('POST', '/orders', {
      ...ORDER,
      tenant_id: otherTenantId,
    });
    assert.equal(created.status, 201);
    assert.notEqual(created.body.tenant_id, otherTenantId);

    const { body } = await client.request('GET', '/orders');
    assert.deepEqual(
      body.map((order: { id: number }) => order.id),
      [created.body.id]
    );
    const others = await orders.findAllOrders(otherTenantId);
    assert.deepEqual(
      others.map(order => order.id),
      [otherOrderId]
    );
  });

  it('answers 404 for an order of another tenant and leaves it unchanged', async () => {
    const original = await orders.findOrderWithHistory(otherTenantId, String(otherOrderId));
    const requests: [string, string, object?][] = [
      ['GET', `/orders/${otherOrderId}`],
      ['PUT', `/orders/${otherOrderId}`, { encrypted_data: fakeEncrypted('changed') }],
      ['PUT', `/orders/${otherOrderId}/encryption`, { ...ORDER, history: [] }],
      ['PATCH', `/orders/${otherOrderId}/status`, { status: 'delivered' }],
      ['DELETE', `/orders/${otherOrderId}`],
    ];
    for (const [method, path, body] of requests) {
      const res = await client.request(method, path, body);
      assert.equal(res.status, 404, method);
    }
    assert.deepEqual(
      await orders.findOrderWithHistory(otherTenantId, String(otherOrderId)),
      original
    );
  });

  it('refuses access while the tenant is suspended', async () => {
    await pool.query(`UPDATE tenants SET status = 'suspended' WHERE slug = 'default'`);
    try {
      assert.equal((await client.request('GET', '/orders')).status, 403);
    } finally {
      await pool.query(`UPDATE tenants SET status = 'active' WHERE slug = 'default'`);
    }
    assert.equal((await client.request('GET', '/orders')).status, 200);
  });
});
