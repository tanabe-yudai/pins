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
});
