import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setupApp } from './helpers/setup';

const { newClient } = setupApp();

test('the API survives when the database closes its idle connections', async () => {
  const { default: db } = await import('../src/config/database');
  await Promise.all([1, 2, 3].map(() => db.query('SELECT pg_sleep(0.1)')));

  const { rowCount } = await db.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
     WHERE datname = current_database() AND pid <> pg_backend_pid()`
  );
  assert.equal(rowCount, 2);
  await new Promise(resolve => setTimeout(resolve, 200));

  assert.equal((await newClient().request('GET', '/health')).status, 200);
});
