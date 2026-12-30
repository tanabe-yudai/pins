/**
 * Database access for the settings of the store
 */
import db from '../config/database';

/** ID of the store key, or null until a browser has set one up */
export async function findKeyId(): Promise<string | null> {
  const result = await db.query<{ key_id: string | null }>('SELECT key_id FROM store');
  return result.rows[0].key_id;
}

/** Register the ID of the store key. Returns false if the store already has a key */
export async function setKeyId(keyId: string): Promise<boolean> {
  const result = await db.query('UPDATE store SET key_id = $1 WHERE key_id IS NULL', [keyId]);
  return result.rowCount === 1;
}
