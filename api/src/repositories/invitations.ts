/**
 * Database access for invitations. Emails must be in lower case.
 */
import { PoolClient } from 'pg';
import pool, { withTransaction } from '../config/database';
import { Invitation } from '../types';

/** All invitations, oldest first */
export async function findAllInvitations(): Promise<Invitation[]> {
  const result = await pool.query<Invitation>('SELECT * FROM invitations ORDER BY id');
  return result.rows;
}

/** Invite an email, or return null if it is already invited */
export async function createInvitation(
  email: string,
  invitedBy: number
): Promise<Invitation | null> {
  const result = await pool.query<Invitation>(
    `INSERT INTO invitations (email, invited_by) VALUES ($1, $2)
     ON CONFLICT (email) DO NOTHING
     RETURNING *`,
    [email, invitedBy]
  );
  return result.rows[0] ?? null;
}

/**
 * Hand the invitation of an email to a user who logs in with it.
 * One that another user already has is left alone, because the address may have
 * been reassigned; after a change of IdP, though, everyone is a new user.
 */
export async function claimInvitation(
  client: PoolClient,
  email: string,
  user: { id: number; issuer: string }
): Promise<void> {
  await client.query(
    `UPDATE invitations SET user_id = $2
     WHERE email = $1
       AND (user_id IS NULL
            OR user_id IN (SELECT id FROM users WHERE issuer <> $3))`,
    [email, user.id, user.issuer]
  );
}

/** Delete an invitation and log its user out; returns null if it does not exist */
export function deleteInvitation(id: string): Promise<Invitation | null> {
  return withTransaction(async client => {
    const result = await client.query<Invitation>(
      'DELETE FROM invitations WHERE id = $1 RETURNING *',
      [id]
    );
    const invitation = result.rows[0];
    if (!invitation) return null;

    await client.query('DELETE FROM sessions WHERE user_id = $1', [invitation.user_id]);
    return invitation;
  });
}
