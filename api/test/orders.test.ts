import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { TestClient } from './helpers/client';
import { fakeEncrypted, registerKey } from './helpers/encryption';
import { setupApp } from './helpers/setup';

describe('orders API', () => {
  const ctx = setupApp();
  let client: TestClient;

  before(async () => {
    client = await ctx.login();
    await registerKey(await ctx.login('admin'));
  });

  const createOrder = async (): Promise<number> => {
    const res = await client.request('POST', '/orders', { encrypted_data: fakeEncrypted('order') });
    assert.equal(res.status, 201);
    return res.body.id;
  };

  it('reports health without authentication', async () => {
    const res = await ctx.newClient().request('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'connected');
  });

  it('creates an order as pending and records the first history entry', async () => {
    const encrypted_data = fakeEncrypted('new order');
    const created = await client.request('POST', '/orders', { encrypted_data });
    assert.equal(created.status, 201);
    assert.equal(created.body.status, 'pending');
    assert.equal(created.body.encrypted_data, encrypted_data);

    const { status, body } = await client.request('GET', `/orders/${created.body.id}`);
    assert.equal(status, 200);
    assert.equal(body.encrypted_data, encrypted_data);
    assert.equal(body.history.length, 1);
    assert.equal(body.history[0].status, 'pending');
  });

  it('never stores plaintext', async () => {
    const plaintext = { address: '東京都渋谷区神南1-1-1', lat: 35.6627, lng: 139.6981 };
    const refused = [plaintext, { encrypted_data: '東京都渋谷区神南1-1-1' }, { encrypted_data: 1 }];
    for (const body of refused) {
      const res = await client.request('POST', '/orders', body);
      assert.equal(res.status, 400);
      assert.equal(res.body.error, '暗号化されたデータが必要です');
    }

    const { body } = await client.request('POST', '/orders', {
      ...plaintext,
      encrypted_data: fakeEncrypted('order'),
    });
    for (const key of ['address', 'lat', 'lng']) assert.equal(body[key], null);
  });

  it('lists orders, newest first', async () => {
    const first = await createOrder();
    const second = await createOrder();
    const { body } = await client.request('GET', '/orders');
    const ids = body.map((order: { id: number }) => order.id);
    assert.ok(ids.indexOf(second) < ids.indexOf(first));
  });

  it('updates the status and records history', async () => {
    const id = await createOrder();
    const res = await client.request('PATCH', `/orders/${id}/status`, { status: 'delivering' });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'delivering');
    const encrypted_data = fakeEncrypted('received 2000');
    await client.request('PATCH', `/orders/${id}/status`, { status: 'delivered', encrypted_data });

    const { body } = await client.request('GET', `/orders/${id}`);
    assert.deepEqual(
      body.history.map((h: Record<string, unknown>) => [h.status, h.encrypted_data]),
      [
        ['delivered', encrypted_data],
        ['delivering', null],
        ['pending', null],
      ]
    );
  });

  it('refuses plaintext in a status update and leaves the status', async () => {
    const id = await createOrder();
    const res = await client.request('PATCH', `/orders/${id}/status`, {
      status: 'delivering',
      encrypted_data: 'plain note',
    });
    assert.equal(res.status, 400);
    const { body } = await client.request('GET', `/orders/${id}`);
    assert.equal(body.status, 'pending');
    assert.equal(body.history.length, 1);
  });

  it('rejects a missing or unknown status', async () => {
    const id = await createOrder();
    const missing = await client.request('PATCH', `/orders/${id}/status`, {});
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error, 'ステータスは必須です');
    const unknown = await client.request('PATCH', `/orders/${id}/status`, { status: 'lost' });
    assert.equal(unknown.status, 400);
  });

  it('replaces the contents', async () => {
    const id = await createOrder();
    const encrypted_data = fakeEncrypted('changed order');
    const res = await client.request('PUT', `/orders/${id}`, { encrypted_data });
    assert.equal(res.status, 200);
    assert.equal(res.body.encrypted_data, encrypted_data);
  });

  it('deletes an order', async () => {
    const id = await createOrder();
    const res = await client.request('DELETE', `/orders/${id}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { message: '案件を削除しました', id });
    assert.equal((await client.request('GET', `/orders/${id}`)).status, 404);
  });

  it('returns 404 for a missing order and 400 for a bad id', async () => {
    const requests: [string, string, object?][] = [
      ['GET', '/orders/999999'],
      ['PUT', '/orders/999999', { encrypted_data: fakeEncrypted('order') }],
      ['PATCH', '/orders/999999/status', { status: 'delivered' }],
      ['DELETE', '/orders/999999'],
    ];
    for (const [method, path, body] of requests) {
      const res = await client.request(method, path, body);
      assert.equal(res.status, 404, method);
      assert.equal(res.body.error, '案件が見つかりません');
    }
    const bad = await client.request('GET', '/orders/abc');
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error, '有効なIDを指定してください');
  });

  it('returns 404 for an unknown route', async () => {
    const res = await client.request('GET', '/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.error, 'Not Found: /api/nope');
  });
});
