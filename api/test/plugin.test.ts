import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { ApiResponse, TestClient } from './helpers/client';
import { fakeEncrypted, KEY_ID } from './helpers/encryption';
import { setupApp } from './helpers/setup';

process.env.PLUGIN_PATH = path.resolve(__dirname, 'fixtures/plugin.ts');

describe('plugin with several stores', () => {
  const ctx = setupApp();
  let database: typeof import('../src/config/database');
  let hanako: TestClient; // administrator of store A, member of store B
  let jiro: TestClient; // member of store B

  const requestIn = (
    store: string,
    client: TestClient,
    method: string,
    url: string,
    body?: object
  ): Promise<ApiResponse> => client.request(method, url, body, { 'x-store': store });

  before(async () => {
    database = await import('../src/config/database');
    const { createInvitation } = await import('../src/repositories/invitations');
    const { default: db, runInSchema } = database;
    const storeSql = fs.readFileSync(path.resolve(__dirname, '../db/store.sql'), 'utf8');
    await db.query('DROP TABLE store, invitations, orders, status_history');
    for (const schema of ['store_a', 'store_b']) {
      await db.query(`CREATE SCHEMA ${schema}`);
      await runInSchema(schema, () => db.query(storeSql));
    }
    await runInSchema('store_a', () => createInvitation('hanako@example.com', 'admin', 1));
    await runInSchema('store_b', () => createInvitation('hanako@example.com', 'member', 1));
    await runInSchema('store_b', () => createInvitation('jiro@example.com', 'member', 1));

    hanako = await ctx.login('hanako');
    jiro = await ctx.login('jiro');
    for (const schema of ['store_a', 'store_b']) {
      await runInSchema(schema, () => db.query('UPDATE store SET key_id = $1', [KEY_ID]));
    }
  });

  it('decides who may log in', async () => {
    assert.equal(jiro.cookies.has('session'), true);
    assert.equal((await ctx.login('guest')).cookies.has('session'), true);
    assert.equal((await ctx.login('stranger')).cookies.has('session'), false);
  });

  it('adds routes for logged-in users', async () => {
    assert.equal((await jiro.request('GET', '/whoami')).body.email, 'jiro@example.com');
    assert.equal((await ctx.newClient().request('GET', '/whoami')).status, 401);
  });

  it('replaces a route of a plugin that comes with the app', async () => {
    const { body } = await jiro.request('POST', '/geocode', { address: '東京' });
    assert.equal(body.displayName, 'plugin');
  });

  it('chooses the store of a request, with the role in it', async () => {
    const role = async (store: string): Promise<string> =>
      (await requestIn(store, hanako, 'GET', '/store')).body.role;
    assert.equal(await role('store_a'), 'admin');
    assert.equal(await role('store_b'), 'member');
    assert.equal((await requestIn('store_a', jiro, 'GET', '/orders')).status, 403);
    assert.equal((await jiro.request('GET', '/orders')).status, 400);
  });

  it('keeps stores apart under concurrent requests that share connections', async () => {
    const stores = Array.from({ length: 40 }, (_, i) => (i % 2 ? 'store_a' : 'store_b'));
    const created = await Promise.all(
      stores.map(store =>
        requestIn(store, hanako, 'POST', '/orders', { encrypted_data: fakeEncrypted(store) })
      )
    );
    assert.ok(created.every(res => res.status === 201));
    for (const store of ['store_a', 'store_b']) {
      const { body } = await requestIn(store, hanako, 'GET', '/orders');
      assert.equal(body.length, 20);
      for (const order of body) assert.equal(order.encrypted_data, fakeEncrypted(store));
    }
  });

  it('keeps the statuses and pins of use cases apart', async () => {
    const { default: db, runInSchema } = database;
    const setUseCase = (id: string): Promise<unknown> =>
      runInSchema('store_b', () => db.query('UPDATE store SET use_case = $1', [id]));
    const request = (method: string, url: string, body?: object): Promise<ApiResponse> =>
      requestIn('store_b', hanako, method, url, body);
    const encrypted_data = fakeEncrypted('survey');

    await setUseCase('survey');
    assert.equal((await request('GET', '/store')).body.use_case, 'survey');
    assert.deepEqual((await request('GET', '/orders')).body, []);
    const { body: pin } = await request('POST', '/orders', { encrypted_data });
    assert.equal(pin.status, 'open');
    const setStatus = async (status: string): Promise<number> =>
      (await request('PATCH', `/orders/${pin.id}/status`, { status })).status;
    assert.equal(await setStatus('closed'), 200);
    assert.equal(await setStatus('delivering'), 400);

    await setUseCase('delivery');
    assert.equal((await request('GET', '/orders')).body.length, 20);
    for (const [method, url, body] of [
      ['GET', ''],
      ['PUT', '', { encrypted_data }],
      ['PUT', '/encryption', { encrypted_data, history: [] }],
      ['PATCH', '/status', { status: 'pending' }],
      ['DELETE', ''],
    ] as [string, string, object?][]) {
      const res = await request(method, `/orders/${pin.id}${url}`, body);
      assert.equal(res.status, 404, `${method} ${url}`);
    }
  });

  it('does not leave a connection in the schema of an earlier query', async () => {
    const { default: db, runInSchema, withTransaction } = database;
    const schema = async (): Promise<string> =>
      (await db.query<{ s: string }>('SELECT current_schema() AS s')).rows[0].s;

    await runInSchema('store_a', schema);
    assert.equal(await schema(), 'public');
    await assert.rejects(
      runInSchema('store_a', () =>
        withTransaction(async () => {
          assert.equal(await runInSchema('store_b', schema), 'store_b');
          assert.equal(await schema(), 'store_a');
          throw new Error('roll back');
        })
      )
    );
    assert.equal(await schema(), 'public');
    assert.equal(await runInSchema('store_b', schema), 'store_b');
  });

  it('finds no store tables without choosing a store', async () => {
    await assert.rejects(database.default.query('SELECT * FROM orders'), /does not exist/);
    assert.throws(() => database.runInSchema('a; DROP', () => null), /Invalid schema/);
  });
});
