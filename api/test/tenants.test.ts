import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { ApiResponse, TestClient } from './helpers/client';
import { fakeEncrypted, registerKey } from './helpers/encryption';
import { setupApp } from './helpers/setup';

const ORDER = { encrypted_data: fakeEncrypted('order') };

describe('tenants', () => {
  const ctx = setupApp();
  let operator: TestClient;
  let taro: TestClient; // member of the default tenant
  let owner: TestClient; // administrator of the other tenant
  let otherId: number;
  let otherOrderId: number;

  /** A request that names its tenant, like the web pages do */
  const requestIn = (
    tenantId: number | string,
    client: TestClient,
    method: string,
    path: string,
    body?: object
  ): Promise<ApiResponse> =>
    client.request(method, path, body, { 'x-tenant-id': String(tenantId) });

  before(async () => {
    operator = await ctx.login('admin');
    await registerKey(operator);
    taro = await ctx.login('taro');

    const created = await operator.request('POST', '/tenants', {
      name: ' そば処 ',
      email: 'Owner@example.com',
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.name, 'そば処');
    otherId = created.body.id;
    owner = await ctx.login('owner');
    await registerKey(owner);
    otherOrderId = (await owner.request('POST', '/orders', ORDER)).body.id;
  });

  it('keeps the orders of each tenant to its members', async () => {
    const own = await taro.request('POST', '/orders', { ...ORDER, tenant_id: otherId });
    const ids = async (client: TestClient): Promise<number[]> =>
      (await client.request('GET', '/orders')).body.map((order: { id: number }) => order.id);
    assert.deepEqual(await ids(taro), [own.body.id]);
    assert.deepEqual(await ids(owner), [otherOrderId]);

    const original = (await owner.request('GET', `/orders/${otherOrderId}`)).body;
    const changed = { encrypted_data: fakeEncrypted('changed') };
    const requests: [string, string, object?][] = [
      ['GET', `/orders/${otherOrderId}`],
      ['PUT', `/orders/${otherOrderId}`, changed],
      ['PUT', `/orders/${otherOrderId}/encryption`, { ...changed, history: [] }],
      ['PATCH', `/orders/${otherOrderId}/status`, { status: 'delivered' }],
      ['DELETE', `/orders/${otherOrderId}`],
    ];
    for (const [method, path, body] of requests) {
      assert.equal((await taro.request(method, path, body)).status, 404, method);
      assert.equal((await requestIn(otherId, taro, method, path, body)).status, 403, method);
    }
    assert.deepEqual((await owner.request('GET', `/orders/${otherOrderId}`)).body, original);
  });

  it('gives operators no access to the orders and members of a tenant', async () => {
    for (const path of ['/orders', '/members', '/encryption']) {
      assert.equal((await requestIn(otherId, operator, 'GET', path)).status, 403, path);
    }
  });

  it('keeps members and invitations apart', async () => {
    // The same person can be invited to both
    const invited = await owner.request('POST', '/members', { email: 'taro@example.com' });
    assert.equal(invited.status, 201);
    const emails = (await owner.request('GET', '/members')).body;
    assert.deepEqual(emails.admins, []);
    assert.deepEqual(
      emails.members.map((m: { email: string; role: string }) => [m.email, m.role]),
      [
        ['owner@example.com', 'admin'],
        ['taro@example.com', 'member'],
      ]
    );
    assert.equal((await operator.request('DELETE', `/members/${invited.body.id}`)).status, 404);

    // The new membership starts at the next login, and the page chooses the tenant
    assert.equal((await requestIn(otherId, taro, 'GET', '/orders')).status, 403);
    const again = await ctx.login('taro');
    const { user } = (await again.request('GET', '/auth/me')).body;
    assert.deepEqual(user.tenants, [
      { id: 1, name: 'Pin-Deli', role: 'member' },
      { id: otherId, name: 'そば処', role: 'member' },
    ]);
    const orders = await requestIn(otherId, again, 'GET', '/orders');
    assert.deepEqual(
      orders.body.map((order: { id: number }) => order.id),
      [otherOrderId]
    );
    assert.equal((await requestIn(otherId, again, 'GET', '/members')).status, 403);

    // Leaving one tenant does not affect the other
    await owner.request('DELETE', `/members/${invited.body.id}`);
    assert.equal((await requestIn(otherId, again, 'GET', '/orders')).status, 403);
    assert.equal((await requestIn(1, again, 'GET', '/orders')).status, 200);
  });

  it('lets administrators appoint others but not remove themselves', async () => {
    await owner.request('POST', '/members', { email: 'second@example.com', role: 'admin' });
    const second = await ctx.login('second');
    const { members } = (await second.request('GET', '/members')).body;
    const idOf = (email: string): number =>
      members.find((m: { email: string }) => m.email === email).id;

    const own = await second.request('DELETE', `/members/${idOf('second@example.com')}`);
    assert.equal(own.status, 404);
    const other = await owner.request('DELETE', `/members/${idOf('second@example.com')}`);
    assert.equal(other.status, 200);
    assert.equal((await second.request('GET', '/orders')).status, 401);
  });

  it('suspends and resumes a tenant', async () => {
    const setStatus = (status: string): Promise<ApiResponse> =>
      operator.request('PATCH', `/tenants/${otherId}/status`, { status });
    assert.equal((await setStatus('deleted')).status, 400);
    assert.equal((await setStatus('suspended')).status, 200);
    assert.equal((await owner.request('GET', '/orders')).status, 403);
    assert.equal((await setStatus('active')).status, 200);
    assert.equal((await owner.request('GET', '/orders')).status, 200);
  });

  it('lets operators add an administrator', async () => {
    const add = async (id: number, email: string): Promise<number> =>
      (await operator.request('POST', `/tenants/${id}/admins`, { email })).status;
    assert.equal(await add(otherId, 'third@example.com'), 201);
    assert.equal(await add(otherId, 'third@example.com'), 409);
    assert.equal(await add(99999, 'third@example.com'), 404);
    const list = (await operator.request('GET', '/tenants')).body;
    assert.deepEqual(list[1].admins, ['owner@example.com', 'third@example.com']);
  });

  it('lets only operators manage tenants', async () => {
    const body = { name: 'x', email: 'x@example.com' };
    for (const client of [taro, owner]) {
      assert.equal((await client.request('GET', '/tenants')).status, 403);
      assert.equal((await client.request('POST', '/tenants', body)).status, 403);
    }
    assert.equal((await operator.request('POST', '/tenants', { email: body.email })).status, 400);
  });
});
