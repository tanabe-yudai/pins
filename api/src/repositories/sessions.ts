/**
 * Database access for login sessions
 */
import pool from '../config/database';
import { User } from '../types';
import { USER_COLUMNS } from './users';

/** Save a session, and drop the ones that have expired */
export async function insertSession(
  idHash: string,
  userId: number,
  expiresAt: Date
): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE expires_at <= CURRENT_TIMESTAMP');
  await pool.query('INSERT INTO sessions (id_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    idHash,
    userId,
    expiresAt,
  ]);
}

/** The user of a session that has not expired, or null */
export async function findSessionUser(idHash: string): Promise<User | null> {
  const result = await pool.query<User>(
    `SELECT ${USER_COLUMNS}
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id_hash = $1 AND s.expires_at > CURRENT_TIMESTAMP`,
    [idHash]
  );
  return result.rows[0] ?? null;
}

export async function deleteSession(idHash: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE id_hash = $1', [idHash]);
}
