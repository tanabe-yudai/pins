/**
 * Database access for users
 */
import { withTransaction } from '../config/database';
import { getRole } from '../services/access';
import { IdpUser, User } from '../types';
import { claimInvitation } from './invitations';

/** Columns of a user, with whether they hold an invitation; for a query on "users u" */
export const USER_COLUMNS = `u.id, u.subject AS sub, u.email, u.name,
  EXISTS (SELECT 1 FROM invitations i WHERE i.user_id = u.id) AS invited`;

class NotAllowed extends Error {}

/**
 * Create or update the user who has logged in at the IdP.
 * Returns null, and saves nothing, if the user may not use the app.
 */
export async function saveLoginUser(issuer: string, idpUser: IdpUser): Promise<User | null> {
  const { sub, email, name } = idpUser;
  try {
    return await withTransaction(async client => {
      const saved = await client.query<{ id: number }>(
        `INSERT INTO users (issuer, subject, email, name) VALUES ($1, $2, $3, $4)
         ON CONFLICT (issuer, subject) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name
         RETURNING id`,
        [issuer, sub, email, name ?? null]
      );
      const { id } = saved.rows[0];
      await claimInvitation(client, email.toLowerCase(), { id, issuer });

      const result = await client.query<User>(
        `SELECT ${USER_COLUMNS} FROM users u WHERE u.id = $1`,
        [id]
      );
      const user = result.rows[0];
      if (!getRole(user)) throw new NotAllowed(); // rolls back
      return user;
    });
  } catch (error) {
    if (error instanceof NotAllowed) return null;
    throw error;
  }
}
