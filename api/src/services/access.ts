/**
 * Decides who may use the store.
 * A public IdP such as Google authenticates anyone with an account, so a
 * successful login is not enough: the user must be an administrator
 * (ADMIN_EMAILS) or hold an invitation from one.
 */
import { env } from '../config/env';
import { claimInvitation, findInvitedRole } from '../repositories/invitations';
import { Role, User } from '../types';

/** Get the role of a user, or null if they may not use the store */
export async function getRole(user: User): Promise<Role | null> {
  if (env.adminEmails.includes(user.email.toLowerCase())) return 'admin';
  return findInvitedRole(user.id);
}

/** Accept the user's invitation, if there is one. Resolves to whether they are a member */
export async function joinStore(user: User): Promise<boolean> {
  await claimInvitation(user);
  return (await getRole(user)) !== null;
}
