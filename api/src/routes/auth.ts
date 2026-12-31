/**
 * Authentication Routes
 * Login at an external IdP with OIDC, then a session of our own
 */
import { CookieOptions, Request, Router } from 'express';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import { plugins } from '../plugin';
import { saveLoginUser } from '../repositories/users';
import { joinStore } from '../services/access';
import { LoginChecks, finishLogin, isOIDCEnabled, startLogin } from '../services/oidc';
import { SESSION_COOKIE, endSession, startSession } from '../services/session';
import { User } from '../types';
import { asyncHandler } from '../utils/asyncHandler';
import { describeError } from '../utils/describeError';

const router = Router();

/** Keeps the login checks in the browser that started the login */
const LOGIN_COOKIE = 'oidc_login';
const LOGIN_TTL = 10 * 60 * 1000; // 10 minutes
const LOGIN_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'lax', // sent when the IdP redirects back
  path: '/api/auth/oidc',
};

function readLoginChecks(req: Request): LoginChecks | null {
  try {
    const { state, nonce, codeVerifier } = JSON.parse(req.cookies?.[LOGIN_COOKIE]);
    return state && nonce && codeVerifier ? { state, nonce, codeVerifier } : null;
  } catch {
    return null;
  }
}

/** Whether someone who has logged in at the IdP may use the app */
function admit(user: User): Promise<boolean> {
  const join = (): Promise<boolean> => joinStore(user);
  const admitLogin = plugins.find(plugin => plugin.admitLogin)?.admitLogin;
  return admitLogin ? admitLogin(user, join) : join();
}

/** The login page, showing a message */
function loginPageUrl(error: string): string {
  return `${env.frontendUrl}/login.html?${new URLSearchParams({ error })}`;
}

/**
 * GET /auth/oidc - Start a login: redirect to the IdP
 */
router.get(
  '/oidc',
  asyncHandler(async (_req, res) => {
    if (!isOIDCEnabled()) {
      return res.redirect(loginPageUrl('ログインの設定がされていません'));
    }

    try {
      const { url, checks } = await startLogin();
      res.cookie(LOGIN_COOKIE, JSON.stringify(checks), {
        ...LOGIN_COOKIE_OPTIONS,
        maxAge: LOGIN_TTL,
      });
      res.redirect(url);
    } catch (error) {
      console.error('Failed to start login:', describeError(error));
      res.redirect(loginPageUrl('認証サービスに接続できません。しばらくしてからお試しください'));
    }
  })
);

/**
 * GET /auth/oidc/callback - Finish a login: the IdP redirects here
 */
router.get(
  '/oidc/callback',
  asyncHandler(async (req, res) => {
    const checks = readLoginChecks(req);
    res.clearCookie(LOGIN_COOKIE, LOGIN_COOKIE_OPTIONS);
    if (!checks) {
      return res.redirect(loginPageUrl('ログインの有効期限が切れました。もう一度お試しください'));
    }

    try {
      const { issuer, idpUser } = await finishLogin(req.originalUrl, checks);
      // An unverified address may belong to someone else
      const user = idpUser.emailVerified ? await saveLoginUser(issuer, idpUser, admit) : null;
      if (!user) {
        return res.redirect(
          loginPageUrl('このアカウントは招待されていません。管理者に招待を依頼してください')
        );
      }
      await startSession(res, user.id);
      // The login page goes on to the page that was open before login
      res.redirect(`${env.frontendUrl}/login.html`);
    } catch (error) {
      console.error('Login failed:', describeError(error));
      res.redirect(loginPageUrl('ログインに失敗しました。もう一度お試しください'));
    }
  })
);

/**
 * GET /auth/oidc/status - What the login page needs to know
 */
router.get('/oidc/status', (_req, res) => {
  res.json({ enabled: isOIDCEnabled(), providerName: env.oidc.providerName });
});

/**
 * POST /auth/logout - End the session
 */
router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await endSession(res, req.cookies?.[SESSION_COOKIE]);
    res.json({ message: 'ログアウトしました' });
  })
);

/**
 * GET /auth/me - Get current user info
 */
router.get('/me', (req, res) => {
  if (!req.user) {
    throw new AppError('認証が必要です', 401);
  }

  const { sub, email, name } = req.user;
  res.json({ user: { sub, email, name } });
});

export default router;
