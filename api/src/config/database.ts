/**
 * Database access. Queries go to the tables of the current store: the public schema, or
 * the schema that a plugin chose with runInSchema().
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { env } from './env';

const pool = new Pool(env.db);

// Without a listener, an idle connection that the database closes would stop the API
pool.on('error', error => console.error('Lost an idle database connection:', error.message));

interface Scope {
  schema: string;
  /** Set inside withTransaction() */
  client?: PoolClient;
}

const DEFAULT_SCOPE: Scope = { schema: 'public' };
const scopes = new AsyncLocalStorage<Scope>();
const currentScope = (): Scope => scopes.getStore() ?? DEFAULT_SCOPE;

/** The schema that a connection is set to; missing when it is not known */
const connectionSchemas = new WeakMap<PoolClient, string>();

async function setSchema(client: PoolClient, schema: string): Promise<void> {
  if (connectionSchemas.get(client) === schema) return;
  const searchPath = schema === 'public' ? 'public' : `${schema}, public`;
  connectionSchemas.delete(client);
  await client.query("SELECT set_config('search_path', $1, false)", [searchPath]);
  connectionSchemas.set(client, schema);
}

/** Run a query, as part of the transaction if there is one */
async function query<T extends QueryResultRow>(
  text: string,
  values?: unknown[]
): Promise<QueryResult<T>> {
  const { schema, client: transaction } = currentScope();
  const client = transaction ?? (await pool.connect());
  try {
    await setSchema(client, schema);
    return await client.query<T>(text, values);
  } finally {
    if (!transaction) client.release();
  }
}

/**
 * Run queries in a transaction: commits when fn resolves, rolls back when it throws.
 * Every db.query() inside fn takes part. An inner transaction joins the outer one.
 */
export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  const scope = currentScope();
  if (scope.client) return fn();

  const client = await pool.connect();
  let failure: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await scopes.run({ ...scope, client }, fn);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(rollbackError => {
      failure = rollbackError;
    });
    throw error;
  } finally {
    connectionSchemas.delete(client); // a rollback also reverts the search_path
    client.release(failure); // closes the connection if it is broken
  }
}

/**
 * Run fn with the tables of a schema. Tables that it does not have are taken from public.
 */
export function runInSchema<T>(schema: string, fn: () => T): T {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(schema)) {
    throw new Error(`Invalid schema name: ${schema}`);
  }
  return scopes.run({ ...currentScope(), schema }, fn);
}

const db = { query, end: (): Promise<void> => pool.end() };

export default db;
