/**
 * Authentication Routes
 * JWT-based OIDC authentication
 */
import { Router, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import {
  AuthResult,
  GRANT_ERROR,
  generateOIDCState,
  getAuthorizationUrl,
  getGrantError,
  handleCallback,
  isOIDCEnabled,
  passwordGrant,
} from '../services/oidc';
import { changeUserPassword } from '../services/keycloakAdmin';
import { endSession, startSession } from '../services/session';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const OIDC_STATE_TTL = 10 * 60 * 1000; // 10 minutes
const MIN_PASSWORD_LENGTH = 8;

// Temporary storage for OIDC state (in production, use Redis or DB)
const oidcStates = new Map<string, { nonce: string; expiresAt: number }>();

// Warn if using in-memory storage in production
if (env.isProduction) {
  console.warn(
    '⚠️  WARNING: Using in-memory storage for OIDC state in production. ' +
      'Authentication flows will be lost on server restart. ' +
      'Configure Redis or a database for persistent storage in production environments.'
  );
}

function requireAuthService(): void {
  if (!isOIDCEnabled()) {
    throw new AppError('認証サービスが無効です', 503);
  }
}

function requireCallbackUrl(): string {
  if (!env.oidc.callbackUrl) {
    throw new AppError('OIDC設定が不完全です', 500);
  }
  return env.oidc.callbackUrl;
}

function sendLoginSuccess(res: Response, result: AuthResult): void {
  startSession(res, result);
  res.json({ success: true, user: result.user });
}

/** Explain a failed password grant to the user */
function toLoginError(error: unknown): AppError {
  switch (getGrantError(error)) {
    case GRANT_ERROR.passwordChangeRequired:
      return new AppError(
        'パスワードの変更が必要です。新しいパスワードを設定してください。',
        403,
        'PASSWORD_CHANGE_REQUIRED'
      );
    case GRANT_ERROR.accountDisabled:
      return new AppError('アカウントが無効化されています。', 403);
    default:
      return new AppError('ユーザー名またはパスワードが正しくありません', 401);
  }
}

/**
 * Check the current password of a user who has to change it.
 * Keycloak refuses the login, but only names this reason if the password is correct.
 */
async function verifyPasswordChangeRequired(username: string, password: string): Promise<void> {
  try {
    await passwordGrant(username, password);
  } catch (error) {
    if (getGrantError(error) === GRANT_ERROR.passwordChangeRequired) return;
    throw new AppError('現在のパスワードが正しくありません', 401);
  }
  throw new AppError('パスワード変更は不要です。通常のログインをご利用ください。', 400);
}

/**
 * POST /auth/login - Login with username/password via Keycloak Direct Access Grant
 */
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    requireAuthService();

    const { username, password } = req.body;
    if (!username || !password) {
      throw new AppError('ユーザー名とパスワードを入力してください', 400);
    }

    const result = await passwordGrant(username, password).catch(error => {
      throw toLoginError(error);
    });
    sendLoginSuccess(res, result);
  })
);

/**
 * POST /auth/change-password - Change password for users with UPDATE_PASSWORD required action
 */
router.post(
  '/change-password',
  asyncHandler(async (req, res) => {
    requireAuthService();

    const { username, currentPassword, newPassword } = req.body;
    if (!username || !currentPassword || !newPassword) {
      throw new AppError('ユーザー名、現在のパスワード、新しいパスワードを入力してください', 400);
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      throw new AppError(`新しいパスワードは${MIN_PASSWORD_LENGTH}文字以上で入力してください`, 400);
    }

    await verifyPasswordChangeRequired(username, currentPassword);

    try {
      await changeUserPassword(username, newPassword);
      sendLoginSuccess(res, await passwordGrant(username, newPassword));
    } catch (error) {
      console.error('Password change failed:', error);
      throw new AppError('パスワードの変更に失敗しました', 500);
    }
  })
);

/**
 * POST /auth/logout - Logout and clear cookies
 */
router.post('/logout', (_req, res) => {
  endSession(res);
  res.json({ message: 'ログアウトしました' });
});

/**
 * GET /auth/me - Get current user info from JWT claims
 */
router.get('/me', (req, res) => {
  if (!req.user) {
    throw new AppError('認証が必要です', 401);
  }

  const { sub, email, name } = req.user;
  res.json({ user: { sub, email, name: name || null } });
});

/**
 * GET /auth/oidc - Start OIDC authentication flow
 */
router.get('/oidc', (_req, res) => {
  if (!isOIDCEnabled()) {
    throw new AppError('OIDC認証は現在無効です', 400);
  }
  const callbackUrl = requireCallbackUrl();

  const state = generateOIDCState();
  const nonce = generateOIDCState();
  oidcStates.set(state, { nonce, expiresAt: Date.now() + OIDC_STATE_TTL });

  res.redirect(getAuthorizationUrl(callbackUrl, state, nonce));
});

/**
 * GET /auth/oidc/callback - Handle OIDC callback
 * Stores JWT tokens directly in cookies (no DB)
 */
router.get(
  '/oidc/callback',
  asyncHandler(async (req, res) => {
    const state = req.query.state as string;
    const storedData = oidcStates.get(state);
    oidcStates.delete(state);

    if (!storedData || storedData.expiresAt < Date.now()) {
      throw new AppError('認証セッションが無効または期限切れです', 400);
    }

    const callbackUrl = requireCallbackUrl();
    const requestUrl = new URL(req.originalUrl, `${req.protocol}://${req.get('host')}`);
    startSession(res, await handleCallback(callbackUrl, requestUrl, state, storedData.nonce));

    res.redirect(env.frontendUrl);
  })
);

/**
 * GET /auth/oidc/status - Check if OIDC is enabled
 */
router.get('/oidc/status', (_req, res) => {
  res.json({ enabled: isOIDCEnabled() });
});

export default router;
