import { Pool, PoolClient } from 'pg';
import { env } from './env';

const pool = new Pool(env.db);

/**
 * Run queries in a transaction: commits when fn resolves, rolls back when it throws
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export default pool;
