import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setupApp } from './helpers/setup';

process.env.TRUST_PROXY_HOPS = '1';
const { newClient } = setupApp();

/** The status of a request that the proxy received from the given address */
async function statusFrom(forwardedFor: string): Promise<number> {
  const headers = { 'x-forwarded-for': forwardedFor };
  return (await newClient().request('GET', '/auth/oidc/status', undefined, headers)).status;
}

test('clients behind the proxy have separate rate limits', async () => {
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
