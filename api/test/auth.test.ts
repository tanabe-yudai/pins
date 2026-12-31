import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { describe, it, mock } from 'node:test';
import { FRONTEND_URL, setupApp } from './helpers/setup';

const cookieAttributes = (setCookies: string[], name: string): string =>
  (setCookies.find(c => c.startsWith(`${name}=`)) ?? '')
    .split('; ')
    .slice(1)
    .filter(attribute => !attribute.startsWith('Expires'))
    .join('; ');

const LOGIN_PAGE = `${FRONTEND_URL}/login.html`;

/** The error shown on the login page that a response redirects to */
const loginError = (headers: Headers): string | null => {
  const url = new URL(headers.get('location') ?? '');
  assert.equal(url.origin + url.pathname, LOGIN_PAGE);
  return url.searchParams.get('error');
};

describe('auth API', () => {
  const ctx = setupApp();

  it('logs in and starts a session', async () => {
    const client = ctx.newClient();
    const status = await client.request('GET', '/auth/oidc/status');
    assert.deepEqual(status.body, { enabled: true, providerName: 'Google' });

    const start = await client.request('GET', '/auth/oidc');
    assert.equal(start.status, 302);
    const authUrl = start.headers.get('location') ?? '';
    const params = new URL(authUrl).searchParams;
    assert.equal(params.get('redirect_uri'), `${FRONTEND_URL}/api/auth/oidc/callback`);
    assert.equal(params.get('scope'), 'openid email profile');
    assert.equal(params.get('code_challenge_method'), 'S256');
    assert.equal(
      cookieAttributes(start.setCookies, 'oidc_login'),
      'Max-Age=600; Path=/api/auth/oidc; HttpOnly; SameSite=Lax'
    );

    const callbackPath = `/auth/oidc/callback?${ctx.idp.authorize(authUrl, 'taro')}`;
    const callback = await client.request('GET', callbackPath);
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get('location'), LOGIN_PAGE);
    assert.equal(
      cookieAttributes(callback.setCookies, 'session'),
      'Max-Age=604800; Path=/; HttpOnly; SameSite=Lax'
    );
    assert.equal(
      cookieAttributes(callback.setCookies, 'csrf_token'),
      'Max-Age=604800; Path=/; SameSite=Lax'
    );

    const me = await client.request('GET', '/auth/me');
    assert.deepEqual(me.body, {
      user: {
        sub: 'sub-taro',
        email: 'taro@example.com',
        name: 'Name taro',
      },
    });

    const replay = await client.request('GET', callbackPath);
    assert.match(loginError(replay.headers) ?? '', /有効期限/);
  });

  it('only lets administrators and members in', async () => {
    const login = async (username: string, claims = {}): Promise<string | null> => {
      const client = ctx.newClient();
      const response = await ctx.loginAs(client, username, claims);
      const error = loginError(response.headers);
      assert.equal(client.cookies.has('session'), error === null);
      return error;
    };

    assert.equal(await login('admin'), null);
    assert.equal(await login('taro', { email: 'Taro@Example.com' }), null);
    assert.match((await login('stranger')) ?? '', /招待されていません/);
    assert.match((await login('taro', { email_verified: false })) ?? '', /招待されていません/);
    assert.match((await login('admin', { email_verified: undefined })) ?? '', /招待されていません/);
  });

  it('rejects a callback that does not match the login', async () => {
    // A login started in another browser
    const other = await ctx.newClient().request('GET', '/auth/oidc');
    const query = ctx.idp.authorize(other.headers.get('location') ?? '', 'taro');

    const noLogin = await ctx.newClient().request('GET', `/auth/oidc/callback?${query}`);
    assert.match(loginError(noLogin.headers) ?? '', /有効期限/);

    const client = ctx.newClient();
    await client.request('GET', '/auth/oidc');
    const wrongState = await client.request('GET', `/auth/oidc/callback?${query}`);
    assert.match(loginError(wrongState.headers) ?? '', /失敗/);

    for (const claims of [{ nonce: 'other' }, { aud: 'other' }, { iss: 'http://other.test' }]) {
      const response = await ctx.loginAs(client, 'taro', claims);
      assert.match(loginError(response.headers) ?? '', /失敗/, JSON.stringify(claims));
    }
    assert.equal(client.cookies.has('session'), false);
  });

  it('does not write login secrets to the log when a login fails', async () => {
    const logged = mock.method(console, 'error', () => {});
    try {
      const secrets: string[] = [];
      const fail = async (
        claims: Record<string, unknown>,
        mismatchedState = false
      ): Promise<void> => {
        const client = ctx.newClient();
        const start = await client.request('GET', '/auth/oidc');
        const params = new URL(start.headers.get('location') ?? '').searchParams;
        const checks = JSON.parse(decodeURIComponent(client.cookies.get('oidc_login') ?? ''));
        const query = ctx.idp.authorize(start.headers.get('location') ?? '', 'taro', claims);
        secrets.push(params.get('state') ?? '', params.get('nonce') ?? '', checks.codeVerifier);
        secrets.push(new URLSearchParams(query).get('code') ?? '');
        if (mismatchedState) {
          // The callback of a login that was started in another browser
          await client.request('GET', '/auth/oidc');
        }
        const response = await client.request('GET', `/auth/oidc/callback?${query}`);
        assert.match(loginError(response.headers) ?? '', /失敗/);
      };
      await fail({}, true);
      await fail({ nonce: 'other' });
      await fail({ aud: 'other' });
      await fail({ iss: 'http://other.test' });

      const output = logged.mock.calls.map(call => inspect(call.arguments, { depth: null }));
      assert.ok(output.length >= 4, 'failures are still logged');
      assert.ok(secrets.every(secret => secret.length > 10));
      for (const secret of secrets) {
        for (const line of output) assert.ok(!line.includes(secret), `${secret} in ${line}`);
      }
      // An ID token starts with the base64 of its header
      for (const line of output) assert.ok(!line.includes('eyJ'), line);
    } finally {
      logged.mock.restore();
    }
  });

  it('returns to the login page when the user cancels at the IdP', async () => {
    const client = ctx.newClient();
    const start = await client.request('GET', '/auth/oidc');
    const state = new URL(start.headers.get('location') ?? '').searchParams.get('state');
    const res = await client.request(
      'GET',
      `/auth/oidc/callback?error=access_denied&state=${state}`
    );
    assert.match(loginError(res.headers) ?? '', /失敗/);
  });

  it('requires a session', async () => {
    const none = await ctx.newClient().request('GET', '/orders');
    assert.equal(none.status, 401);
    assert.equal(none.body.error, '認証が必要です');

    const client = ctx.newClient();
    client.cookies.set('session', 'garbage');
    const invalid = await client.request('GET', '/orders');
    assert.equal(invalid.status, 401);
    assert.equal(invalid.body.error, 'セッションが無効または期限切れです');
  });

  it('rejects an expired session', async () => {
    const { default: pool } = await import('../src/config/database');
    const client = await ctx.login();
    await pool.query("UPDATE sessions SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 second'");
    assert.equal((await client.request('GET', '/auth/me')).status, 401);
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

  it('logs out by ending the session on the server too', async () => {
    const client = await ctx.login();
    const id = client.cookies.get('session') ?? '';
    const res = await client.request('POST', '/auth/logout');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { message: 'ログアウトしました' });
    assert.equal(client.cookies.size, 0);

    client.cookies.set('session', id);
    assert.equal((await client.request('GET', '/auth/me')).status, 401);
  });
});
