/**
 * Database access for invitations. Emails must be in lower case.
 */
import { PoolClient } from 'pg';
import pool, { withTransaction } from '../config/database';
import { Invitation, Role } from '../types';

/** All invitations of the tenant, oldest first */
export async function findInvitations(tenantId: number): Promise<Invitation[]> {
  const result = await pool.query<Invitation>(
    'SELECT * FROM invitations WHERE tenant_id = $1 ORDER BY id',
    [tenantId]
  );
  return result.rows;
}

/** Invite an email to the tenant, or return null if it is already invited */
export async function createInvitation(
  tenantId: number,
  email: string,
  role: Role,
  invitedBy: number,
  db: Pick<PoolClient, 'query'> = pool
): Promise<Invitation | null> {
  const result = await db.query<Invitation>(
    `INSERT INTO invitations (tenant_id, email, role, invited_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, email) DO NOTHING
     RETURNING *`,
    [tenantId, email, role, invitedBy]
  );
  return result.rows[0] ?? null;
}

/**
 * Hand the invitations of an email, from any tenant, to a user who logs in with it.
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

/**
 * Delete an invitation, which ends the membership. Logs the user out if it was their last
 * one, so that a later invitation does not bring the old sessions back.
 * Returns null if it does not exist in the tenant, or is the caller's own.
 */
export function deleteInvitation(
  tenantId: number,
  id: string,
  deletedBy: number
): Promise<Invitation | null> {
  return withTransaction(async client => {
    const result = await client.query<Invitation>(
      `DELETE FROM invitations
       WHERE id = $1 AND tenant_id = $2 AND user_id IS DISTINCT FROM $3
       RETURNING *`,
      [id, tenantId, deletedBy]
    );
    const invitation = result.rows[0];
    if (!invitation) return null;

    await client.query(
      `DELETE FROM sessions
       WHERE user_id = $1 AND NOT EXISTS (SELECT 1 FROM invitations WHERE user_id = $1)`,
      [invitation.user_id]
    );
    return invitation;
  });
}
