/**
 * Authentication Routes - Multi-tenant
 * JWT-based OIDC authentication with key management integration
 */
import { Router, Request, Response, NextFunction, CookieOptions } from 'express';
import crypto from 'crypto';
import pool from '../config/database';
import { AppError } from '../middleware/errorHandler';
import {
  setTokenCookies,
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  CSRF_TOKEN_COOKIE,
} from '../middleware/auth';
import {
  initializeOIDC,
  isOIDCEnabled,
  getAuthorizationUrl,
  handleCallback,
  generateOIDCState,
  passwordGrant,
} from '../services/oidc';
import { changeUserPassword } from '../services/keycloakAdmin';
import { WrappedKeyRecord, WrappedKeyResponse } from '../types';

const router = Router();

// Temporary storage for OIDC state (in production, use Redis or DB)
const oidcStates = new Map<string, { nonce: string; realm: string; expiresAt: number }>();

if (process.env.NODE_ENV === 'production') {
  console.warn(
    '⚠️  WARNING: Using in-memory storage for OIDC state in production. ' +
      'Configure Redis or a database for persistent storage.'
  );
}

// Initialize OIDC on startup (lazy per-realm)
initializeOIDC().catch(console.error);

/**
 * Fetch wrapped key for a user, returning null if not found
 */
async function getWrappedKey(
  tenantId: string,
  userSub: string
): Promise<WrappedKeyResponse | null> {
  const result = await pool.query<WrappedKeyRecord>(
    `SELECT * FROM shared.wrapped_keys
     WHERE tenant_id = $1 AND user_sub = $2
     ORDER BY key_version DESC LIMIT 1`,
    [tenantId, userSub]
  );

  if (result.rows.length === 0) return null;

  const record = result.rows[0];
  return {
    wrapped_tmk: record.wrapped_tmk.toString('base64'),
    tmk_iv: record.tmk_iv.toString('base64'),
    kek_salt: record.kek_salt.toString('base64'),
    kek_iterations: record.kek_iterations,
    key_version: record.key_version,
  };
}

/**
 * POST /auth/login - Login with username/password via Keycloak Direct Access Grant
 * Returns wrapped TMK alongside auth tokens for client-side key derivation
 */
router.post('/login', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!isOIDCEnabled()) {
      throw new AppError('認証サービスが無効です', 503);
    }

    const { username, password } = req.body;
    if (!username || !password) {
      throw new AppError('ユーザー名とパスワードを入力してください', 400);
    }

    // Use tenant's Keycloak realm
    const realm = req.tenant?.keycloak_realm;
    const result = await passwordGrant(username, password, realm);

    setTokenCookies(res, result.accessToken, result.refreshToken);

    const csrfToken = crypto.randomBytes(32).toString('hex');
    res.cookie(CSRF_TOKEN_COOKIE, csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    // Fetch wrapped key for this user (null if first setup needed)
    let wrappedKey: WrappedKeyResponse | null = null;
    if (req.tenant) {
      wrappedKey = await getWrappedKey(req.tenant.id, result.user.sub);
    }

    res.json({
      success: true,
      user: result.user,
      wrappedKey,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return next(error);
    }
    const desc = (error as { error_description?: string }).error_description;
    if (desc === 'Account is not fully set up') {
      return next(
        new AppError(
          'パスワードの変更が必要です。新しいパスワードを設定してください。',
          403,
          'PASSWORD_CHANGE_REQUIRED'
        )
      );
    }
    if (desc === 'Account disabled') {
      return next(new AppError('アカウントが無効化されています。', 403));
    }
    next(new AppError('ユーザー名またはパスワードが正しくありません', 401));
  }
});

/**
 * POST /auth/change-password - Change password
 * Client should also re-wrap TMK with new password's KEK
 */
router.post(
  '/change-password',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!isOIDCEnabled()) {
        throw new AppError('認証サービスが無効です', 503);
      }

      const { username, currentPassword, newPassword } = req.body;
      if (!username || !currentPassword || !newPassword) {
        throw new AppError('ユーザー名、現在のパスワード、新しいパスワードを入力してください', 400);
      }

      if (newPassword.length < 8) {
        throw new AppError('新しいパスワードは8文字以上で入力してください', 400);
      }

      const realm = req.tenant?.keycloak_realm;

      // Verify current credentials
      try {
        await passwordGrant(username, currentPassword, realm);
        throw new AppError('パスワード変更は不要です。通常のログインをご利用ください。', 400);
      } catch (grantError) {
        if (grantError instanceof AppError) throw grantError;
        const desc = (grantError as { error_description?: string }).error_description;
        if (desc !== 'Account is not fully set up') {
          throw new AppError('現在のパスワードが正しくありません', 401);
        }
      }

      // Change password via Keycloak Admin API
      await changeUserPassword(username, newPassword, req.tenant?.keycloak_realm);

      // Auto-login with new password
      const result = await passwordGrant(username, newPassword, realm);

      setTokenCookies(res, result.accessToken, result.refreshToken);

      const csrfToken = crypto.randomBytes(32).toString('hex');
      res.cookie(CSRF_TOKEN_COOKIE, csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });

      // Return wrapped key for client-side TMK re-wrapping
      let wrappedKey: WrappedKeyResponse | null = null;
      if (req.tenant) {
        wrappedKey = await getWrappedKey(req.tenant.id, result.user.sub);
      }

      res.json({
        success: true,
        user: result.user,
        wrappedKey,
      });
    } catch (error) {
      if (error instanceof AppError) {
        return next(error);
      }
      console.error('Password change failed:', error);
      next(new AppError('パスワードの変更に失敗しました', 500));
    }
  }
);

/**
 * POST /auth/logout - Logout and clear cookies
 */
router.post('/logout', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const cookieOptions: CookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    };

    res.clearCookie(ACCESS_TOKEN_COOKIE, cookieOptions);
    res.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions);
    res.clearCookie(CSRF_TOKEN_COOKIE, { ...cookieOptions, httpOnly: false });

    res.json({ message: 'ログアウトしました' });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /auth/me - Get current user info from JWT claims
 */
router.get('/me', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('認証が必要です', 401);
    }

    // Also return wrapped key info for client to check if TMK setup is needed
    let wrappedKey: WrappedKeyResponse | null = null;
    if (req.tenant) {
      wrappedKey = await getWrappedKey(req.tenant.id, req.user.sub);
    }

    res.json({
      user: {
        sub: req.user.sub,
        email: req.user.email,
        name: req.user.name || null,
      },
      wrappedKey,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /auth/oidc - Start OIDC authentication flow
 */
router.get('/oidc', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!isOIDCEnabled()) {
      throw new AppError('OIDC認証は現在無効です', 400);
    }

    const callbackUrl = process.env.OIDC_CALLBACK_URL;
    if (!callbackUrl) {
      throw new AppError('OIDC設定が不完全です', 500);
    }

    const realm = req.tenant?.keycloak_realm;
    if (!realm) {
      throw new AppError('テナント情報が必要です', 400);
    }

    const state = generateOIDCState();
    const nonce = generateOIDCState();

    oidcStates.set(state, {
      nonce,
      realm,
      expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
    });

    const authUrl = await getAuthorizationUrl(realm, callbackUrl, state, nonce);
    res.redirect(authUrl);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /auth/oidc/callback - Handle OIDC callback
 */
router.get(
  '/oidc/callback',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const state = req.query.state as string;
      const storedData = oidcStates.get(state);

      if (!storedData || storedData.expiresAt < Date.now()) {
        oidcStates.delete(state);
        throw new AppError('認証セッションが無効または期限切れです', 400);
      }

      oidcStates.delete(state);

      const callbackUrl = process.env.OIDC_CALLBACK_URL;
      if (!callbackUrl) {
        throw new AppError('OIDC設定が不完全です', 500);
      }

      const fullCallbackUrl = new URL(req.originalUrl, `${req.protocol}://${req.get('host')}`);

      const result = await handleCallback(
        storedData.realm,
        callbackUrl,
        fullCallbackUrl,
        state,
        storedData.nonce
      );

      setTokenCookies(res, result.accessToken, result.refreshToken);

      const csrfToken = crypto.randomBytes(32).toString('hex');
      res.cookie(CSRF_TOKEN_COOKIE, csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });

      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
      res.redirect(frontendUrl);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /auth/tenant - Get current tenant info (public, no auth required)
 * Used by frontend to verify the subdomain maps to a valid tenant
 */
router.get('/tenant', (req: Request, res: Response): void => {
  if (!req.tenant) {
    res.status(404).json({ error: 'テナントが見つかりません' });
    return;
  }
  res.json({
    slug: req.tenant.slug,
    display_name: req.tenant.display_name,
  });
});

/**
 * GET /auth/oidc/status - Check if OIDC is enabled
 */
router.get('/oidc/status', (_req: Request, res: Response): void => {
  res.json({
    enabled: isOIDCEnabled(),
  });
});

export default router;
