/**
 * Database access for users
 */
import db, { withTransaction } from '../config/database';
import { IdpUser, User } from '../types';

/** Columns of a user, for a query on "users u" */
export const USER_COLUMNS = 'u.id, u.issuer, u.subject AS sub, u.email, u.name';

class NotAllowed extends Error {}

/**
 * Create or update the user who has logged in at the IdP.
 * Returns null, and saves nothing, if admit() refuses them.
 */
export async function saveLoginUser(
  issuer: string,
  { sub, email, name }: IdpUser,
  admit: (user: User) => Promise<boolean>
): Promise<User | null> {
  try {
    return await withTransaction(async () => {
      const result = await db.query<User>(
        `INSERT INTO users AS u (issuer, subject, email, name) VALUES ($1, $2, $3, $4)
         ON CONFLICT (issuer, subject) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name
         RETURNING ${USER_COLUMNS}`,
        [issuer, sub, email, name ?? null]
      );
      const user = result.rows[0];
      if (!(await admit(user))) throw new NotAllowed(); // rolls back
      return user;
    });
  } catch (error) {
    if (error instanceof NotAllowed) return null;
    throw error;
  }
}
