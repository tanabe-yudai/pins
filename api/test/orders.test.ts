import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { TestClient } from './helpers/client';
import { setupApp } from './helpers/setup';

const ORDER = {
  customer_name: '田中様',
  address: '東京都渋谷区神南1-1-1',
  lat: 35.6627,
  lng: 139.6981,
  amount: 1500,
  eta: '2030-01-02T03:04',
  duration: 15,
  note: 'マンション1階',
};

describe('orders API', () => {
  const ctx = setupApp();
  let client: TestClient;

  before(async () => {
    client = await ctx.login();
  });

  const createOrder = async (overrides: object = {}): Promise<number> => {
    const res = await client.request('POST', '/orders', { ...ORDER, ...overrides });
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
    const created = await client.request('POST', '/orders', ORDER);
    assert.equal(created.status, 201);
    assert.equal(created.body.status, 'pending');
    assert.equal(created.body.customer_name, ORDER.customer_name);
    assert.equal(created.body.amount, 1500);

    const { status, body } = await client.request('GET', `/orders/${created.body.id}`);
    assert.equal(status, 200);
    assert.equal(body.address, ORDER.address);
    assert.equal(body.lat, '35.66270000');
    assert.equal(body.history.length, 1);
    assert.equal(body.history[0].status, 'pending');
    assert.equal(body.history[0].note, 'Order created');
  });

  it('stores null for omitted optional fields and keeps an amount of 0', async () => {
    const { body } = await client.request('POST', '/orders', { address: ' 住所のみ ', amount: 0 });
    assert.equal(body.address, '住所のみ');
    assert.equal(body.amount, 0);
    assert.equal(body.lat, '0.00000000');
    for (const key of ['customer_name', 'eta', 'duration', 'note']) assert.equal(body[key], null);
  });

  it('accepts coordinates without an address', async () => {
    const { status, body } = await client.request('POST', '/orders', { lat: 35, lng: 139 });
    assert.equal(status, 201);
    assert.equal(body.address, '');
  });

  it('rejects invalid orders', async () => {
    const cases: [object, string][] = [
      [{}, '住所または緯度経度が必要です'],
      [{ address: 'a'.repeat(501) }, '住所は500文字以内で入力してください'],
      [{ address: 'a', note: 'n'.repeat(1001) }, '備考は1000文字以内で入力してください'],
      [{ lat: 91, lng: 0 }, '緯度は-90から90の範囲で指定してください'],
      [{ lat: 0, lng: 181 }, '経度は-180から180の範囲で指定してください'],
      [{ address: 'a', amount: -1 }, '金額は0以上の整数で指定してください'],
      [{ address: 'a', duration: 'x' }, '所要時間は0以上の整数で指定してください'],
      [{ address: 'a', eta: 'x' }, '配達予定時刻の形式が不正です'],
    ];
    for (const [body, message] of cases) {
      const res = await client.request('POST', '/orders', body);
      assert.equal(res.status, 400, message);
      assert.equal(res.body.error, message);
    }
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
    await client.request('PATCH', `/orders/${id}/status`, {
      status: 'delivered',
      note: '手渡し',
      received_amount: 2000,
    });

    const { body } = await client.request('GET', `/orders/${id}`);
    assert.deepEqual(
      body.history.map((h: Record<string, unknown>) => [h.status, h.note, h.received_amount]),
      [
        ['delivered', '手渡し', 2000],
        ['delivering', 'Status changed to delivering', null],
        ['pending', 'Order created', null],
      ]
    );
  });

  it('rolls the status back when the history entry cannot be written', async () => {
    const id = await createOrder();
    const res = await client.request('PATCH', `/orders/${id}/status`, {
      status: 'delivering',
      received_amount: 'not a number',
    });
    assert.equal(res.status, 500);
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

  it('updates only the given fields', async () => {
    const id = await createOrder();
    const res = await client.request('PUT', `/orders/${id}`, { amount: 999 });
    assert.equal(res.status, 200);
    assert.equal(res.body.amount, 999);
    assert.equal(res.body.address, ORDER.address);
    assert.equal(res.body.note, ORDER.note);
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
      ['PUT', '/orders/999999', { amount: 1 }],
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
