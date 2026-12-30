/**
 * Decides who may use the app.
 * A public IdP such as Google authenticates anyone with an account, so a
 * successful login is not enough: the user must be an operator (ADMIN_EMAILS)
 * or belong to a tenant that has invited them.
 */
import { PoolClient } from 'pg';
import pool from '../config/database';
import { env } from '../config/env';
import { findMemberships } from '../repositories/tenants';
import { CurrentUser, User } from '../types';

/** Add what the user may do, or return null if they may not use the app */
export async function authorize(
  user: User,
  db: Pick<PoolClient, 'query'> = pool
): Promise<CurrentUser | null> {
  const isOperator = env.adminEmails.includes(user.email.toLowerCase());
  const memberships = await findMemberships(db, user.id, isOperator);
  return isOperator || memberships.length > 0 ? { ...user, isOperator, memberships } : null;
}
