/**
 * Decides who may use the app.
 * A public IdP such as Google authenticates anyone with an account, so a
 * successful login is not enough: the user must be an administrator
 * (ADMIN_EMAILS) or hold an invitation from one.
 */
import { env } from '../config/env';
import { Role, User } from '../types';

/** Get the role of a user, or null if they may not use the app */
export function getRole(user: User): Role | null {
  if (env.adminEmails.includes(user.email.toLowerCase())) return 'admin';
  return user.invited ? 'member' : null;
}
