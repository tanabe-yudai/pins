/**
 * Database access for invitations. Emails must be in lower case.
 */
import db, { withTransaction } from '../config/database';
import { Invitation, Role, User } from '../types';

/** All invitations, oldest first */
export async function findAllInvitations(): Promise<Invitation[]> {
  const result = await db.query<Invitation>('SELECT * FROM invitations ORDER BY id');
  return result.rows;
}

/** The role that a user has been invited to, or null */
export async function findInvitedRole(userId: number): Promise<Role | null> {
  // 'admin' sorts first, in case the user holds two invitations after a change of email
  const result = await db.query<{ role: Role }>(
    'SELECT role FROM invitations WHERE user_id = $1 ORDER BY role LIMIT 1',
    [userId]
  );
  return result.rows[0]?.role ?? null;
}

/** Invite an email, or return null if it is already invited */
export async function createInvitation(
  email: string,
  role: Role,
  invitedBy: number
): Promise<Invitation | null> {
  const result = await db.query<Invitation>(
    `INSERT INTO invitations (email, role, invited_by) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING
     RETURNING *`,
    [email, role, invitedBy]
  );
  return result.rows[0] ?? null;
}

/**
 * Hand the invitation of an email to the user who logs in with it.
 * One that another user already has is left alone, because the address may have
 * been reassigned; after a change of IdP, though, everyone is a new user.
 */
export async function claimInvitation(user: User): Promise<void> {
  await db.query(
    `UPDATE invitations SET user_id = $2
     WHERE email = $1
       AND (user_id IS NULL
            OR user_id IN (SELECT id FROM users WHERE issuer <> $3))`,
    [user.email.toLowerCase(), user.id, user.issuer]
  );
}

/**
 * Delete an invitation and log its user out.
 * Returns null if it does not exist, or is the caller's own.
 */
export function deleteInvitation(id: string, deletedBy: number): Promise<Invitation | null> {
  return withTransaction(async () => {
    const result = await db.query<Invitation>(
      'DELETE FROM invitations WHERE id = $1 AND user_id IS DISTINCT FROM $2 RETURNING *',
      [id, deletedBy]
    );
    const invitation = result.rows[0];
    if (!invitation) return null;

    await db.query('DELETE FROM sessions WHERE user_id = $1', [invitation.user_id]);
    return invitation;
  });
}
