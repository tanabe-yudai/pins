import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { TestClient } from './helpers/client';
import { fakeEncrypted, KEY_ID, registerKey } from './helpers/encryption';
import { setupApp } from './helpers/setup';

describe('encryption API', () => {
  const ctx = setupApp();
  let client: TestClient;
  let pool: typeof import('../src/config/database').default;
  let oldOrderId: number;

  // An order from before encryption, with a note and a received amount in its history
  before(async () => {
    client = await ctx.login();
    pool = (await import('../src/config/database')).default;
    const { rows } = await pool.query(
      `INSERT INTO orders (customer_name, address, lat, lng, amount, note)
       VALUES ('田中様', '渋谷区', 35, 139, 1500, '1階')
       RETURNING id`
    );
    oldOrderId = rows[0].id;
    await pool.query(
      `INSERT INTO status_history (order_id, status, note, received_amount)
       VALUES ($1, 'pending', 'Order created', NULL), ($1, 'delivered', '手渡し', 2000)`,
      [oldOrderId]
    );
  });

  it('refuses to store data before a key is registered', async () => {
    const encrypted_data = fakeEncrypted('order');
    const requests: [string, string, object][] = [
      ['POST', '/orders', { encrypted_data }],
      ['PUT', `/orders/${oldOrderId}`, { encrypted_data }],
      ['PUT', `/orders/${oldOrderId}/encryption`, { encrypted_data, history: [] }],
      ['PATCH', `/orders/${oldOrderId}/status`, { status: 'completed' }],
    ];
    for (const [method, path, body] of requests) {
      assert.equal((await client.request(method, path, body)).status, 409, `${method} ${path}`);
    }
  });

  it('registers a key once and never replaces it', async () => {
    assert.equal(
      (await (await ctx.login('admin')).request('PUT', '/store/key', { key_id: 'x' })).status,
      400
    );
    const admin = await ctx.login('admin');
    assert.equal((await client.request('PUT', '/store/key', { key_id: KEY_ID })).status, 403);
    await registerKey(admin);

    const other = Buffer.alloc(16, 2).toString('base64');
    assert.equal((await admin.request('PUT', '/store/key', { key_id: other })).status, 409);
    assert.equal((await client.request('GET', '/store')).body.key_id, KEY_ID);
  });

  it('replaces the plaintext of an old order and its history', async () => {
    const state = await client.request('GET', '/store');
    assert.deepEqual(state.body.plaintext_order_ids, [oldOrderId]);

    const before = (await client.request('GET', `/orders/${oldOrderId}`)).body;
    const encrypt = (label: string): Promise<{ status: number }> =>
      client.request('PUT', `/orders/${oldOrderId}/encryption`, {
        encrypted_data: fakeEncrypted(label),
        history: before.history.map((h: { id: number }) => ({
          id: h.id,
          encrypted_data: fakeEncrypted(`${label} history`),
        })),
      });
    assert.equal((await encrypt('first')).status, 200);
    // A second browser doing the same must not overwrite the result
    assert.equal((await encrypt('second')).status, 200);

    const { body: after } = await client.request('GET', `/orders/${oldOrderId}`);
    assert.equal(after.encrypted_data, fakeEncrypted('first'));
    assert.equal(after.updated_at, before.updated_at);
    for (const key of ['customer_name', 'address', 'lat', 'lng', 'amount', 'note']) {
      assert.equal(after[key], null, key);
    }
    for (const entry of after.history) {
      assert.equal(entry.encrypted_data, fakeEncrypted('first history'));
      assert.equal(entry.note, null);
      assert.equal(entry.received_amount, null);
    }
    const done = await client.request('GET', '/store');
    assert.deepEqual(done.body.plaintext_order_ids, []);
  });

  it('has database constraints against mixing plaintext and encrypted data', async () => {
    await assert.rejects(
      pool.query(`UPDATE orders SET address = 'x' WHERE id = $1`, [oldOrderId]),
      /orders_no_plaintext_when_encrypted/
    );
    await assert.rejects(
      pool.query('UPDATE status_history SET received_amount = 1 WHERE order_id = $1', [oldOrderId]),
      /status_history_no_plaintext_when_encrypted/
    );
  });

  it('leaves the history of an encrypted order alone when it is sent for migration', async () => {
    const created = await client.request('POST', '/orders', {
      encrypted_data: fakeEncrypted('new'),
    });
    const id = created.body.id;
    await client.request('PATCH', `/orders/${id}/status`, { status: 'delivering' });
    const { body } = await client.request('GET', `/orders/${id}`);
    assert.equal(body.history.length, 2);
    // A history entry without contents is not plaintext of an old order
    assert.ok(body.history.every((h: { encrypted_data: unknown }) => h.encrypted_data === null));

    const res = await client.request('PUT', `/orders/${id}/encryption`, {
      encrypted_data: fakeEncrypted('replacement'),
      history: body.history.map((h: { id: number }) => ({
        id: h.id,
        encrypted_data: fakeEncrypted('late addition'),
      })),
    });
    assert.equal(res.status, 200);

    const { body: after } = await client.request('GET', `/orders/${id}`);
    assert.equal(after.encrypted_data, fakeEncrypted('new'));
    for (const entry of after.history) assert.equal(entry.encrypted_data, null);
  });
});
