/**
 * Browser sessions
 * The app keeps its own sessions instead of the IdP's tokens, because access
 * tokens are opaque to the app with some IdPs (Google, for example).
 * The session cookie is HttpOnly; the CSRF token is readable by the frontend,
 * which sends it back in a header (double-submit cookie pattern).
 */
import crypto from 'crypto';
import { CookieOptions, Response } from 'express';
import { env } from '../config/env';
import { deleteSession, findSessionUser, insertSession } from '../repositories/sessions';
import { CurrentUser } from '../types';
import { getRole } from './access';

export const SESSION_COOKIE = 'session';
export const CSRF_TOKEN_COOKIE = 'csrf_token';

const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

const COOKIE: CookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'lax',
  path: '/',
};
const CSRF_COOKIE: CookieOptions = { ...COOKIE, httpOnly: false };

const hashId = (id: string): string => crypto.createHash('sha256').update(id).digest('hex');

/** Start a session after login: a session cookie and a new CSRF token */
export async function startSession(res: Response, userId: number): Promise<void> {
  const id = crypto.randomBytes(32).toString('base64url');
  await insertSession(hashId(id), userId, new Date(Date.now() + SESSION_MAX_AGE));

  res.cookie(SESSION_COOKIE, id, { ...COOKIE, maxAge: SESSION_MAX_AGE });
  res.cookie(CSRF_TOKEN_COOKIE, crypto.randomBytes(32).toString('hex'), {
    ...CSRF_COOKIE,
    maxAge: SESSION_MAX_AGE,
  });
}

/**
 * Get the user of a session, or null if it is not valid.
 * Looks up the role each time, so that it takes effect at once when someone loses access.
 */
export async function getSessionUser(id: string): Promise<CurrentUser | null> {
  const user = await findSessionUser(hashId(id));
  const role = user && getRole(user);
  return user && role ? { ...user, role } : null;
}

/** End the session and clear its cookies */
export async function endSession(res: Response, id: string | undefined): Promise<void> {
  if (id) await deleteSession(hashId(id));
  res.clearCookie(SESSION_COOKIE, COOKIE);
  res.clearCookie(CSRF_TOKEN_COOKIE, CSRF_COOKIE);
}
