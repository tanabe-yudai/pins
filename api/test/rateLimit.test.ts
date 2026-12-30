import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TestClient } from './helpers/client';
import { setupApp } from './helpers/setup';

process.env.TRUST_PROXY_HOPS = '1';
const { login, newClient } = setupApp();

/** The status of a request that the proxy received from the given address */
async function statusFrom(
  forwardedFor: string,
  path = '/auth/oidc/status',
  client: TestClient = newClient()
): Promise<number> {
  const headers = { 'x-forwarded-for': forwardedFor };
  return (await client.request('GET', path, undefined, headers)).status;
}

test('without a login, each address behind the proxy has its own limit', async () => {
  for (let i = 0; i < 100; i++) {
    assert.equal(await statusFrom('203.0.113.1'), 200);
  }
  assert.equal(await statusFrom('203.0.113.1'), 429);
  assert.equal(await statusFrom('203.0.113.2'), 200);
});

test('a client cannot escape its limit by sending its own X-Forwarded-For', async () => {
  // The proxy adds the real address at the end
  assert.equal(await statusFrom('198.51.100.1, 203.0.113.1'), 429);
});

test('requests without a valid session count towards the limit of the address', async () => {
  const forged = newClient();
  forged.cookies.set('session', 'forged');

  assert.equal(await statusFrom('203.0.113.1', '/auth/me', forged), 429);
  for (let i = 0; i < 100; i++) {
    assert.equal(await statusFrom('203.0.113.3', '/auth/me', forged), 401);
  }
  assert.equal(await statusFrom('203.0.113.3', '/auth/me', forged), 429);
});

test('users on one address have separate limits, which follow them to other addresses', async () => {
  const taro = await login('taro');
  const admin = await login('admin');

  // 203.0.113.1 has used up its limit above
  for (let i = 0; i < 100; i++) {
    assert.equal(await statusFrom('203.0.113.1', '/auth/me', taro), 200);
  }
  assert.equal(await statusFrom('203.0.113.1', '/auth/me', taro), 429);
  assert.equal(await statusFrom('203.0.113.4', '/auth/me', taro), 429);
  assert.equal(await statusFrom('203.0.113.1', '/auth/me', admin), 200);
});
