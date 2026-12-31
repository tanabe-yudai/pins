/**
 * Creates a throwaway database for one test run, so that tests never touch
 * the development data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

const DB_DIR = path.resolve(__dirname, '../../db');

const connection = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
};

async function withClient(database: string, fn: (client: Client) => Promise<void>): Promise<void> {
  const client = new Client({ ...connection, database });
  await client.connect();
  try {
    await fn(client);
  } finally {
    await client.end();
  }
}

export async function createTestDatabase(): Promise<{ drop: () => Promise<void> }> {
  const name = `pindeli_test_${process.pid}_${Date.now()}`;
  await withClient('postgres', async client => {
    await client.query(`CREATE DATABASE ${name}`);
  });
  await withClient(name, async client => {
    for (const file of ['accounts.sql', 'store.sql']) {
      await client.query(fs.readFileSync(path.join(DB_DIR, file), 'utf8'));
    }
  });

  process.env.DB_HOST = connection.host;
  process.env.DB_NAME = name;

  return {
    drop: () =>
      withClient('postgres', async client => {
        await client.query(`DROP DATABASE ${name} WITH (FORCE)`);
      }),
  };
}
