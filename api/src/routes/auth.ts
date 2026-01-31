/**
 * Authentication Routes
 * JWT-based OIDC authentication
 */
import { Router, Request, Response, NextFunction, CookieOptions } from 'express';
import crypto from 'crypto';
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

const router = Router();

// Temporary storage for OIDC state (in production, use Redis or DB)
const oidcStates = new Map<string, { nonce: string; expiresAt: number }>();

// Warn if using in-memory storage in production
if (process.env.NODE_ENV === 'production') {
  console.warn(
    '⚠️  WARNING: Using in-memory storage for OIDC state in production. ' +
      'Authentication flows will be lost on server restart. ' +
      'Configure Redis or a database for persistent storage in production environments.'
  );
}

// Initialize OIDC on startup
initializeOIDC().catch(console.error);

/**
 * POST /auth/login - Login with username/password via Keycloak Direct Access Grant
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

    const result = await passwordGrant(username, password);

    setTokenCookies(res, result.accessToken, result.refreshToken);

    const csrfToken = crypto.randomBytes(32).toString('hex');
    res.cookie(CSRF_TOKEN_COOKIE, csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    res.json({
      success: true,
      user: result.user,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return next(error);
    }
    // Keycloak returns specific error descriptions for required actions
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
 * POST /auth/change-password - Change password for users with UPDATE_PASSWORD required action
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

      // Verify current credentials: "Account is not fully set up" confirms correct password
      try {
        await passwordGrant(username, currentPassword);
        // If grant succeeds, user doesn't need password change
        throw new AppError('パスワード変更は不要です。通常のログインをご利用ください。', 400);
      } catch (grantError) {
        if (grantError instanceof AppError) throw grantError;
        const desc = (grantError as { error_description?: string }).error_description;
        if (desc !== 'Account is not fully set up') {
          throw new AppError('現在のパスワードが正しくありません', 401);
        }
      }

      // Use Keycloak Admin API to change password and remove required action
      await changeUserPassword(username, newPassword);

      // Auto-login with new password
      const result = await passwordGrant(username, newPassword);

      setTokenCookies(res, result.accessToken, result.refreshToken);

      const csrfToken = crypto.randomBytes(32).toString('hex');
      res.cookie(CSRF_TOKEN_COOKIE, csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });

      res.json({
        success: true,
        user: result.user,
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

    res.json({
      user: {
        sub: req.user.sub,
        email: req.user.email,
        name: req.user.name || null,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /auth/oidc - Start OIDC authentication flow
 */
router.get('/oidc', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!isOIDCEnabled()) {
      throw new AppError('OIDC認証は現在無効です', 400);
    }

    const callbackUrl = process.env.OIDC_CALLBACK_URL;
    if (!callbackUrl) {
      throw new AppError('OIDC設定が不完全です', 500);
    }

    const state = generateOIDCState();
    const nonce = generateOIDCState();

    oidcStates.set(state, {
      nonce,
      expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
    });

    const authUrl = getAuthorizationUrl(callbackUrl, state, nonce);
    res.redirect(authUrl);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /auth/oidc/callback - Handle OIDC callback
 * Stores JWT tokens directly in cookies (no DB)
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

      const result = await handleCallback(callbackUrl, fullCallbackUrl, state, storedData.nonce);

      // Store JWT tokens in HttpOnly cookies
      setTokenCookies(res, result.accessToken, result.refreshToken);

      // Set CSRF token cookie (readable by frontend)
      const csrfToken = crypto.randomBytes(32).toString('hex');
      res.cookie(CSRF_TOKEN_COOKIE, csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        path: '/',
      });

      // Redirect to frontend
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
      res.redirect(frontendUrl);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /auth/oidc/status - Check if OIDC is enabled
 */
router.get('/oidc/status', (_req: Request, res: Response): void => {
  res.json({
    enabled: isOIDCEnabled(),
  });
});

export default router;
