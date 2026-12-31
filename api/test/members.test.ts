import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setupApp } from './helpers/setup';

describe('members API', () => {
  const ctx = setupApp();

  it('invites a member, who can then log in until removed', async () => {
    const admin = await ctx.login('admin');
    assert.equal((await ctx.login('hanako')).cookies.has('session'), false);

    const invited = await admin.request('POST', '/members', { email: ' Hanako@Example.com ' });
    assert.equal(invited.status, 201);
    assert.equal(invited.body.email, 'hanako@example.com');
    assert.equal(invited.body.user_id, null);

    const hanako = await ctx.login('hanako');
    assert.equal((await hanako.request('GET', '/orders')).status, 200);

    const removed = await admin.request('DELETE', `/members/${invited.body.id}`);
    assert.equal(removed.status, 200);
    assert.equal((await hanako.request('GET', '/orders')).status, 401);

    // A new invitation does not bring the old session back
    await admin.request('POST', '/members', { email: 'hanako@example.com' });
    assert.equal((await hanako.request('GET', '/orders')).status, 401);
  });

  it('lists administrators and members', async () => {
    const admin = await ctx.login('admin');
    const { status, body } = await admin.request('GET', '/members');
    assert.equal(status, 200);
    assert.deepEqual(body.admins, ['admin@example.com']);
    assert.equal(body.members[0].email, 'taro@example.com');
  });

  it('rejects bad, repeated and unknown members', async () => {
    const admin = await ctx.login('admin');
    const invite = async (email: unknown): Promise<number> =>
      (await admin.request('POST', '/members', { email })).status;

    for (const email of [undefined, '', 'taro', '@example.com', 'a@b.test,c@d.test', ['a@b.c']]) {
      assert.equal(await invite(email), 400, String(email));
    }
    assert.equal(await invite('taro@example.com'), 409);
    assert.equal(await invite('admin@example.com'), 409);
    assert.equal((await admin.request('DELETE', '/members/99999')).status, 404);
  });

  it('ties an invitation to the user, not to the email', async () => {
    const { default: pool } = await import('../src/config/database');
    const admin = await ctx.login('admin');
    await admin.request('POST', '/members', { email: 'jiro@example.com' });
    const login = async (claims: object): Promise<boolean> => {
      const client = ctx.newClient();
      await ctx.loginAs(client, 'jiro', claims);
      return client.cookies.has('session');
    };

    assert.equal(await login({}), true);
    assert.equal(await login({ email: 'jiro.new@example.com' }), true, 'changed email');
    assert.equal(await login({ sub: 'someone-else' }), false, 'reassigned email');
    const others = await pool.query("SELECT 1 FROM users WHERE subject = 'someone-else'");
    assert.equal(others.rows.length, 0, 'people without access are not saved');

    await pool.query("UPDATE users SET issuer = 'http://old-idp.test' WHERE subject = 'sub-jiro'");
    assert.equal(await login({ sub: 'jiro-at-new-idp' }), true, 'changed IdP');
  });

  it('is for administrators only', async () => {
    const taro = await ctx.login('taro');
    assert.equal((await taro.request('GET', '/members')).status, 403);
    assert.equal((await taro.request('POST', '/members', { email: 'a@b.test' })).status, 403);
    assert.equal((await taro.request('DELETE', '/members/1')).status, 403);
    assert.equal((await ctx.newClient().request('GET', '/members')).status, 401);
  });
});
