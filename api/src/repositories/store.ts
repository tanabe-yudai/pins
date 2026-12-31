/**
 * Database access for the settings of the store
 */
import db from '../config/database';

export interface Store {
  /** ID of the store key, or null until a browser has set one up */
  key_id: string | null;
  /** ID of a use case (see plugin.ts) */
  use_case: string;
}

export async function findStore(): Promise<Store> {
  const result = await db.query<Store>('SELECT key_id, use_case FROM store');
  return result.rows[0];
}

/** Change what the pins are for. Pins of other use cases are kept, but not shown */
export async function setUseCase(useCase: string): Promise<void> {
  await db.query('UPDATE store SET use_case = $1', [useCase]);
}

/** Register the ID of the store key. Returns false if the store already has a key */
export async function setKeyId(keyId: string): Promise<boolean> {
  const result = await db.query('UPDATE store SET key_id = $1 WHERE key_id IS NULL', [keyId]);
  return result.rowCount === 1;
}
