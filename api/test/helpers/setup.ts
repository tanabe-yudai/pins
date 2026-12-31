/**
 * Starts the real app against a throwaway database and a fake IdP.
 */
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before } from 'node:test';
import { TestClient } from './client';
import { CLIENT_ID, FakeIdp } from './fakeIdp';
import { createTestDatabase } from './testDatabase';

export const FRONTEND_URL = 'http://frontend.test';

export interface TestContext {
  idp: FakeIdp;
  newClient: () => TestClient;
  login: () => Promise<TestClient>;
}

export function setupApp(): TestContext {
  const idp = new FakeIdp();
  let baseUrl = '';
  let cleanup: () => Promise<void>;

  before(async () => {
    const database = await createTestDatabase();
    await idp.start();
    idp.addUser('taro', 'password1');

    Object.assign(process.env, {
      NODE_ENV: 'test',
      FRONTEND_URL,
      OIDC_ENABLED: 'true',
      OIDC_ISSUER_URL: idp.issuer,
      OIDC_CLIENT_ID: CLIENT_ID,
      OIDC_CLIENT_SECRET: 'secret',
      OIDC_CALLBACK_URL: `${FRONTEND_URL}/api/auth/oidc/callback`,
    });

    // Import after the environment is ready: modules read it while loading
    const { default: app } = await import('../../src/app');
    const { initializeOIDC } = await import('../../src/services/oidc');
    const { default: pool } = await import('../../src/config/database');
    await initializeOIDC();

    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

    cleanup = async () => {
      server.closeAllConnections();
      server.close();
      idp.stop();
      await pool.end();
      await database.drop();
    };
  });

  after(() => cleanup());

  const newClient = (): TestClient => new TestClient(baseUrl);
  return {
    idp,
    newClient,
    login: async () => {
      const client = newClient();
      await client.request('POST', '/auth/login', { username: 'taro', password: 'password1' });
      return client;
    },
  };
}
