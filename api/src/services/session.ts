/**
 * Browser session cookies
 * Tokens are HttpOnly; the CSRF token is readable by the frontend, which
 * sends it back in a header (double-submit cookie pattern)
 */
import crypto from 'crypto';
import { CookieOptions, Response } from 'express';
import { env } from '../config/env';
import { AuthTokens } from './oidc';

export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';
export const CSRF_TOKEN_COOKIE = 'csrf_token';

const ACCESS_TOKEN_MAX_AGE = 30 * 60 * 1000; // 30 minutes
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

const TOKEN_COOKIE: CookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'lax',
  path: '/',
};
const CSRF_COOKIE: CookieOptions = { ...TOKEN_COOKIE, httpOnly: false };

/** Store the tokens, for example after a refresh */
export function setTokenCookies(res: Response, tokens: AuthTokens): void {
  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...TOKEN_COOKIE,
    maxAge: ACCESS_TOKEN_MAX_AGE,
  });
  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...TOKEN_COOKIE,
    maxAge: SESSION_MAX_AGE,
  });
}

/** Start a session after login: token cookies and a new CSRF token */
export function startSession(res: Response, tokens: AuthTokens): void {
  setTokenCookies(res, tokens);
  res.cookie(CSRF_TOKEN_COOKIE, crypto.randomBytes(32).toString('hex'), {
    ...CSRF_COOKIE,
    maxAge: SESSION_MAX_AGE,
  });
}

/** End the session by clearing its cookies */
export function endSession(res: Response): void {
  res.clearCookie(ACCESS_TOKEN_COOKIE, TOKEN_COOKIE);
  res.clearCookie(REFRESH_TOKEN_COOKIE, TOKEN_COOKIE);
  res.clearCookie(CSRF_TOKEN_COOKIE, CSRF_COOKIE);
}
