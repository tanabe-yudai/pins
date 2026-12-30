import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FRONTEND_URL, setupApp } from './helpers/setup';

const cookieAttributes = (setCookies: string[], name: string): string =>
  (setCookies.find(c => c.startsWith(`${name}=`)) ?? '')
    .split('; ')
    .slice(1)
    .filter(attribute => !attribute.startsWith('Expires'))
    .join('; ');

const SESSION_COOKIES = {
  access_token: 'Max-Age=1800; Path=/; HttpOnly; SameSite=Lax',
  refresh_token: 'Max-Age=604800; Path=/; HttpOnly; SameSite=Lax',
  csrf_token: 'Max-Age=604800; Path=/; SameSite=Lax',
};

const assertSessionCookies = (setCookies: string[]): void => {
  for (const [name, attributes] of Object.entries(SESSION_COOKIES)) {
    assert.equal(cookieAttributes(setCookies, name), attributes, name);
  }
};

describe('auth API', () => {
  const ctx = setupApp();

  it('logs in and sets the session cookies', async () => {
    const client = ctx.newClient();
    const res = await client.request('POST', '/auth/login', {
      username: 'taro',
      password: 'password1',
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      success: true,
      user: { sub: 'sub-taro', email: 'taro@example.com', name: 'Name taro' },
    });
    assertSessionCookies(res.setCookies);

    const me = await client.request('GET', '/auth/me');
    assert.deepEqual(me.body, {
      user: { sub: 'sub-taro', email: 'taro@example.com', name: 'Name taro' },
    });
  });

  it('explains why a login failed', async () => {
    ctx.idp.addUser('off', 'password1', 'disabled');
    ctx.idp.addUser('fresh', 'password1', 'password-change-required');
    const login = (username?: string, password?: string) =>
      ctx.newClient().request('POST', '/auth/login', { username, password });

    const missing = await login('taro');
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error, 'ユーザー名とパスワードを入力してください');

    const wrong = await login('taro', 'wrong');
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.error, 'ユーザー名またはパスワードが正しくありません');

    const disabled = await login('off', 'password1');
    assert.equal(disabled.status, 403);
    assert.equal(disabled.body.error, 'アカウントが無効化されています。');

    const change = await login('fresh', 'password1');
    assert.equal(change.status, 403);
    assert.equal(change.body.code, 'PASSWORD_CHANGE_REQUIRED');
  });

  it('changes the password and logs in', async () => {
    ctx.idp.addUser('hanako', 'initial1', 'password-change-required');
    const change = (body: object) => ctx.newClient().request('POST', '/auth/change-password', body);

    const missing = await change({ username: 'hanako' });
    assert.equal(missing.status, 400);

    const short = await change({
      username: 'hanako',
      currentPassword: 'initial1',
      newPassword: 'short',
    });
    assert.equal(short.status, 400);
    assert.equal(short.body.error, '新しいパスワードは8文字以上で入力してください');

    const wrong = await change({
      username: 'hanako',
      currentPassword: 'nope',
      newPassword: 'password2',
    });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.error, '現在のパスワードが正しくありません');

    const unneeded = await change({
      username: 'taro',
      currentPassword: 'password1',
      newPassword: 'password2',
    });
    assert.equal(unneeded.status, 400);

    const done = await change({
      username: 'hanako',
      currentPassword: 'initial1',
      newPassword: 'password2',
    });
    assert.equal(done.status, 200);
    assert.equal(done.body.user.sub, 'sub-hanako');
    assertSessionCookies(done.setCookies);
    assert.equal(ctx.idp.users.get('hanako')?.password, 'password2');
  });

  it('requires a session', async () => {
    const none = await ctx.newClient().request('GET', '/orders');
    assert.equal(none.status, 401);
    assert.equal(none.body.error, '認証が必要です');

    const client = ctx.newClient();
    client.cookies.set('access_token', 'garbage');
    const invalid = await client.request('GET', '/orders');
    assert.equal(invalid.status, 401);
    assert.equal(invalid.body.error, 'セッションが無効または期限切れです');
  });

  it('refreshes an expired access token', async () => {
    const client = ctx.newClient();
    client.cookies.set('access_token', await ctx.idp.sign('taro', {}, -60));
    client.cookies.set('refresh_token', 'refresh:taro');
    const res = await client.request('GET', '/auth/me');
    assert.equal(res.status, 200);
    assert.equal(res.body.user.sub, 'sub-taro');
    assert.equal(cookieAttributes(res.setCookies, 'access_token'), SESSION_COOKIES.access_token);
  });

  it('rejects state-changing requests without a matching CSRF token', async () => {
    const client = await ctx.login();
    const res = await client.request(
      'POST',
      '/orders',
      { address: 'a' },
      { 'x-csrf-token': 'other' }
    );
    assert.equal(res.status, 403);
    assert.equal(res.body.error, '無効なCSRFトークンです');
  });

  it('logs out by clearing the cookies', async () => {
    const client = await ctx.login();
    const res = await client.request('POST', '/auth/logout');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { message: 'ログアウトしました' });
    assert.equal(client.cookies.size, 0);
  });

  it('completes the OIDC redirect flow', async () => {
    const client = ctx.newClient();
    const status = await client.request('GET', '/auth/oidc/status');
    assert.deepEqual(status.body, { enabled: true });

    const start = await client.request('GET', '/auth/oidc');
    assert.equal(start.status, 302);
    const authUrl = new URL(start.headers.get('location') ?? '');
    assert.equal(authUrl.origin, new URL(ctx.idp.issuer).origin);
    const state = authUrl.searchParams.get('state');
    const code = encodeURIComponent(`taro:${authUrl.searchParams.get('nonce')}`);

    const callbackPath = `/auth/oidc/callback?state=${state}&code=${code}`;
    const callback = await client.request('GET', callbackPath);
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get('location'), FRONTEND_URL);
    assertSessionCookies(callback.setCookies);

    const replay = await client.request('GET', callbackPath);
    assert.equal(replay.status, 400);
    assert.equal(replay.body.error, '認証セッションが無効または期限切れです');
  });
});
