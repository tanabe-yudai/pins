import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { TestClient } from './helpers/client';
import { fakeEncrypted, registerKey } from './helpers/encryption';
import { setupApp } from './helpers/setup';

describe('visits', () => {
  const ctx = setupApp();
  let admin: TestClient;
  let member: TestClient;

  before(async () => {
    admin = await ctx.login('admin');
    member = await ctx.login();
    await registerKey(admin);
  });

  it('lets only administrators change the use case, to a known one', async () => {
    const change = async (client: TestClient, use_case?: unknown): Promise<number> =>
      (await client.request('PUT', '/store/use-case', { use_case })).status;
    assert.equal(await change(member, 'visits'), 403);
    for (const unknown of ['nope', '', undefined, 1])
      assert.equal(await change(admin, unknown), 400);
    assert.equal((await admin.request('GET', '/store')).body.use_case, 'delivery');
    assert.equal(await change(admin, 'visits'), 200);
    assert.equal((await member.request('GET', '/store')).body.use_case, 'visits');
  });

  it('records any number of visits, and lists them with their place', async () => {
    const place = { encrypted_data: fakeEncrypted('place') };
    const { body: first } = await member.request('POST', '/orders', place);
    const { body: second } = await member.request('POST', '/orders', place);
    assert.equal(first.status, 'planned');

    for (const label of ['visit 1', 'visit 2']) {
      const visit = { status: 'visited', encrypted_data: fakeEncrypted(label) };
      const res = await member.request('PATCH', `/orders/${first.id}/status`, visit);
      assert.equal(res.status, 200);
    }

    const { body } = await member.request('GET', '/orders?history=true');
    const summary = body.map(
      (pin: { id: number; history: { status: string; encrypted_data: string | null }[] }) => [
        pin.id,
        pin.history.map(entry => [entry.status, entry.encrypted_data]),
      ]
    );
    assert.deepEqual(summary, [
      [second.id, [['planned', null]]],
      [
        first.id,
        [
          ['visited', fakeEncrypted('visit 2')],
          ['visited', fakeEncrypted('visit 1')],
          ['planned', null],
        ],
      ],
    ]);
    assert.equal((await member.request('GET', '/orders')).body[0].history, undefined);
  });

  it('corrects and deletes single visits', async () => {
    const place = { encrypted_data: fakeEncrypted('place') };
    const { id } = (await member.request('POST', '/orders', place)).body;
    const other = (await member.request('POST', '/orders', place)).body;
    const get = async () => (await member.request('GET', `/orders/${id}`)).body;
    for (const label of ['visit 1', 'visit 2']) {
      const visit = { status: 'visited', encrypted_data: fakeEncrypted(label) };
      await member.request('PATCH', `/orders/${id}/status`, visit);
    }
    const [second, first, planned] = (await get()).history;
    const correct = async (path: string, encrypted_data?: string): Promise<number> =>
      (await member.request('PUT', path, { encrypted_data })).status;
    const remove = async (path: string): Promise<number> =>
      (await member.request('DELETE', path)).status;

    // Not an entry of this place, not a visit, or not a valid request
    for (const path of [
      `/orders/${other.id}/history/${first.id}`,
      `/orders/${id}/history/${planned.id}`,
      `/orders/${id}/history/999999`,
    ]) {
      assert.equal(await correct(path, fakeEncrypted('x')), 404);
      assert.equal(await remove(path), 404);
    }
    assert.equal(await correct(`/orders/${id}/history/${first.id}`, 'plaintext'), 400);
    assert.equal(await remove(`/orders/${id}/history/1x`), 400);
    assert.equal((await get()).history.length, 3);

    assert.equal(await correct(`/orders/${id}/history/${first.id}`, fakeEncrypted('fixed')), 200);
    const corrected = (await get()).history;
    assert.deepEqual(corrected, [
      second,
      { ...first, encrypted_data: fakeEncrypted('fixed') },
      planned,
    ]);

    // The place is only "visited" while a visit remains
    assert.equal(await remove(`/orders/${id}/history/${second.id}`), 200);
    assert.equal((await get()).status, 'visited');
    assert.equal(await remove(`/orders/${id}/history/${first.id}`), 200);
    const { status, history } = await get();
    assert.equal(status, 'planned');
    assert.deepEqual(history, [planned]);
  });

  it('does not let anyone change the history of deliveries', async () => {
    await admin.request('PUT', '/store/use-case', { use_case: 'delivery' });
    const order = { encrypted_data: fakeEncrypted('order') };
    const { id } = (await member.request('POST', '/orders', order)).body;
    const [entry] = (await member.request('GET', `/orders/${id}`)).body.history;
    const path = `/orders/${id}/history/${entry.id}`;
    assert.equal((await admin.request('PUT', path, order)).status, 404);
    assert.equal((await admin.request('DELETE', path)).status, 404);
  });
});
