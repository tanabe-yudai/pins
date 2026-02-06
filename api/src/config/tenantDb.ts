/**
 * Tenant-aware database access
 * Provides helpers to execute queries within a tenant's schema
 */
import { PoolClient, QueryResult, QueryResultRow } from 'pg';
import pool from './database';

// Allowlist pattern for schema names (only alphanumeric and underscores)
const SCHEMA_NAME_PATTERN = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * Sanitize and validate schema name to prevent SQL injection
 */
function sanitizeSchemaName(schemaName: string): string {
  if (!SCHEMA_NAME_PATTERN.test(schemaName)) {
    throw new Error(`Invalid schema name: ${schemaName}`);
  }
  return schemaName;
}

/**
 * Execute a callback within a tenant's schema context.
 * Sets search_path to the tenant schema, executes the callback,
 * then resets search_path before releasing the client.
 */
export async function withTenantClient<T>(
  schemaName: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const sanitized = sanitizeSchemaName(schemaName);
  const client = await pool.connect();
  try {
    await client.query(`SET search_path TO ${sanitized}`);
    return await fn(client);
  } finally {
    await client.query('SET search_path TO public');
    client.release();
  }
}

/**
 * Simple query helper within a tenant's schema
 */
export async function tenantQuery<T extends QueryResultRow = QueryResultRow>(
  schemaName: string,
  text: string,
  values?: unknown[]
): Promise<QueryResult<T>> {
  return withTenantClient(schemaName, (client) => client.query<T>(text, values));
}

/**
 * Execute a transaction within a tenant's schema
 */
export async function withTenantTransaction<T>(
  schemaName: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return withTenantClient(schemaName, async (client) => {
    await client.query('BEGIN');
    try {
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

export { pool };
